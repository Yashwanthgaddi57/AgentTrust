"""Gateway orchestration: decide, then — only if allowed — execute."""

from __future__ import annotations

import json
import time
from datetime import UTC, datetime
from typing import Any

import jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.config import get_settings
from agenttrust.core.constants import ApprovalStatus, Decision, ExecutionStatus
from agenttrust.core.enforcement import (
    DecisionOutcome,
    approval_digest,
    authenticate_agent,
    check_scopes,
    circuit_is_open,
    evaluate_request,
    record_tool_outcome,
    settle_budget,
)
from agenttrust.core.audit import record_audit_event
from agenttrust.core.exceptions import (
    ApprovalConsumed,
    ApprovalExpired,
    ApprovalMismatch,
    NotFound,
    PermissionDenied,
)
from agenttrust.core.executor import execute_tool
from agenttrust.core.firewall import aggregate, scan_response
from agenttrust.core.models import (
    Agent,
    ApprovalDecision,
    ApprovalRequest,
    AuthorizationDecision,
    AuthorizationRequest,
    ExecutionRecord,
    Tool,
    UsageRecord,
)
from agenttrust.core.redaction import redact_text
from agenttrust.core.tokens import verify_approval_token

SETTINGS = get_settings()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat()


def _base_response(outcome: DecisionOutcome, correlation_id: str) -> dict[str, Any]:
    policy_eval = outcome.policy_evaluation
    return {
        "request_id": outcome.request_id,
        "correlation_id": correlation_id,
        "decision": outcome.decision,
        "reason_code": outcome.reason_code,
        "reason": outcome.reason,
        "policy_version": ", ".join(policy_eval.policy_version_labels) if policy_eval else None,
        "policy_version_id": policy_eval.policy_version_ids[0] if policy_eval and policy_eval.policy_version_ids else None,
        "matched_rule_id": policy_eval.matched_rule_id if policy_eval else None,
        "approval_id": outcome.approval_id,
        "execution_status": str(outcome.execution_status),
        "firewall_actions": outcome.firewall_findings,
        "latency_ms": outcome.latency_ms,
    }


def _redact_output(value: Any, depth: int = 0) -> Any:
    if depth > 6:
        return "[redacted]"
    if isinstance(value, dict):
        return {k: _redact_output(v, depth + 1) for k, v in value.items()}
    if isinstance(value, list):
        return [_redact_output(v, depth + 1) for v in value[:200]]
    if isinstance(value, str):
        return redact_text(value)[0]
    return value


def find_idempotent_result(
    session: Session, *, agent: Agent, idempotency_key: str | None
) -> dict[str, Any] | None:
    if not idempotency_key:
        return None
    request = session.scalar(
        select(AuthorizationRequest).where(
            AuthorizationRequest.org_id == agent.org_id,
            AuthorizationRequest.agent_id == agent.id,
            AuthorizationRequest.idempotency_key == idempotency_key,
        )
    )
    if request is None:
        return None
    execution = session.scalar(
        select(ExecutionRecord).where(ExecutionRecord.request_id == request.id)
    )
    decision = session.scalar(
        select(AuthorizationDecision).where(AuthorizationDecision.request_id == request.id)
    )
    if execution is None or decision is None:
        return None
    meta = execution.response_metadata or {}
    return {
        "request_id": request.id,
        "correlation_id": request.correlation_id,
        "decision": decision.decision,
        "reason_code": decision.reason_code,
        "reason": decision.decision_reason,
        "policy_version": decision.policy_version_label or None,
        "policy_version_id": decision.policy_version_id,
        "matched_rule_id": decision.matched_rule_id,
        "approval_id": decision.approval_id,
        "execution_status": decision.execution_status,
        "firewall_actions": decision.firewall_actions or [],
        "latency_ms": decision.latency_ms,
        "result": meta.get("result"),
        "simulated": execution.simulated,
        "executed_at": _iso(execution.created_at),
        "idempotent_replay": True,
    }


