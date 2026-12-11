"""Public, read-only demonstration endpoints.

These endpoints only exist when ``DEMO_MODE=true``. They evaluate synthetic
requests against the real deterministic policy engine for the seeded demo
organization. They never execute tools, never create approvals and never touch
real customer data.
"""

from __future__ import annotations

import time
from collections import defaultdict

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.config import get_settings
from agenttrust.core.db import get_db
from agenttrust.core.enforcement import evaluate_request
from agenttrust.core.exceptions import NotFound, RateLimited
from agenttrust.core.models import Agent, Organization, Tool
from agenttrust.core.redis_client import try_get_redis

router = APIRouter(prefix="/api/v1/demo", tags=["demo"])
SETTINGS = get_settings()

_LOCAL: dict[str, list[float]] = defaultdict(list)
LIMIT_PER_MINUTE = 60


def _rate_limit(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    redis = try_get_redis()
    if redis is not None:
        try:
            key = f"rate:demo:{ip}"
            count = redis.incr(key)
            if count == 1:
                redis.expire(key, 60)
            if count > LIMIT_PER_MINUTE:
                raise RateLimited("Demo rate limit exceeded. Try again in a minute.")
            return
        except RateLimited:
            raise
        except Exception:
            pass
    now = time.time()
    bucket = _LOCAL[ip]
    while bucket and bucket[0] < now - 60:
        bucket.pop(0)
    if len(bucket) >= LIMIT_PER_MINUTE:
        raise RateLimited("Demo rate limit exceeded. Try again in a minute.")
    bucket.append(now)


def _demo_org(db: Session) -> Organization:
    if not SETTINGS.demo_mode:
        raise NotFound("Demo mode is disabled.")
    org = db.scalar(select(Organization).where(Organization.slug == "agenttrust-demo", Organization.is_demo.is_(True)))
    if org is None:
        raise NotFound("Demo data is not seeded.")
    return org


class DemoEvaluateRequest(BaseModel):
    agent: str = Field(min_length=1, max_length=200)
    tool: str = Field(min_length=1, max_length=120)
    arguments: dict = Field(default_factory=dict)


@router.get("/scenario")
def demo_scenario(request: Request, db: Session = Depends(get_db)):
    _rate_limit(request)
    org = _demo_org(db)
    agents = db.scalars(select(Agent).where(Agent.org_id == org.id).order_by(Agent.name.asc())).all()
    tools = db.scalars(
        select(Tool).where(Tool.org_id == org.id, Tool.status == "ACTIVE").order_by(Tool.name.asc())
    ).all()
    return {
        "organization": {"name": org.name},
        "agents": [
            {
                "name": a.name,
                "environment": a.environment,
                "risk": a.risk_classification,
                "allowed_tools": a.allowed_tools or [],
            }
            for a in agents
        ],
        "tools": [
            {
                "name": t.name,
                "description": t.description,
                "risk": t.risk_classification,
                "action": t.action,
                "data_classification": t.data_classification,
                "input_schema": t.input_schema or {},
            }
            for t in tools
        ],
        "note": "Synthetic demo. Evaluations use the real policy engine; nothing is executed.",
    }


@router.post("/evaluate")
def demo_evaluate(payload: DemoEvaluateRequest, request: Request, db: Session = Depends(get_db)):
    _rate_limit(request)
    org = _demo_org(db)
    agent = db.scalar(select(Agent).where(Agent.org_id == org.id, Agent.name == payload.agent))
    if agent is None:
        raise NotFound("Demo agent not found.")
    outcome = evaluate_request(
        db,
        agent=agent,
        tool_name=payload.tool,
        action="invoke",
        resource=None,
        arguments=payload.arguments,
        reserve=False,
        record=False,
        create_approval=False,
        enforce_rate_limit=False,
    )
    db.rollback()
    return {
        "decision": outcome.decision,
        "reason_code": outcome.reason_code,
        "reason": outcome.reason,
        "policy_version": ", ".join(outcome.policy_evaluation.policy_version_labels)
        if outcome.policy_evaluation
        else None,
        "matched_rule_id": outcome.policy_evaluation.matched_rule_id if outcome.policy_evaluation else None,
        "firewall_actions": outcome.firewall_findings,
        "simulated": True,
        "executed": False,
    }
