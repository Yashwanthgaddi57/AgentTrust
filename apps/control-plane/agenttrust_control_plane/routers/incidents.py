"""Security incidents."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.db import get_db
from agenttrust.core.exceptions import NotFound
from agenttrust.core.models import SecurityIncident

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import incident_dict

router = APIRouter(prefix="/api/v1/incidents", tags=["incidents"])


class ResolveRequest(BaseModel):
    note: str = ""


@router.get("")
def list_incidents(
    ctx: AuthContext = Depends(require_permission("incident:read")),
    db: Session = Depends(get_db),
    status: str | None = None,
    severity: str | None = None,
    limit: int = Query(100, ge=1, le=200),
):
    stmt = select(SecurityIncident).where(SecurityIncident.org_id == ctx.org.id)
    if status:
        stmt = stmt.where(SecurityIncident.status == status.upper())
    if severity:
        stmt = stmt.where(SecurityIncident.severity == severity.upper())
    rows = db.scalars(stmt.order_by(SecurityIncident.created_at.desc()).limit(limit)).all()
    return {"incidents": [incident_dict(i) for i in rows]}


@router.post("/{incident_id}/resolve")
def resolve_incident(
    incident_id: str,
    payload: ResolveRequest,
    ctx: AuthContext = Depends(require_permission("incident:manage")),
    db: Session = Depends(get_db),
):
    incident = db.get(SecurityIncident, incident_id)
    if incident is None or incident.org_id != ctx.org.id:
        raise NotFound("Incident not found.")
    incident.status = "RESOLVED"
    incident.resolved_at = datetime.now(UTC)
    details = dict(incident.details_redacted or {})
    details["resolution_note"] = payload.note[:1000]
    details["resolved_by"] = ctx.user.id
    incident.details_redacted = details
    db.commit()
    return incident_dict(incident)