def validate_and_consume_approval(
    session: Session,
    *,
    agent: Agent,
    approval_token: str,
    arguments: dict,
    action: str,
    resource: str,
) -> str:
    """Validate a single-use approval token and consume it atomically."""
    try:
        claims = verify_approval_token(approval_token)
    except jwt.ExpiredSignatureError as exc:
        raise ApprovalExpired("The approval has expired.") from exc
    except jwt.InvalidTokenError as exc:
        raise ApprovalMismatch("The approval token is invalid.") from exc

    approval_id = claims.get("sub")
    if not approval_id:
        raise ApprovalMismatch("The approval token is missing its approval id.")
    if claims.get("agent_id") != agent.id:
        raise ApprovalMismatch("This approval was issued for a different agent.")
    if claims.get("tool_id") is None:
        raise ApprovalMismatch("This approval is not bound to a tool.")

    approval = session.scalars(
        select(ApprovalRequest)
        .where(ApprovalRequest.id == approval_id, ApprovalRequest.org_id == agent.org_id)
        .with_for_update()
    ).first()
    if approval is None:
        raise ApprovalMismatch("Approval request not found.")
    if approval.status == ApprovalStatus.CONSUMED or approval.consumed_at is not None:
        raise ApprovalConsumed("This approval has already been used.")
    if approval.status != ApprovalStatus.APPROVED:
        raise ApprovalMismatch(f"Approval is '{approval.status}', not APPROVED.")
    if _iso(approval.expires_at) and datetime.now(UTC) > approval.expires_at.replace(tzinfo=approval.expires_at.tzinfo or UTC):
        raise ApprovalExpired("The approval request has expired.")
    if approval.tool_id != claims.get("tool_id"):
        raise ApprovalMismatch("Approval token tool does not match the approval request.")

    current_digest = approval_digest(
        agent_id=agent.id,
        tool_id=approval.tool_id,
        action=action,
        resource=resource,
        arguments=arguments,
    )
    if current_digest != approval.parameters_digest:
        raise ApprovalMismatch("The request differs from the request that was approved.")
    if claims.get("digest") != current_digest:
        raise ApprovalMismatch("The approval token is bound to a different request digest.")

    decision = session.scalar(
        select(ApprovalDecision).where(
            ApprovalDecision.approval_request_id == approval.id,
            ApprovalDecision.decision == "APPROVED",
        )
    )
    if decision is None:
        raise ApprovalMismatch("No approving decision exists for this request.")
    if approval.requested_by_user_id and decision.decided_by == approval.requested_by_user_id:
        raise PermissionDenied("Self-approval is not permitted.")

    # Single use: mark consumed before execution.
    approval.status = ApprovalStatus.CONSUMED
    approval.consumed_at = datetime.now(UTC)
    session.flush()
    return approval.id


# ---------------------------------------------------------------------------
# Execute flow
# ---------------------------------------------------------------------------


