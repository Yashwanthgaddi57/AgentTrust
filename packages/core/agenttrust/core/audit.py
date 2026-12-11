"""Audit event writer and integrity verification.

Events are hash-chained per organization:

    event_hash = sha256(prev_hash + canonical_json(event_payload))

The writer serialises per-organization by locking the previous event row, which
keeps the chain consistent under concurrent writes on PostgreSQL. See
THREAT_MODEL.md for what this does and does not protect against.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.crypto import ZERO_HASH, audit_hash, new_id
from agenttrust.core.models import AuditEvent
from agenttrust.core.redaction import redact_params

logger = logging.getLogger(__name__)


def _utc_iso(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat()


def _payload(event: AuditEvent) -> dict[str, Any]:
    return {
        "id": event.id,
        "org_id": event.org_id,
        "sequence": event.sequence,
        "project_id": event.project_id,
        "agent_id": event.agent_id,
        "user_id": event.user_id,
        "tool_id": event.tool_id,
        "event_type": event.event_type,
        "action": event.action,
        "resource": event.resource,
        "parameters_redacted": event.parameters_redacted,
        "decision": event.decision,
        "policy_version_id": event.policy_version_id,
        "decision_reason": event.decision_reason,
        "approval_id": event.approval_id,
        "execution_status": event.execution_status,
        "correlation_id": event.correlation_id,
        "request_id": event.request_id,
        "latency_ms": event.latency_ms,
        "created_at": _utc_iso(event.created_at),
    }


def record_audit_event(
    session: Session,
    *,
    org_id: str,
    event_type: str,
    decision: str = "",
    action: str = "",
    project_id: str | None = None,
    agent_id: str | None = None,
    user_id: str | None = None,
    tool_id: str | None = None,
    resource: str = "",
    parameters: dict | None = None,
    policy_version_id: str | None = None,
    decision_reason: str = "",
    approval_id: str | None = None,
    execution_status: str = "",
    correlation_id: str = "",
    request_id: str | None = None,
    latency_ms: int = 0,
) -> AuditEvent:
    last = session.scalars(
        select(AuditEvent)
        .where(AuditEvent.org_id == org_id)
        .order_by(AuditEvent.sequence.desc())
        .limit(1)
        .with_for_update()
    ).first()
    prev_hash = last.event_hash if last is not None else ZERO_HASH

    event = AuditEvent(
        id=new_id("evt"),
        org_id=org_id,
        sequence=(last.sequence + 1) if last is not None else 1,
        project_id=project_id,
        agent_id=agent_id,
        user_id=user_id,
        tool_id=tool_id,
        event_type=event_type,
        action=action,
        resource=resource[:500],
        parameters_redacted=redact_params(parameters or {}),
        decision=decision,
        policy_version_id=policy_version_id,
        decision_reason=decision_reason[:2000],
        approval_id=approval_id,
        execution_status=execution_status,
        correlation_id=correlation_id,
        request_id=request_id,
        latency_ms=latency_ms,
        prev_hash=prev_hash,
        created_at=datetime.now(UTC),
    )
    event.event_hash = audit_hash(prev_hash, _payload(event))
    session.add(event)
    session.flush()
    return event


def verify_audit_chain(session: Session, org_id: str) -> dict[str, Any]:
    """Recompute the chain and return a verification report."""
    events = session.scalars(
        select(AuditEvent).where(AuditEvent.org_id == org_id).order_by(AuditEvent.sequence.asc())
    ).all()
    prev = ZERO_HASH
    for index, event in enumerate(events):
        if event.prev_hash != prev:
            return {
                "valid": False,
                "checked": index + 1,
                "total": len(events),
                "broken_at_event_id": event.id,
                "reason": "prev_hash does not match the previous event",
            }
        expected = audit_hash(prev, _payload(event))
        if expected != event.event_hash:
            return {
                "valid": False,
                "checked": index + 1,
                "total": len(events),
                "broken_at_event_id": event.id,
                "reason": "event_hash does not match recomputed content",
            }
        prev = event.event_hash
    return {"valid": True, "checked": len(events), "total": len(events), "broken_at_event_id": None}
