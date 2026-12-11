"""Audit log search, export and integrity verification."""

from __future__ import annotations

import csv
import io
import json
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from agenttrust.core.audit import verify_audit_chain
from agenttrust.core.db import get_db
from agenttrust.core.exceptions import NotFound
from agenttrust.core.models import AuditEvent

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import audit_dict

router = APIRouter(prefix="/api/v1/audit", tags=["audit"])


def _query(ctx: AuthContext, **filters):
    stmt = select(AuditEvent).where(AuditEvent.org_id == ctx.org.id)
    if filters.get("agent_id"):
        stmt = stmt.where(AuditEvent.agent_id == filters["agent_id"])
    if filters.get("decision"):
        stmt = stmt.where(AuditEvent.decision == filters["decision"].upper())
    if filters.get("event_type"):
        stmt = stmt.where(AuditEvent.event_type == filters["event_type"])
    if filters.get("tool_id"):
        stmt = stmt.where(AuditEvent.tool_id == filters["tool_id"])
    if filters.get("days"):
        since = datetime.now(UTC) - timedelta(days=int(filters["days"]))
        stmt = stmt.where(AuditEvent.created_at >= since)
    return stmt


@router.get("")
def search_audit(
    ctx: AuthContext = Depends(require_permission("audit:read")),
    db: Session = Depends(get_db),
    agent_id: str | None = None,
    decision: str | None = None,
    event_type: str | None = None,
    tool_id: str | None = None,
    days: int | None = Query(default=None, ge=1, le=365),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
):
    stmt = _query(ctx, agent_id=agent_id, decision=decision, event_type=event_type, tool_id=tool_id, days=days)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(AuditEvent.sequence.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return {
        "events": [audit_dict(e) for e in rows],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@router.get("/{event_id}")
def get_event(
    event_id: str,
    ctx: AuthContext = Depends(require_permission("audit:read")),
    db: Session = Depends(get_db),
):
    event = db.get(AuditEvent, event_id)
    if event is None or event.org_id != ctx.org.id:
        raise NotFound("Audit event not found.")
    return audit_dict(event)


@router.get("/verify/integrity")
def verify_integrity(
    ctx: AuthContext = Depends(require_permission("audit:read")), db: Session = Depends(get_db)
):
    return verify_audit_chain(db, ctx.org.id)


@router.get("/export/download")
def export_audit(
    ctx: AuthContext = Depends(require_permission("audit:export")),
    db: Session = Depends(get_db),
    fmt: str = Query("json", pattern="^(json|csv)$"),
    days: int = Query(30, ge=1, le=365),
):
    stmt = _query(ctx, days=days).order_by(AuditEvent.sequence.asc())
    rows = db.scalars(stmt).all()
    events = [audit_dict(e) for e in rows]
    stamp = datetime.now(UTC).strftime("%Y%m%d%H%M%S")
    if fmt == "csv":
        buffer = io.StringIO()
        fields = [
            "id", "sequence", "created_at", "agent_id", "tool_id", "action", "resource",
            "decision", "decision_reason", "execution_status", "correlation_id", "event_hash",
        ]
        writer = csv.DictWriter(buffer, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        for event in events:
            writer.writerow(event)
        buffer.seek(0)
        return StreamingResponse(
            iter([buffer.getvalue()]),
            media_type="text/csv",
            headers={"content-disposition": f"attachment; filename=agenttrust-audit-{stamp}.csv"},
        )
    payload = json.dumps({"exported_at": datetime.now(UTC).isoformat(), "events": events}, indent=2)
    return StreamingResponse(
        iter([payload]),
        media_type="application/json",
        headers={"content-disposition": f"attachment; filename=agenttrust-audit-{stamp}.json"},
    )