async def run_execute(
    session: Session,
    *,
    agent: Agent,
    claims: dict,
    tool_name: str,
    action: str,
    resource: str | None,
    arguments: dict,
    idempotency_key: str | None,
    correlation_id: str | None,
    approval_token: str | None,
    requested_amount_cents: int | None,
    currency: str,
    source_ip: str,
    user_agent: str,
) -> dict[str, Any]:
    cached = find_idempotent_result(session, agent=agent, idempotency_key=idempotency_key)
    if cached is not None:
        return cached

    try:
        resolved_tool = _tool_stub(session, agent, tool_name)
    except PermissionDenied:
        # Tool is unknown/disabled/unassigned. evaluate_request turns this into a
        # structured, audited DENY instead of a bare transport error.
        resolved_tool = None
    if resolved_tool is not None:
        check_scopes(claims.get("scope", ""), resolved_tool)

    correlation = correlation_id or ""
    if not correlation:
        from agenttrust.core.crypto import new_id

        correlation = new_id("cor")

    extra = {
        "correlation_id": correlation,
        "idempotency_key": idempotency_key,
        "source_ip": source_ip,
        "user_agent": user_agent,
    }

    approval_id: str | None = None
    if approval_token:
        approval_id = validate_and_consume_approval(
            session,
            agent=agent,
            approval_token=approval_token,
            arguments=arguments,
            action=action,
            resource=resource or tool_name,
        )

    outcome = evaluate_request(
        session,
        agent=agent,
        tool_name=tool_name,
        action=action,
        resource=resource,
        arguments=arguments,
        requested_amount_cents=requested_amount_cents,
        extra_context=extra,
        reserve=True,
        record=True,
        create_approval=not approval_token,
        approval_status="approved" if approval_token else "none",
    )

    response = _base_response(outcome, correlation)

    # Execution only happens on an ALLOW decision.
    allowed = outcome.decision == Decision.ALLOW
    if approval_token and outcome.decision == Decision.REQUIRE_APPROVAL:
        # The approval satisfied the human-in-the-loop requirement; the policy
        # itself does not deny. Execution is permitted for this exact request.
        allowed = True
        response["decision"] = Decision.ALLOW
        response["reason_code"] = "APPROVED_EXECUTION"
        response["reason"] = "A human approver authorized this exact request."

    if not allowed:
        response["execution_status"] = str(outcome.execution_status)
        _finalize_denied(session, outcome)
        return response

    tool = outcome.tool
    if circuit_is_open(tool):
        settle_budget(session, outcome.budget_reservation_id, commit=False)
        _mark_decision(session, outcome.request_id, ExecutionStatus.FAILED)
        response.update(
            {
                "decision": Decision.DENY,
                "reason_code": "CIRCUIT_OPEN",
                "reason": "The downstream tool is failing repeatedly; the circuit breaker is open.",
                "execution_status": str(ExecutionStatus.NOT_EXECUTED),
            }
        )
        record_audit_event(
            session,
            org_id=agent.org_id,
            event_type="execution_failed",
            decision=Decision.DENY,
            action=action,
            project_id=agent.project_id,
            agent_id=agent.id,
            tool_id=tool.id,
            resource=resource or tool_name,
            parameters=arguments,
            decision_reason="Circuit breaker open",
            execution_status=str(ExecutionStatus.NOT_EXECUTED),
            correlation_id=correlation,
            request_id=outcome.request_id,
        )
        return response

    execution_started = time.perf_counter()
    result = await execute_tool(
        tool_name=tool.name,
        tool_type=tool.tool_type,
        handler=tool.handler,
        endpoint=tool.endpoint,
        allowed_destinations=tool.allowed_destinations or [],
        arguments=arguments,
        context=outcome.context,
        credential=None,
        timeout_ms=tool.timeout_ms or SETTINGS.gateway_request_timeout_ms,
        allow_private=SETTINGS.gateway_allow_private_egress,
    )
    execution_ms = int((time.perf_counter() - execution_started) * 1000)

    # Validate the response through the firewall before returning it.
    response_findings = scan_response(tool_name=tool.name, output=result.result)
    response_fw = aggregate(response_findings)
    safe_result = result.result
    if response_fw["redact"]:
        safe_result = _redact_output(safe_result)
    if response_fw["blocked"]:
        safe_result = None
        result.status = "FAILED"
        result.error_code = "RESPONSE_BLOCKED"
    if response_findings:
        response["firewall_actions"] = list(response["firewall_actions"]) + [
            f.to_dict() for f in response_findings
        ]

    record_tool_outcome(tool, success=result.status == "EXECUTED")
    settle_budget(
        session,
        outcome.budget_reservation_id,
        commit=result.status == "EXECUTED",
    )

    if outcome.amount_cents > 0:
        session.add(
            UsageRecord(
                org_id=agent.org_id,
                project_id=agent.project_id,
                agent_id=agent.id,
                tool_id=tool.id,
                request_id=outcome.request_id,
                kind="estimated_cost" if result.simulated else "actual_cost",
                amount_cents=outcome.amount_cents,
                currency=currency,
            )
        )

    execution = ExecutionRecord(
        org_id=agent.org_id,
        decision_id="",
        request_id=outcome.request_id,
        agent_id=agent.id,
        tool_id=tool.id,
        status=result.status,
        simulated=result.simulated,
        duration_ms=execution_ms,
        response_metadata={
            "result": safe_result,
            "error_code": result.error_code,
            "metadata": result.metadata or {},
        },
        error_code=result.error_code,
    )
    decision_row = _mark_decision(
        session,
        outcome.request_id,
        ExecutionStatus.EXECUTED if result.status == "EXECUTED" else ExecutionStatus.FAILED,
    )
    if decision_row is not None:
        execution.decision_id = decision_row.id
    session.add(execution)

    agent.last_active_at = datetime.now(UTC)

    record_audit_event(
        session,
        org_id=agent.org_id,
        event_type="execution",
        decision=Decision.ALLOW,
        action=action,
        project_id=agent.project_id,
        agent_id=agent.id,
        tool_id=tool.id,
        resource=resource or tool_name,
        parameters=arguments,
        policy_version_id=response.get("policy_version_id"),
        decision_reason=f"Tool execution {result.status.lower()}",
        approval_id=approval_id,
        execution_status=str(ExecutionStatus.EXECUTED if result.status == "EXECUTED" else ExecutionStatus.FAILED),
        correlation_id=correlation,
        request_id=outcome.request_id,
        latency_ms=execution_ms,
    )

    if result.status != "EXECUTED":
        # A failed downstream execution consumes no budget.
        settle_budget(session, outcome.budget_reservation_id, commit=False)

    response.update(
        {
            "execution_status": str(ExecutionStatus.EXECUTED if result.status == "EXECUTED" else ExecutionStatus.FAILED),
            "result": safe_result,
            "simulated": result.simulated,
            "executed_at": _iso(datetime.now(UTC)),
            "error_code": result.error_code or None,
        }
    )
    return response


