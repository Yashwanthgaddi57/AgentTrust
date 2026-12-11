"""Human approval workflow."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.audit import record_audit_event
from agenttrust.core.constants import ApprovalStatus
from agenttrust.core.crypto import sha256_hex
from agenttrust.core.db import get_db
from agenttrust.core.exceptions import Conflict, NotFound, PermissionDenied, ValidationError
from agenttrust.core.models import ApprovalDecision, ApprovalRequest, Notification
from agenttrust.core.servicenow import send_approval_to_servicenow
from agenttrust.core.tokens import issue_approval_token

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import approval_dict, iso

router = APIRouter(prefix="/api/v1/approvals", tags=["approvals"])


class DecisionRequest(BaseModel):
    reason: str = Field(default="", max_length=2000)


def _get_approval(db: Session, ctx: AuthContext, approval_id: str) -> ApprovalRequest:
    approval = db.get(ApprovalRequest, approval_id)
    if approval is None or approval.org_id != ctx.org.id:
        raise NotFound("Approval request not found.")
    return approval


def _expire_if_needed(approval: ApprovalRequest) -> None:
    expires = approval.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=UTC)
    if approval.status == ApprovalStatus.PENDING and expires < datetime.now(UTC):
        approval.status = ApprovalStatus.EXPIRED


@router.get("")
def list_approvals(
    ctx: AuthContext = Depends(require_permission("approval:read")),
    db: Session = Depends(get_db),
    status: str | None = Query(default=None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
):
    stmt = select(ApprovalRequest).where(ApprovalRequest.org_id == ctx.org.id)
    if status:
        stmt = stmt.where(ApprovalRequest.status == status.upper())
    rows = db.scalars(
        stmt.order_by(ApprovalRequest.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    for approval in rows:
        _expire_if_needed(approval)
    db.commit()
    return {"approvals": [approval_dict(a) for a in rows], "page": page, "page_size": page_size}


@router.get("/{approval_id}")
def get_approval(
    approval_id: str,
    ctx: AuthContext = Depends(require_permission("approval:read")),
    db: Session = Depends(get_db),
):
    approval = _get_approval(db, ctx, approval_id)
    _expire_if_needed(approval)
    db.commit()
    decisions = db.scalars(
        select(ApprovalDecision).where(ApprovalDecision.approval_request_id == approval.id)
    ).all()
    data = approval_dict(approval)
    data["decisions"] = [
        {"decided_by": d.decided_by, "decision": d.decision, "reason": d.reason, "decided_at": iso(d.decided_at)}
        for d in decisions
    ]
    return data


def _decide(db: Session, ctx: AuthContext, approval: ApprovalRequest, action: str, reason: str):
    _expire_if_needed(approval)
    if approval.status == ApprovalStatus.EXPIRED:
        raise Conflict("This approval request has expired.")
    if approval.status != ApprovalStatus.PENDING:
        raise Conflict(f"This approval is already '{approval.status}'.")
    if approval.requested_by_user_id and approval.requested_by_user_id == ctx.user.id:
        raise PermissionDenied("You cannot decide on your own request (separation of duties).")

    decision_value = "APPROVED" if action == "approve" else "REJECTED"
    existing = db.scalar(
        select(ApprovalDecision).where(
            ApprovalDecision.approval_request_id == approval.id,
            ApprovalDecision.decided_by == ctx.user.id,
        )
    )
    if existing is not None:
        raise Conflict("You have already decided on this request.")

    db.add(
        ApprovalDecision(
            org_id=ctx.org.id,
            approval_request_id=approval.id,
            decided_by=ctx.user.id,
            decision=decision_value,
            reason=reason,
        )
    )
    db.flush()

    token = None
    if action == "reject":
        approval.status = ApprovalStatus.REJECTED
    else:
        approval.approvals_received += 1
        if approval.approvals_received >= approval.required_approvals:
            approval.status = ApprovalStatus.APPROVED
            expires = approval.expires_at
            if expires.tzinfo is None:
                expires = expires.replace(tzinfo=UTC)
            token = issue_approval_token(
                approval_id=approval.id,
                org_id=ctx.org.id,
                agent_id=approval.agent_id,
                tool_id=approval.tool_id,
                request_digest=approval.parameters_digest,
                policy_version_id=approval.policy_version_id or "",
                approver_id=ctx.user.id,
                expires_at=int(expires.timestamp()),
            )
            approval.approval_token_hash = sha256_hex(token)

    record_audit_event(
        db,
        org_id=ctx.org.id,
        event_type="approval_decision",
        decision=decision_value,
        action=approval.action,
        project_id=approval.project_id,
        agent_id=approval.agent_id,
        user_id=ctx.user.id,
        tool_id=approval.tool_id,
        resource=approval.resource,
        parameters=approval.parameters_redacted,
        approval_id=approval.id,
        decision_reason=reason or f"Approval {decision_value.lower()}",
        execution_status="",
        correlation_id=approval.id,
        request_id=approval.id,
    )
    db.add(
        Notification(
            org_id=ctx.org.id,
            type="approval",
            title=f"Approval {decision_value.lower()}",
            message=f"{approval.tool_name} on {approval.agent_id} was {decision_value.lower()}.",
            severity="INFO",
        )
    )
    db.commit()
    return {
        "approval": approval_dict(approval),
        "decision": decision_value,
        "approval_token": token,
        "note": "The approval token is single-use and bound to the exact request digest."
        if token
        else None,
    }


@router.post("/{approval_id}/approve")
def approve(
    approval_id: str,
    payload: DecisionRequest,
    ctx: AuthContext = Depends(require_permission("approval:decide")),
    db: Session = Depends(get_db),
):
    approval = _get_approval(db, ctx, approval_id)
    return _decide(db, ctx, approval, "approve", payload.reason)


@router.post("/{approval_id}/reject")
def reject(
    approval_id: str,
    payload: DecisionRequest,
    ctx: AuthContext = Depends(require_permission("approval:decide")),
    db: Session = Depends(get_db),
):
    approval = _get_approval(db, ctx, approval_id)
    return _decide(db, ctx, approval, "reject", payload.reason)
