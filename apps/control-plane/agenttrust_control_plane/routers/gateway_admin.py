"""Organization-level gateway controls (kill switch, status)."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from agenttrust.core.db import get_db
from agenttrust.core.models import Agent, AuthorizationDecision, Tool

from agenttrust_control_plane.deps import AuthContext, require_permission

router = APIRouter(prefix="/api/v1/gateway", tags=["gateway"])


class KillSwitchRequest(BaseModel):
    enabled: bool


@router.post("/kill-switch")
def set_kill_switch(
    payload: KillSwitchRequest,
    ctx: AuthContext = Depends(require_permission("agent:manage")),
    db: Session = Depends(get_db),
):
    settings = dict(ctx.org.settings or {})
    gateway = dict(settings.get("gateway") or {})
    gateway["kill_switch"] = payload.enabled
    settings["gateway"] = gateway
    ctx.org.settings = settings
    db.commit()
    return {"kill_switch": payload.enabled}


@router.get("/status")
def gateway_status(
    ctx: AuthContext = Depends(require_permission("agent:read")), db: Session = Depends(get_db)
):
    settings = ctx.org.settings or {}
    kill_switch = bool((settings.get("gateway") or {}).get("kill_switch"))
    active_agents = db.scalar(
        select(func.count()).select_from(Agent).where(Agent.org_id == ctx.org.id, Agent.status == "ACTIVE")
    ) or 0
    active_tools = db.scalar(
        select(func.count()).select_from(Tool).where(Tool.org_id == ctx.org.id, Tool.status == "ACTIVE")
    ) or 0
    decisions = db.scalar(
        select(func.count()).select_from(AuthorizationDecision).where(
            AuthorizationDecision.org_id == ctx.org.id
        )
    ) or 0
    return {
        "kill_switch": kill_switch,
        "active_agents": int(active_agents),
        "protected_tools": int(active_tools),
        "decisions_recorded": int(decisions),
        "enforcement": "default-deny",
    }