def _tool_stub(session: Session, agent: Agent, tool_name: str) -> Tool:
    from agenttrust.core.enforcement import resolve_tool

    return resolve_tool(session, agent, tool_name)


def _mark_decision(session: Session, request_id: str, status: ExecutionStatus) -> AuthorizationDecision | None:
    decision = session.scalar(
        select(AuthorizationDecision).where(AuthorizationDecision.request_id == request_id)
    )
    if decision is not None:
        decision.execution_status = str(status)
        session.flush()
    return decision


def _finalize_denied(session: Session, outcome: DecisionOutcome) -> None:
    """Release any reservation held for a deny/approval response."""
    settle_budget(session, outcome.budget_reservation_id, commit=False)


async def run_authorize(
    session: Session,
    *,
    agent: Agent,
    claims: dict,
    tool_name: str,
    action: str,
    resource: str | None,
    arguments: dict,
    correlation_id: str | None,
    requested_amount_cents: int | None,
    currency: str,
    source_ip: str,
    user_agent: str,
) -> dict[str, Any]:
    try:
        resolved_tool = _tool_stub(session, agent, tool_name)
    except PermissionDenied:
        resolved_tool = None
    if resolved_tool is not None:
        check_scopes(claims.get("scope", ""), resolved_tool)

    correlation = correlation_id or ""
    if not correlation:
        from agenttrust.core.crypto import new_id

        correlation = new_id("cor")
    outcome = evaluate_request(
        session,
        agent=agent,
        tool_name=tool_name,
        action=action,
        resource=resource,
        arguments=arguments,
        requested_amount_cents=requested_amount_cents,
        extra_context={
            "correlation_id": correlation,
            "source_ip": source_ip,
            "user_agent": user_agent,
        },
        reserve=False,
        record=True,
        create_approval=True,
    )
    if outcome.decision != Decision.ALLOW:
        settle_budget(session, outcome.budget_reservation_id, commit=False)
    response = _base_response(outcome, correlation)
    response["note"] = (
        "An ALLOW authorization is not a reusable permission. Execute through "
        "POST /api/v1/gateway/execute so the gateway performs the action."
    )
    return response


# ---------------------------------------------------------------------------
# Tool discovery (used by MCP and the SDKs)
# ---------------------------------------------------------------------------


def discover_tools(session: Session, agent: Agent) -> list[dict[str, Any]]:
    from agenttrust.core.models import AgentToolAssignment

    assigned_ids = {
        row.tool_id
        for row in session.scalars(
            select(AgentToolAssignment).where(AgentToolAssignment.agent_id == agent.id)
        ).all()
    }
    tools = session.scalars(
        select(Tool).where(Tool.org_id == agent.org_id, Tool.status == "ACTIVE")
    ).all()
    discovered = []
    for tool in tools:
        if tool.id not in assigned_ids and tool.name not in (agent.allowed_tools or []):
            continue
        discovered.append(
            {
                "name": tool.name,
                "description": tool.description,
                "action": tool.action,
                "risk": tool.risk_classification,
                "data_classification": tool.data_classification,
                "input_schema": tool.input_schema or {"type": "object", "properties": {}},
                "required_scopes": tool.required_scopes or [],
            }
        )
    return discovered
