"""Interactive security playground backed by the real enforcement engine."""

from __future__ import annotations

from datetime import UTC, datetime

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.config import get_settings
from agenttrust.core.crypto import new_jti, sha256_hex
from agenttrust.core.db import get_db
from agenttrust.core.enforcement import evaluate_request
from agenttrust.core.exceptions import GatewayUnavailable, NotFound, ValidationError
from agenttrust.core.models import Agent, AgentCredential, AgentToolAssignment, Policy, Tool
from agenttrust.core.tokens import issue_agent_token

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import agent_dict, tool_dict

router = APIRouter(prefix="/api/v1/playground", tags=["playground"])
SETTINGS = get_settings()


class EvaluateRequest(BaseModel):
    agent_id: str
    tool: str
    action: str = "invoke"
    resource: str | None = None
    arguments: dict = Field(default_factory=dict)


class ExecuteRequest(EvaluateRequest):
    approval_token: str | None = None


def _agent(db: Session, ctx: AuthContext, agent_id: str) -> Agent:
    agent = db.get(Agent, agent_id)
    if agent is None or agent.org_id != ctx.org.id:
        raise NotFound("Agent not found.")
    return agent


def _scopes(db: Session, agent: Agent) -> list[str]:
    assignments = db.scalars(
        select(AgentToolAssignment).where(AgentToolAssignment.agent_id == agent.id)
    ).all()
    tool_ids = {a.tool_id for a in assignments} | set(agent.allowed_tools or [])
    scopes = {"gateway:execute"}
    tools = db.scalars(select(Tool).where(Tool.org_id == agent.org_id)).all()
    for tool in tools:
        if tool.id in tool_ids or tool.name in (agent.allowed_tools or []):
            scopes.update(tool.required_scopes or [])
    return sorted(scopes)


@router.get("/scenario")
def scenario(
    ctx: AuthContext = Depends(require_permission("policy:read")), db: Session = Depends(get_db)
):
    agents = db.scalars(
        select(Agent).where(Agent.org_id == ctx.org.id).order_by(Agent.name.asc())
    ).all()
    tools = db.scalars(
        select(Tool).where(Tool.org_id == ctx.org.id, Tool.status == "ACTIVE").order_by(Tool.name.asc())
    ).all()
    policies = db.scalars(select(Policy).where(Policy.org_id == ctx.org.id)).all()
    return {
        "agents": [
            {**agent_dict(a), "allowed_tools": a.allowed_tools or []} for a in agents
        ],
        "tools": [tool_dict(t) for t in tools],
        "policies": [{"id": p.id, "name": p.name, "status": p.status} for p in policies],
        "currency": "USD",
        "note": "All tools here are synthetic simulators. No real transactions or messages occur.",
    }


@router.post("/evaluate")
def evaluate(
    payload: EvaluateRequest,
    ctx: AuthContext = Depends(require_permission("policy:read")),
    db: Session = Depends(get_db),
):
    agent = _agent(db, ctx, payload.agent_id)
    outcome = evaluate_request(
        db,
        agent=agent,
        tool_name=payload.tool,
        action=payload.action,
        resource=payload.resource,
        arguments=payload.arguments,
        reserve=False,
        record=True,
        create_approval=True,
        enforce_rate_limit=False,
    )
    db.commit()
    return {
        "request_id": outcome.request_id,
        "decision": outcome.decision,
        "reason_code": outcome.reason_code,
        "reason": outcome.reason,
        "approval_id": outcome.approval_id,
        "firewall_actions": outcome.firewall_findings,
        "policy_version": ", ".join(outcome.policy_evaluation.policy_version_labels)
        if outcome.policy_evaluation
        else None,
        "matched_rule_id": outcome.policy_evaluation.matched_rule_id if outcome.policy_evaluation else None,
    }


@router.post("/execute")
async def execute(
    payload: ExecuteRequest,
    ctx: AuthContext = Depends(require_permission("policy:read")),
    db: Session = Depends(get_db),
):
    agent = _agent(db, ctx, payload.agent_id)
    if agent.status != "ACTIVE":
        raise ValidationError("Only active agents can execute in the playground.")
    scopes = _scopes(db, agent)
    jti = new_jti()
    token, jti, expires_at = issue_agent_token(
        agent_id=agent.id,
        org_id=agent.org_id,
        project_id=agent.project_id,
        agent_name=agent.name,
        environment=agent.environment,
        scopes=scopes,
        ttl_seconds=120,
        jti=jti,
    )
    credential = AgentCredential(
        org_id=agent.org_id,
        agent_id=agent.id,
        jti=jti,
        token_fingerprint=sha256_hex(token),
        scopes=scopes,
        expires_at=datetime.fromtimestamp(expires_at, tz=UTC),
    )
    db.add(credential)
    db.commit()

    body = {
        "tool": payload.tool,
        "action": payload.action,
        "resource": payload.resource,
        "arguments": payload.arguments,
        "approval_token": payload.approval_token,
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(
                f"{SETTINGS.gateway_url}/api/v1/gateway/execute",
                json=body,
                headers={"authorization": f"Bearer {token}"},
            )
    except httpx.HTTPError as exc:
        raise GatewayUnavailable(f"The enforcement gateway is unreachable: {exc}") from exc
    finally:
        # The playground credential is short-lived; revoke it immediately after use.
        db.refresh(credential)
        credential.revoked_at = datetime.now(UTC)
        db.commit()

    if response.status_code >= 400:
        return {"gateway_status": response.status_code, "error": response.text[:1000]}
    data = response.json()
    data["gateway_status"] = response.status_code
    return data
