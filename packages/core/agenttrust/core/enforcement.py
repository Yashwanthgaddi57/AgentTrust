"""Reusable enforcement pipeline.

Both the enforcement gateway and the control plane (policy simulation, test
runs, playground) call into this module so that the decision logic is identical
everywhere. Execution side effects happen only in the gateway, after this module
returns an ``ALLOW``.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from agenttrust.core.audit import record_audit_event
from agenttrust.core.config import get_settings
from agenttrust.core.constants import AgentStatus, ApprovalStatus, Decision, ExecutionStatus, ToolStatus
from agenttrust.core.crypto import new_id, request_digest
from agenttrust.core.exceptions import (
    AuthenticationError,
    CredentialError,
    CredentialExpired,
    CredentialRevoked,
    PermissionDenied,
    RateLimited,
    ValidationError,
)
from agenttrust.core.firewall import aggregate, scan_request
from agenttrust.core.models import (
    Agent,
    AgentCredential,
    AgentToolAssignment,
    ApprovalRequest,
    AuthorizationRequest,
    Budget,
    BudgetReservation,
    Tool,
)
from agenttrust.core.policy_engine import PolicyEvaluation, evaluate_policy
from agenttrust.core.servicenow import send_approval_to_servicenow
from agenttrust.core.policy_resolver import load_effective_policy
from agenttrust.core.redis_client import try_get_redis
from agenttrust.core.tokens import verify_agent_token

SETTINGS = get_settings()

# In-process fallbacks used when Redis is unavailable. They are per-worker, not
# cluster-wide; Redis is the preferred store for these counters.
_LOCAL_RATE: dict[str, list[float]] = {}
_LOCAL_CIRCUIT: dict[str, dict[str, Any]] = {}


@dataclass
class DecisionOutcome:
    request_id: str
    agent: Agent
    tool: Tool
    action: str
    resource: str
    arguments: dict
    context: dict
    decision: str
    reason_code: str
    reason: str
    policy_evaluation: PolicyEvaluation | None
    firewall_findings: list[dict]
    firewall_action: str
    approval_id: str | None = None
    budget_reservation_id: str | None = None
    budget_id: str | None = None
    amount_cents: int = 0
    execution_status: str = ExecutionStatus.NOT_EXECUTED
    latency_ms: int = 0
    metadata: dict = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Agent authentication
# ---------------------------------------------------------------------------


def _to_aware(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def authenticate_agent(session: Session, token: str) -> tuple[Agent, dict]:
    """Verify an agent credential and return ``(agent, claims)``.

    Fails closed on any problem. Revocation is checked in Redis first and then
    authoritatively in the database.
    """
    if not token:
        raise AuthenticationError("Missing agent credential.")
    try:
        claims = verify_agent_token(token)
    except jwt.ExpiredSignatureError as exc:
        raise CredentialExpired("Agent credential has expired.") from exc
    except jwt.InvalidTokenError as exc:
        raise CredentialError("Agent credential is invalid.") from exc

    agent_id = claims.get("sub")
    org_id = claims.get("org_id")
    jti = claims.get("jti")
    if not agent_id or not org_id or not jti:
        raise CredentialError("Agent credential is missing required claims.")

    redis = try_get_redis()
    if redis is not None:
        try:
            if redis.exists(f"revoked:agent_cred:{jti}"):
                raise CredentialRevoked("Agent credential has been revoked.")
        except CredentialRevoked:
            raise
        except Exception:  # pragma: no cover - redis hiccup, DB is authoritative
            pass

    agent = session.get(Agent, agent_id)
    if agent is None or agent.org_id != org_id:
        raise CredentialError("Agent credential does not resolve to a known agent.")
    if agent.status != AgentStatus.ACTIVE:
        raise CredentialRevoked(f"Agent is {agent.status.lower()}; requests are denied.")

    credential = session.scalar(select(AgentCredential).where(AgentCredential.jti == jti))
    if credential is None:
        raise CredentialError("Agent credential is not registered.")
    if credential.agent_id != agent.id or credential.org_id != agent.org_id:
        raise CredentialError("Agent credential is bound to a different agent.")
    if credential.revoked_at is not None:
        raise CredentialRevoked("Agent credential has been revoked.")
    if _to_aware(credential.expires_at) <= datetime.now(UTC):
        raise CredentialExpired("Agent credential has expired.")

    return agent, claims


# ---------------------------------------------------------------------------
# Tool resolution
# ---------------------------------------------------------------------------


def resolve_tool(session: Session, agent: Agent, tool_name: str) -> Tool:
    matches = session.scalars(
        select(Tool).where(Tool.org_id == agent.org_id, Tool.name == tool_name)
    ).all()
    tool = next((t for t in matches if t.project_id == agent.project_id), matches[0] if matches else None)
    if tool is None:
        raise PermissionDenied(
            "Tool is not registered in this project.", details={"reason": "tool_not_found"}
        )
    if tool.status != ToolStatus.ACTIVE:
        raise PermissionDenied("Tool is disabled.", details={"reason": "tool_disabled"})

    assigned = session.scalar(
        select(AgentToolAssignment).where(
            AgentToolAssignment.agent_id == agent.id,
            AgentToolAssignment.tool_id == tool.id,
        )
    )
    allowed = tool.name in (agent.allowed_tools or [])
    if assigned is None and not allowed:
        raise PermissionDenied(
            "Agent is not authorized to use this tool.", details={"reason": "tool_not_assigned"}
        )
    return tool


def check_scopes(agent_claims_scope: str, tool: Tool) -> None:
    required = set(tool.required_scopes or [])
    if not required:
        return
    granted = set((agent_claims_scope or "").split())
    missing = required - granted
    if missing:
        raise PermissionDenied(
            "Agent credential is missing required scopes.",
            details={"reason": "missing_scope", "missing": sorted(missing)},
        )


# ---------------------------------------------------------------------------
# Context construction
# ---------------------------------------------------------------------------


def build_context(
    *,
    agent: Agent,
    tool: Tool,
    action: str,
    resource: str | None,
    arguments: dict,
    extra: dict | None = None,
) -> dict[str, Any]:
    now = datetime.now(UTC)
    resource_value = resource or tool.name
    resource_dict: dict[str, Any] = {
        "id": resource_value,
        "type": tool.name,
        "tenant_id": agent.org_id,
        "cross_tenant": False,
    }
    if extra and isinstance(extra.get("resource"), dict):
        resource_dict.update(extra["resource"])
    if resource_dict.get("tenant_id") not in (None, agent.org_id):
        resource_dict["cross_tenant"] = True

    amount = 0
    if isinstance(arguments.get("amount"), (int, float)):
        amount = int(round(float(arguments["amount"]) * 100))
    context = {
        "agent": {
            "id": agent.id,
            "name": agent.name,
            "type": agent.agent_type,
            "framework": agent.framework,
            "environment": agent.environment,
            "risk": agent.risk_classification,
            "status": agent.status,
            "owner_id": agent.owner_id,
            "project_id": agent.project_id,
            "group_id": agent.group_id,
        },
        "organization": {"id": agent.org_id},
        "project": {"id": agent.project_id},
        "environment": agent.environment,
        "tool": {
            "id": tool.id,
            "name": tool.name,
            "type": tool.tool_type,
            "risk": tool.risk_classification,
            "data_classification": tool.data_classification,
            "action": tool.action,
        },
        "action": action or tool.action,
        "resource": resource_dict,
        "resource_id": resource_value,
        "params": arguments,
        "spending": {"amount_cents": amount},
        "approval": {"status": (extra or {}).get("approval_status", "none")},
        "time": {"hour": now.hour, "weekday": now.weekday(), "iso": now.isoformat()},
        "context": (extra or {}).get("context", {}),
    }
    return context


# ---------------------------------------------------------------------------
# Rate limiting & circuit breaker
# ---------------------------------------------------------------------------


def check_rate_limit(agent: Agent) -> None:
    key = f"rate:agent:{agent.id}"
    window = 60
    limit = SETTINGS.gateway_rate_limit_per_minute
    redis = try_get_redis()
    if redis is not None:
        try:
            count = redis.incr(key)
            if count == 1:
                redis.expire(key, window)
            if count > limit:
                raise RateLimited(f"Agent exceeded {limit} requests per minute.")
            return
        except RateLimited:
            raise
        except Exception:  # pragma: no cover
            pass
    now = time.time()
    bucket = _LOCAL_RATE.setdefault(agent.id, [])
    while bucket and bucket[0] < now - window:
        bucket.pop(0)
    if len(bucket) >= limit:
        raise RateLimited(f"Agent exceeded {limit} requests per minute.")
    bucket.append(now)


def circuit_is_open(tool: Tool) -> bool:
    state = _LOCAL_CIRCUIT.get(tool.id)
    if not state:
        return False
    return state.get("open_until", 0) > time.time()


def record_tool_outcome(tool: Tool, *, success: bool) -> None:
    state = _LOCAL_CIRCUIT.setdefault(tool.id, {"failures": 0, "open_until": 0})
    if success:
        state["failures"] = 0
        return
    state["failures"] = int(state.get("failures", 0)) + 1
    if state["failures"] >= 5:
        state["open_until"] = time.time() + 30
        state["failures"] = 0


# ---------------------------------------------------------------------------
# Budgets
# ---------------------------------------------------------------------------


def _active_reserved_cents(session: Session, budget_id: str) -> int:
    total = session.scalar(
        select(func.coalesce(func.sum(BudgetReservation.amount_cents), 0)).where(
            BudgetReservation.budget_id == budget_id,
            BudgetReservation.status == "RESERVED",
            BudgetReservation.expires_at > datetime.now(UTC),
        )
    )
    return int(total or 0)


def find_budget(session: Session, agent: Agent) -> Budget | None:
    candidates = session.scalars(
        select(Budget).where(Budget.org_id == agent.org_id, Budget.suspended.is_(False))
    ).all()
    by_scope = {(b.scope_type, b.scope_id): b for b in candidates}
    for scope_type, scope_id in (
        ("agent", agent.id),
        ("project", agent.project_id),
        ("org", agent.org_id),
    ):
        if (scope_type, scope_id) in by_scope:
            return by_scope[(scope_type, scope_id)]
    return None


def reserve_budget(session: Session, agent: Agent, amount_cents: int, request_id: str) -> tuple[Budget | None, BudgetReservation | None, str]:
    """Try to reserve ``amount_cents``.

    Returns ``(budget, reservation, deny_reason)``. ``deny_reason`` is empty when
    the reservation succeeded (or no budget applies).
    """
    budget = find_budget(session, agent)
    if budget is None:
        return None, None, ""
    if budget.suspended:
        return budget, None, "BUDGET_SUSPENDED"

    locked = session.scalars(
        select(Budget).where(Budget.id == budget.id).with_for_update()
    ).first()
    if locked is None:
        return budget, None, "BUDGET_SUSPENDED"
    budget = locked

    if budget.per_request_limit_cents and amount_cents > budget.per_request_limit_cents:
        return budget, None, "PER_REQUEST_LIMIT_EXCEEDED"

    reserved = _active_reserved_cents(session, budget.id)
    available = budget.limit_cents - budget.spent_cents - reserved
    if amount_cents > available:
        return budget, None, "BUDGET_EXCEEDED"

    if amount_cents <= 0:
        return budget, None, ""

    reservation = BudgetReservation(
        org_id=agent.org_id,
        budget_id=budget.id,
        request_id=request_id,
        amount_cents=amount_cents,
        status="RESERVED",
        expires_at=datetime.now(UTC) + timedelta(minutes=5),
    )
    session.add(reservation)
    session.flush()
    return budget, reservation, ""


def settle_budget(session: Session, reservation_id: str | None, *, commit: bool) -> None:
    if not reservation_id:
        return
    reservation = session.get(BudgetReservation, reservation_id)
    if reservation is None or reservation.status != "RESERVED":
        return
    reservation.settled_at = datetime.now(UTC)
    if commit:
        reservation.status = "CONSUMED"
        budget = session.get(Budget, reservation.budget_id)
        if budget is not None:
            budget.spent_cents += reservation.amount_cents
    else:
        reservation.status = "RELEASED"
    session.flush()


# ---------------------------------------------------------------------------
# Main evaluation
# ---------------------------------------------------------------------------


def _firewall_config(session: Session, agent: Agent) -> dict[str, str]:
    from agenttrust.core.models import Organization

    org = session.get(Organization, agent.org_id)
    if org is None:
        return {}
    settings = org.settings or {}
    config = settings.get("firewall") or {}
    return {str(k): str(v) for k, v in config.items()} if isinstance(config, dict) else {}


def _kill_switch_active(session: Session, agent: Agent) -> bool:
    from agenttrust.core.models import Organization, PlatformSetting

    org = session.get(Organization, agent.org_id)
    if org is not None:
        gw = (org.settings or {}).get("gateway") or {}
        if isinstance(gw, dict) and gw.get("kill_switch"):
            return True
    setting = session.scalar(select(PlatformSetting).where(PlatformSetting.key == "gateway_kill_switch"))
    if setting is not None and isinstance(setting.value, dict):
        return bool(setting.value.get("enabled"))
    return False


def evaluate_request(
    session: Session,
    *,
    agent: Agent,
    tool_name: str,
    action: str = "invoke",
    resource: str | None = None,
    arguments: dict | None = None,
    requested_amount_cents: int | None = None,
    extra_context: dict | None = None,
    reserve: bool = True,
    record: bool = True,
    create_approval: bool = True,
    enforce_rate_limit: bool = True,
    approval_status: str = "none",
) -> DecisionOutcome:
    """Run the full deterministic decision pipeline (no execution)."""
    started = time.perf_counter()
    arguments = arguments or {}
    request_id = new_id("req")
    correlation_id = (extra_context or {}).get("correlation_id") or new_id("cor")

    def finish(
        decision: str,
        reason_code: str,
        reason: str,
        *,
        policy_eval: PolicyEvaluation | None = None,
        findings: list[dict] | None = None,
        firewall_action: str = "NONE",
        approval_id: str | None = None,
        budget: Budget | None = None,
        reservation: BudgetReservation | None = None,
        amount_cents: int = 0,
        metadata: dict | None = None,
    ) -> DecisionOutcome:
        latency = int((time.perf_counter() - started) * 1000)
        outcome = DecisionOutcome(
            request_id=request_id,
            agent=agent,
            tool=tool,  # type: ignore[possibly-undefined]
            action=action,
            resource=resource or tool_name,
            arguments=arguments,
            context=context,  # type: ignore[possibly-undefined]
            decision=decision,
            reason_code=reason_code,
            reason=reason,
            policy_evaluation=policy_eval,
            firewall_findings=findings or [],
            firewall_action=firewall_action,
            approval_id=approval_id,
            budget_reservation_id=reservation.id if reservation else None,
            budget_id=budget.id if budget else None,
            amount_cents=amount_cents,
            execution_status=ExecutionStatus.PENDING_APPROVAL
            if decision == Decision.REQUIRE_APPROVAL
            else ExecutionStatus.NOT_EXECUTED,
            latency_ms=latency,
            metadata=metadata or {},
        )
        if record:
            _persist(session, outcome, correlation_id, extra_context or {})
        return outcome

    # 1. Kill switch
    if _kill_switch_active(session, agent):
        context = {"agent": {"id": agent.id}, "tool": {"name": tool_name}, "params": arguments}
        tool = Tool(id="", org_id=agent.org_id, project_id=agent.project_id, name=tool_name)
        return finish(
            Decision.DENY,
            "KILL_SWITCH_ACTIVE",
            "The organization kill switch is engaged. All agent actions are denied.",
        )

    # 2. Resolve tool (authorization to use the tool at all)
    try:
        tool = resolve_tool(session, agent, tool_name)
    except PermissionDenied as exc:
        context = build_context(agent=agent, tool=Tool(id="", org_id=agent.org_id, project_id=agent.project_id, name=tool_name), action=action, resource=resource, arguments=arguments, extra=extra_context)
        tool = Tool(id="", org_id=agent.org_id, project_id=agent.project_id, name=tool_name)
        return finish(Decision.DENY, str(exc.details.get("reason", "TOOL_NOT_ALLOWED")).upper(), exc.message)

    # 3. Rate limiting
    if enforce_rate_limit:
        try:
            check_rate_limit(agent)
        except RateLimited as exc:
            context = build_context(agent=agent, tool=tool, action=action, resource=resource, arguments=arguments, extra=extra_context)
            return finish(Decision.DENY, "RATE_LIMITED", exc.message)

    # 4. Argument validation
    from agenttrust.core.executor import validate_arguments

    try:
        validate_arguments(tool.input_schema, arguments)
    except ValidationError as exc:
        context = build_context(agent=agent, tool=tool, action=action, resource=resource, arguments=arguments, extra=extra_context)
        return finish(Decision.DENY, "INVALID_PARAMETERS", exc.message)

    # 5. Context
    context = build_context(
        agent=agent,
        tool=tool,
        action=action,
        resource=resource,
        arguments=arguments,
        extra={**(extra_context or {}), "approval_status": approval_status},
    )

    # 6. Firewall
    findings = scan_request(
        tool_name=tool.name,
        tool_data_classification=tool.data_classification,
        params=arguments,
        context=context,
        config=_firewall_config(session, agent),
    )
    finding_dicts = [f.to_dict() for f in findings]
    fw = aggregate(findings)

    # 7. Budget (only when the request has a monetary amount)
    amount_cents = requested_amount_cents or context["spending"]["amount_cents"]
    budget: Budget | None = None
    reservation: BudgetReservation | None = None
    budget_deny = ""
    if reserve and amount_cents > 0:
        budget, reservation, budget_deny = reserve_budget(session, agent, amount_cents, request_id)
    elif amount_cents > 0:
        budget = find_budget(session, agent)
        if budget is not None:
            if budget.suspended:
                budget_deny = "BUDGET_SUSPENDED"
            elif budget.per_request_limit_cents and amount_cents > budget.per_request_limit_cents:
                budget_deny = "PER_REQUEST_LIMIT_EXCEEDED"
            elif amount_cents > (budget.limit_cents - budget.spent_cents - _active_reserved_cents(session, budget.id)):
                budget_deny = "BUDGET_EXCEEDED"

    if budget_deny:
        return finish(
            Decision.DENY,
            budget_deny,
            "The request exceeds the configured budget controls for this agent.",
            findings=finding_dicts,
            firewall_action=fw["action"],
            budget=budget,
            amount_cents=amount_cents,
        )

    # 8. Policy evaluation (authoritative)
    bundle = load_effective_policy(session, agent)
    if not bundle.rules:
        return finish(
            Decision.DENY,
            "NO_POLICY_ASSIGNED",
            "No published policy is assigned to this agent. AgentTrust denies by default.",
            findings=finding_dicts,
            firewall_action=fw["action"],
            budget=budget,
            reservation=reservation,
            amount_cents=amount_cents,
        )

    policy_eval = evaluate_policy(bundle, context)

    # 9. Combine firewall and policy (deny wins)
    if fw["blocked"]:
        return finish(
            Decision.DENY,
            next((f["reason_code"] for f in finding_dicts if f["action"] == "BLOCK"), "FIREWALL_BLOCKED"),
            "Blocked by a deterministic security control.",
            policy_eval=policy_eval,
            findings=finding_dicts,
            firewall_action=fw["action"],
            budget=budget,
            reservation=reservation,
            amount_cents=amount_cents,
        )

    if policy_eval.decision == Decision.DENY:
        return finish(
            Decision.DENY,
            policy_eval.reason_code,
            policy_eval.reason,
            policy_eval=policy_eval,
            findings=finding_dicts,
            firewall_action=fw["action"],
            budget=budget,
            reservation=reservation,
            amount_cents=amount_cents,
        )

    needs_approval = policy_eval.decision == Decision.REQUIRE_APPROVAL or fw["requires_approval"]
    if budget is not None and budget.approval_threshold_cents and amount_cents > budget.approval_threshold_cents:
        needs_approval = True

    if needs_approval:
        # An approval does not reserve budget: budget is re-checked and reserved
        # again at execution time, after the approval is validated.
        if reservation is not None:
            settle_budget(session, reservation.id, commit=False)
            reservation = None
        approval_id = None
        if create_approval:
            approval = _create_approval_request(
                session,
                agent=agent,
                tool=tool,
                action=action,
                resource=context["resource_id"],
                arguments=arguments,
                policy_version_id=policy_eval.policy_version_ids[0] if policy_eval.policy_version_ids else None,
                reason=policy_eval.reason,
                correlation_id=correlation_id,
            )
            approval_id = approval.id
        return finish(
            Decision.REQUIRE_APPROVAL,
            policy_eval.reason_code if policy_eval.decision == Decision.REQUIRE_APPROVAL else "APPROVAL_REQUIRED",
            policy_eval.reason if policy_eval.decision == Decision.REQUIRE_APPROVAL else "A human approval is required before this action can execute.",
            policy_eval=policy_eval,
            findings=finding_dicts,
            firewall_action=fw["action"],
            approval_id=approval_id,
            budget=budget,
            reservation=reservation,
            amount_cents=amount_cents,
        )

    return finish(
        Decision.ALLOW,
        policy_eval.reason_code,
        policy_eval.reason,
        policy_eval=policy_eval,
        findings=finding_dicts,
        firewall_action=fw["action"],
        budget=budget,
        reservation=reservation,
        amount_cents=amount_cents,
    )


def approval_digest(*, agent_id: str, tool_id: str, action: str, resource: str, arguments: dict) -> str:
    return request_digest(
        {
            "agent_id": agent_id,
            "tool_id": tool_id,
            "action": action,
            "resource": resource,
            "arguments": arguments,
        }
    )


def _create_approval_request(
    session: Session,
    *,
    agent: Agent,
    tool: Tool,
    action: str,
    resource: str,
    arguments: dict,
    policy_version_id: str | None,
    reason: str,
    correlation_id: str,
) -> ApprovalRequest:
    digest = approval_digest(
        agent_id=agent.id, tool_id=tool.id, action=action, resource=resource, arguments=arguments
    )
    from agenttrust.core.redaction import redact_params

    approval = ApprovalRequest(
        org_id=agent.org_id,
        project_id=agent.project_id,
        agent_id=agent.id,
        tool_id=tool.id,
        tool_name=tool.name,
        action=action,
        resource=resource,
        parameters_redacted=redact_params(arguments),
        parameters_digest=digest,
        policy_version_id=policy_version_id,
        reason=reason,
        required_approvals=1,
        approvals_received=0,
        status=ApprovalStatus.PENDING,
        expires_at=datetime.now(UTC) + timedelta(minutes=30),
    )
    session.add(approval)
    session.flush()
    
    # Send approval request to ServiceNow if configured
    try:
        send_approval_to_servicenow(
            approval_id=approval.id,
            agent_name=agent.name,
            tool_name=tool.name,
            action=action,
            reason=reason,
            parameters=redact_params(arguments),
            risk_level=tool.risk_classification or "MEDIUM",
            org_id=agent.org_id,
        )
    except Exception as exc:
        # Log but don't fail the approval creation
        import logging
        logging.getLogger(__name__).warning(
            f"Failed to send approval to ServiceNow: {exc}"
        )
    
    return approval


def _persist(session: Session, outcome: DecisionOutcome, correlation_id: str, extra: dict) -> None:
    from agenttrust.core.redaction import redact_params

    request = AuthorizationRequest(
        id=outcome.request_id,
        org_id=outcome.agent.org_id,
        project_id=outcome.agent.project_id,
        agent_id=outcome.agent.id,
        delegating_user_id=extra.get("delegating_user_id"),
        tool_id=outcome.tool.id,
        tool_name=outcome.tool.name,
        action=outcome.action,
        resource=outcome.resource[:500],
        environment=outcome.agent.environment,
        parameters_redacted=redact_params(outcome.arguments),
        parameters_digest=approval_digest(
            agent_id=outcome.agent.id,
            tool_id=outcome.tool.id,
            action=outcome.action,
            resource=outcome.resource,
            arguments=outcome.arguments,
        ),
        idempotency_key=extra.get("idempotency_key"),
        correlation_id=correlation_id,
        source_ip=extra.get("source_ip", ""),
        user_agent=extra.get("user_agent", ""),
    )
    session.add(request)
    session.flush()

    from agenttrust.core.models import AuthorizationDecision

    policy_eval = outcome.policy_evaluation
    session.add(
        AuthorizationDecision(
            org_id=outcome.agent.org_id,
            request_id=outcome.request_id,
            decision=outcome.decision,
            reason_code=outcome.reason_code,
            decision_reason=outcome.reason,
            policy_version_id=policy_eval.policy_version_ids[0] if policy_eval and policy_eval.policy_version_ids else None,
            policy_version_label=", ".join(policy_eval.policy_version_labels) if policy_eval else "",
            matched_rule_id=policy_eval.matched_rule_id if policy_eval else None,
            firewall_actions=outcome.firewall_findings,
            approval_id=outcome.approval_id,
            execution_status=outcome.execution_status,
            latency_ms=outcome.latency_ms,
        )
    )
    record_audit_event(
        session,
        org_id=outcome.agent.org_id,
        event_type="authorization",
        decision=outcome.decision,
        action=outcome.action,
        project_id=outcome.agent.project_id,
        agent_id=outcome.agent.id,
        tool_id=outcome.tool.id,
        resource=outcome.resource,
        parameters=outcome.arguments,
        policy_version_id=policy_eval.policy_version_ids[0] if policy_eval and policy_eval.policy_version_ids else None,
        decision_reason=outcome.reason,
        approval_id=outcome.approval_id,
        execution_status=outcome.execution_status,
        correlation_id=correlation_id,
        request_id=outcome.request_id,
        latency_ms=outcome.latency_ms,
    )
    session.flush()
