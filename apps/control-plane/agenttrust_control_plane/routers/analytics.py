"""Observability and analytics computed from real records."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from agenttrust.core.constants import ApprovalStatus, Decision, ExecutionStatus
from agenttrust.core.db import get_db
from agenttrust.core.models import (
    Agent,
    AgentCredential,
    AuditEvent,
    AuthorizationDecision,
    AuthorizationRequest,
    ApprovalRequest,
    ExecutionRecord,
    SecurityIncident,
    Tool,
    UsageRecord,
)

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import audit_dict, iso

router = APIRouter(prefix="/api/v1/analytics", tags=["analytics"])


def _percentiles(values: list[int]) -> dict:
    if not values:
        return {"p50": 0, "p95": 0, "p99": 0, "count": 0}
    ordered = sorted(values)
    def pick(p: float) -> int:
        index = min(len(ordered) - 1, max(0, int(round((len(ordered) - 1) * p))))
        return ordered[index]
    return {"p50": pick(0.50), "p95": pick(0.95), "p99": pick(0.99), "count": len(ordered)}


@router.get("/overview")
def overview(
    ctx: AuthContext = Depends(require_permission("analytics:read")),
    db: Session = Depends(get_db),
    days: int = Query(30, ge=1, le=365),
):
    since = datetime.now(UTC) - timedelta(days=days)
    org_id = ctx.org.id

    registered_agents = db.scalar(select(func.count()).select_from(Agent).where(Agent.org_id == org_id)) or 0
    active_agents = db.scalar(
        select(func.count()).select_from(Agent).where(Agent.org_id == org_id, Agent.status == "ACTIVE")
    ) or 0
    protected_tools = db.scalar(
        select(func.count()).select_from(Tool).where(Tool.org_id == org_id, Tool.status == "ACTIVE")
    ) or 0

    total_requests = db.scalar(
        select(func.count()).select_from(AuthorizationDecision).where(
            AuthorizationDecision.org_id == org_id, AuthorizationDecision.created_at >= since
        )
    ) or 0

    def decision_count(decision: str) -> int:
        return db.scalar(
            select(func.count()).select_from(AuthorizationDecision).where(
                AuthorizationDecision.org_id == org_id,
                AuthorizationDecision.decision == decision,
                AuthorizationDecision.created_at >= since,
            )
        ) or 0

    allowed = decision_count(Decision.ALLOW)
    denied = decision_count(Decision.DENY)
    approval_required = decision_count(Decision.REQUIRE_APPROVAL)

    pending_approvals = db.scalar(
        select(func.count()).select_from(ApprovalRequest).where(
            ApprovalRequest.org_id == org_id, ApprovalRequest.status == ApprovalStatus.PENDING
        )
    ) or 0

    open_incidents = db.scalar(
        select(func.count()).select_from(SecurityIncident).where(
            SecurityIncident.org_id == org_id, SecurityIncident.status == "OPEN"
        )
    ) or 0

    executions = db.scalar(
        select(func.count()).select_from(ExecutionRecord).where(
            ExecutionRecord.org_id == org_id, ExecutionRecord.created_at >= since
        )
    ) or 0
    failed_executions = db.scalar(
        select(func.count()).select_from(ExecutionRecord).where(
            ExecutionRecord.org_id == org_id,
            ExecutionRecord.created_at >= since,
            ExecutionRecord.status == "FAILED",
        )
    ) or 0

    auth_latencies = [
        int(v)
        for v in db.scalars(
            select(AuthorizationDecision.latency_ms).where(
                AuthorizationDecision.org_id == org_id, AuthorizationDecision.created_at >= since
            )
        ).all()
    ]
    exec_latencies = [
        int(v)
        for v in db.scalars(
            select(ExecutionRecord.duration_ms).where(
                ExecutionRecord.org_id == org_id, ExecutionRecord.created_at >= since
            )
        ).all()
    ]

    usage_cents = db.scalar(
        select(func.coalesce(func.sum(UsageRecord.amount_cents), 0)).where(
            UsageRecord.org_id == org_id, UsageRecord.created_at >= since
        )
    ) or 0

    return {
        "window_days": days,
        "registered_agents": int(registered_agents),
        "active_agents": int(active_agents),
        "protected_tools": int(protected_tools),
        "total_authorization_requests": int(total_requests),
        "allowed_actions": int(allowed),
        "denied_actions": int(denied),
        "approval_required_actions": int(approval_required),
        "pending_approvals": int(pending_approvals),
        "policy_violations": int(denied),
        "open_security_incidents": int(open_incidents),
        "executions": int(executions),
        "execution_failures": int(failed_executions),
        "gateway_error_rate": round(failed_executions / executions, 4) if executions else 0.0,
        "authorization_latency_ms": _percentiles(auth_latencies),
        "execution_latency_ms": _percentiles(exec_latencies),
        "usage_estimated_cents": int(usage_cents),
        "note": "Every metric is computed from persisted authorization, execution and usage records.",
    }


@router.get("/timeseries")
def timeseries(
    ctx: AuthContext = Depends(require_permission("analytics:read")),
    db: Session = Depends(get_db),
    days: int = Query(14, ge=1, le=365),
):
    since = datetime.now(UTC) - timedelta(days=days)
    rows = db.execute(
        select(
            func.date(AuthorizationDecision.created_at).label("day"),
            AuthorizationDecision.decision,
            func.count(),
        )
        .where(AuthorizationDecision.org_id == ctx.org.id, AuthorizationDecision.created_at >= since)
        .group_by("day", AuthorizationDecision.decision)
    ).all()
    buckets: dict[str, dict[str, int]] = {}
    for offset in range(days):
        day = (datetime.now(UTC) - timedelta(days=days - 1 - offset)).strftime("%Y-%m-%d")
        buckets[day] = {"ALLOW": 0, "DENY": 0, "REQUIRE_APPROVAL": 0}
    for day, decision, count in rows:
        key = str(day)
        if key in buckets and decision in buckets[key]:
            buckets[key][decision] = int(count)
    series = [{"date": day, **counts, "total": sum(counts.values())} for day, counts in buckets.items()]
    return {"series": series}


@router.get("/tools")
def top_tools(
    ctx: AuthContext = Depends(require_permission("analytics:read")),
    db: Session = Depends(get_db),
    days: int = Query(30, ge=1, le=365),
    limit: int = Query(10, ge=1, le=50),
):
    since = datetime.now(UTC) - timedelta(days=days)
    rows = db.execute(
        select(AuthorizationRequest.tool_name, func.count())
        .where(AuthorizationRequest.org_id == ctx.org.id, AuthorizationRequest.created_at >= since)
        .group_by(AuthorizationRequest.tool_name)
        .order_by(func.count().desc())
        .limit(limit)
    ).all()
    return {"tools": [{"tool": name, "requests": int(count)} for name, count in rows]}


@router.get("/policies")
def top_policies(
    ctx: AuthContext = Depends(require_permission("analytics:read")),
    db: Session = Depends(get_db),
    days: int = Query(30, ge=1, le=365),
    limit: int = Query(10, ge=1, le=50),
):
    since = datetime.now(UTC) - timedelta(days=days)
    rows = db.execute(
        select(AuthorizationDecision.matched_rule_id, AuthorizationDecision.decision, func.count())
        .where(
            AuthorizationDecision.org_id == ctx.org.id,
            AuthorizationDecision.created_at >= since,
            AuthorizationDecision.matched_rule_id.is_not(None),
        )
        .group_by(AuthorizationDecision.matched_rule_id, AuthorizationDecision.decision)
        .order_by(func.count().desc())
        .limit(limit)
    ).all()
    return {
        "rules": [
            {"rule_id": rule, "decision": decision, "count": int(count)} for rule, decision, count in rows
        ]
    }


@router.get("/agents")
def agent_usage(
    ctx: AuthContext = Depends(require_permission("analytics:read")),
    db: Session = Depends(get_db),
    days: int = Query(30, ge=1, le=365),
    limit: int = Query(20, ge=1, le=100),
):
    since = datetime.now(UTC) - timedelta(days=days)
    rows = db.execute(
        select(AuthorizationRequest.agent_id, func.count(), func.max(AuthorizationRequest.created_at))
        .where(AuthorizationRequest.org_id == ctx.org.id, AuthorizationRequest.created_at >= since)
        .group_by(AuthorizationRequest.agent_id)
        .order_by(func.count().desc())
        .limit(limit)
    ).all()
    names = {
        agent.id: agent.name
        for agent in db.scalars(select(Agent).where(Agent.org_id == ctx.org.id)).all()
    }
    return {
        "agents": [
            {"agent_id": agent_id, "name": names.get(agent_id, agent_id), "requests": int(count), "last_active": iso(last)}
            for agent_id, count, last in rows
        ]
    }


@router.get("/recent-events")
def recent_events(
    ctx: AuthContext = Depends(require_permission("analytics:read")),
    db: Session = Depends(get_db),
    limit: int = Query(20, ge=1, le=100),
):
    rows = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.org_id == ctx.org.id)
        .order_by(AuditEvent.sequence.desc())
        .limit(limit)
    ).all()
    return {"events": [audit_dict(e) for e in rows]}


@router.get("/credential-expiry")
def credential_expiry(
    ctx: AuthContext = Depends(require_permission("analytics:read")),
    db: Session = Depends(get_db),
    days: int = Query(7, ge=1, le=90),
):
    horizon = datetime.now(UTC) + timedelta(days=days)
    rows = db.scalars(
        select(AgentCredential).where(
            AgentCredential.org_id == ctx.org.id,
            AgentCredential.revoked_at.is_(None),
            AgentCredential.expires_at <= horizon,
        )
    ).all()
    names = {a.id: a.name for a in db.scalars(select(Agent).where(Agent.org_id == ctx.org.id)).all()}
    return {
        "credentials": [
            {
                "credential_id": c.id,
                "agent_id": c.agent_id,
                "agent_name": names.get(c.agent_id),
                "expires_at": iso(c.expires_at),
            }
            for c in rows
        ]
    }
