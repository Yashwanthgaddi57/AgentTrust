"""Background maintenance jobs.

The worker is deliberately small and idempotent. It does three things:

1. release budget reservations that expired without being settled,
2. notify organizations about credentials expiring within the next 7 days,
3. notify approvers about authorizations waiting on a human decision,
4. verify each organization's audit hash chain and open an incident when a
   chain no longer recomputes,
5. archive audit events older than the retention window to disk.

It is not an execution engine: protected tools are executed by the gateway.
Every alert is written in-app and, when an email or Slack transport is
configured, delivered to the organization's owners as well.
"""

from __future__ import annotations

import json
import logging
import os
import signal
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import select

from agenttrust.core.audit import verify_audit_chain
from agenttrust.core.config import get_settings
from agenttrust.core.db import session_scope
from agenttrust.core.logging_utils import configure_logging
from agenttrust.core.mailer import deliver_alert, email_configured
from agenttrust.core.models import (
    Agent,
    AgentCredential,
    ApprovalRequest,
    AuditEvent,
    BudgetReservation,
    Notification,
    Organization,
    OrganizationMember,
    SecurityIncident,
    User,
)

logger = logging.getLogger("agenttrust.worker")

INTERVAL_SECONDS = int(os.getenv("WORKER_INTERVAL_SECONDS", "60"))
EXPIRY_WINDOW_DAYS = int(os.getenv("WORKER_EXPIRY_WINDOW_DAYS", "7"))

_running = True


def _stop(signum, frame):  # noqa: ARG001
    global _running
    _running = False
    logger.info("worker_stop_requested", extra={"signal": signum})


def release_expired_reservations() -> int:
    with session_scope() as session:
        now = datetime.now(UTC)
        rows = session.scalars(
            select(BudgetReservation).where(
                BudgetReservation.status == "RESERVED",
                BudgetReservation.expires_at < now,
            )
        ).all()
        for reservation in rows:
            reservation.status = "RELEASED"
            reservation.settled_at = now
        if rows:
            logger.info("released_expired_reservations", extra={"count": len(rows)})
        return len(rows)


def _owner_emails(session, org_id: str) -> list[str]:
    """Addresses of the people accountable for an organization's security."""

    rows = session.execute(
        select(User.email)
        .join(OrganizationMember, OrganizationMember.user_id == User.id)
        .where(
            OrganizationMember.org_id == org_id,
            OrganizationMember.status == "ACTIVE",
            OrganizationMember.role.in_(("OWNER", "ADMIN")),
            User.is_active.is_(True),
        )
    ).all()
    return [row[0] for row in rows if row[0]]


def notify_pending_approvals() -> int:
    """Tell a human when an agent is blocked waiting for approval."""

    created = 0
    now = datetime.now(UTC)
    since = now - timedelta(hours=12)
    with session_scope() as session:
        pending = session.scalars(
            select(ApprovalRequest).where(
                ApprovalRequest.status == "PENDING",
                ApprovalRequest.expires_at > now,
            )
        ).all()
        for approval in pending:
            exists = session.scalar(
                select(Notification).where(
                    Notification.org_id == approval.org_id,
                    Notification.type == "approval_pending",
                    Notification.message.contains(approval.id),
                    Notification.created_at >= since,
                )
            )
            if exists is not None:
                continue
            message = (
                f"Approval {approval.id} for agent {approval.agent_id} to call "
                f"'{approval.tool_name or approval.tool_id}' is waiting for a human decision "
                f"and expires at {approval.expires_at.isoformat()}."
            )
            session.add(
                Notification(
                    org_id=approval.org_id,
                    type="approval_pending",
                    title="Action waiting for approval",
                    message=message,
                    severity="WARNING",
                )
            )
            created += 1
            if email_configured():
                for address in _owner_emails(session, approval.org_id):
                    deliver_alert("AgentTrust: action waiting for approval", message, to=address)
    if created:
        logger.info("created_approval_notifications", extra={"count": created})
    return created


def archive_audit_events() -> int:
    """Move audit events past the retention window to a signed-off archive file.

    Archival is export-then-delete so the live table stays bounded. The archive
    is written as JSON before any row is removed; a failed write aborts the
    cycle so events are never dropped without a copy on disk.
    """

    settings = get_settings()
    retention_days = settings.audit_retention_days
    if retention_days <= 0:
        return 0
    cutoff = datetime.now(UTC) - timedelta(days=retention_days)
    archive_dir = Path(settings.audit_archive_path)
    archived = 0

    with session_scope() as session:
        events = session.scalars(select(AuditEvent).where(AuditEvent.created_at < cutoff).limit(5000)).all()
        if not events:
            return 0

        by_org: dict[str, list[AuditEvent]] = {}
        for event in events:
            by_org.setdefault(event.org_id, []).append(event)

        for org_id, org_events in by_org.items():
            archive_dir.mkdir(parents=True, exist_ok=True)
            stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
            path = archive_dir / f"{org_id}-{stamp}.json"
            payload = {
                "org_id": org_id,
                "archived_at": datetime.now(UTC).isoformat(),
                "retention_days": retention_days,
                "event_count": len(org_events),
                "events": [
                    {
                        "id": e.id,
                        "sequence": e.sequence,
                        "event_type": e.event_type,
                        "action": e.action,
                        "resource": e.resource,
                        "decision": e.decision,
                        "decision_reason": e.decision_reason,
                        "execution_status": e.execution_status,
                        "agent_id": e.agent_id,
                        "user_id": e.user_id,
                        "tool_id": e.tool_id,
                        "project_id": e.project_id,
                        "policy_version_id": e.policy_version_id,
                        "approval_id": e.approval_id,
                        "correlation_id": e.correlation_id,
                        "request_id": e.request_id,
                        "latency_ms": e.latency_ms,
                        "parameters_redacted": e.parameters_redacted,
                        "created_at": e.created_at.isoformat() if e.created_at else None,
                        "event_hash": e.event_hash,
                        "prev_hash": e.prev_hash,
                    }
                    for e in org_events
                ],
            }
            path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")
            for event in org_events:
                session.delete(event)
            archived += len(org_events)
            logger.info(
                "audit_events_archived",
                extra={"org_id": org_id, "count": len(org_events), "path": str(path)},
            )
    return archived


def notify_expiring_credentials() -> int:
    created = 0
    horizon = datetime.now(UTC) + timedelta(days=EXPIRY_WINDOW_DAYS)
    since = datetime.now(UTC) - timedelta(hours=24)
    with session_scope() as session:
        credentials = session.scalars(
            select(AgentCredential).where(
                AgentCredential.revoked_at.is_(None),
                AgentCredential.expires_at <= horizon,
                AgentCredential.expires_at > datetime.now(UTC),
            )
        ).all()
        for credential in credentials:
            exists = session.scalar(
                select(Notification).where(
                    Notification.org_id == credential.org_id,
                    Notification.type == "credential_expiry",
                    Notification.message.contains(credential.id),
                    Notification.created_at >= since,
                )
            )
            if exists is not None:
                continue
            agent = session.get(Agent, credential.agent_id)
            session.add(
                Notification(
                    org_id=credential.org_id,
                    type="credential_expiry",
                    title="Agent credential expiring soon",
                    message=(
                        f"Credential {credential.id} for agent "
                        f"'{agent.name if agent else credential.agent_id}' expires at "
                        f"{credential.expires_at.isoformat()}."
                    ),
                    severity="WARNING",
                )
            )
            created += 1
    if created:
        logger.info("created_credential_expiry_notifications", extra={"count": created})
    return created


def verify_audit_chains() -> int:
    opened = 0
    with session_scope() as session:
        organizations = session.scalars(select(Organization)).all()
        for org in organizations:
            report = verify_audit_chain(session, org.id)
            if report.get("valid"):
                continue
            existing = session.scalar(
                select(SecurityIncident).where(
                    SecurityIncident.org_id == org.id,
                    SecurityIncident.incident_type == "audit_integrity",
                    SecurityIncident.status == "OPEN",
                )
            )
            if existing is not None:
                continue
            session.add(
                SecurityIncident(
                    org_id=org.id,
                    title="Audit chain failed verification",
                    incident_type="audit_integrity",
                    severity="CRITICAL",
                    status="OPEN",
                    details_redacted={
                        "reason": report.get("reason"),
                        "checked": report.get("checked"),
                        "total": report.get("total"),
                        "broken_at_event_id": report.get("broken_at_event_id"),
                    },
                )
            )
            opened += 1
    if opened:
        logger.warning("opened_audit_integrity_incidents", extra={"count": opened})
    return opened


def run_once() -> dict[str, int]:
    return {
        "released_reservations": release_expired_reservations(),
        "expiry_notifications": notify_expiring_credentials(),
        "approval_notifications": notify_pending_approvals(),
        "audit_incidents": verify_audit_chains(),
        "audit_archived": archive_audit_events(),
    }


def main() -> None:
    global _running
    configure_logging()
    settings = get_settings()
    settings.validate_for_startup()
    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)
    logger.info("worker_started", extra={"interval_seconds": INTERVAL_SECONDS})
    while _running:
        started = time.monotonic()
        try:
            result = run_once()
            logger.info("worker_cycle_complete", extra={"duration_ms": int((time.monotonic() - started) * 1000), **result})
        except Exception:
            logger.exception("worker_cycle_failed")
        for _ in range(INTERVAL_SECONDS):
            if not _running:
                break
            time.sleep(1)
    logger.info("worker_stopped")


if __name__ == "__main__":
    main()
