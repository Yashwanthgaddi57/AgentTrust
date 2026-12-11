"""Agent identity, credentials and the agent passport."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from agenttrust.core.config import get_settings
from agenttrust.core.constants import AgentStatus, RiskLevel
from agenttrust.core.crypto import canonical_json, get_key_manager, new_jti, sha256_hex
from agenttrust.core.db import get_db
from agenttrust.core.exceptions import Conflict, NotFound, ValidationError
from agenttrust.core.models import (
    Agent,
    AgentCredential,
    AgentIdentityCertificate,
    AgentToolAssignment,
    Policy,
    Project,
    Tool,
)
from agenttrust.core.policy_resolver import load_effective_policy
from agenttrust.core.redis_client import try_get_redis
from agenttrust.core.tokens import issue_agent_token

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import agent_dict, credential_dict, iso

router = APIRouter(prefix="/api/v1/agents", tags=["agents"])
SETTINGS = get_settings()

VALID_ENVIRONMENTS = {"development", "staging", "production"}
VALID_RISK = {r.value for r in RiskLevel}


class CreateAgentRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    project_id: str
    environment: str = "development"
    agent_type: str = Field(default="custom", max_length=64)
    framework: str = Field(default="generic", max_length=64)
    version: str = Field(default="1.0.0", max_length=32)
    risk_classification: str = "MEDIUM"
    allowed_tools: list[str] = Field(default_factory=list)
    assigned_policies: list[str] = Field(default_factory=list)


class UpdateAgentRequest(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    environment: str | None = None
    agent_type: str | None = Field(default=None, max_length=64)
    framework: str | None = Field(default=None, max_length=64)
    version: str | None = Field(default=None, max_length=32)
    risk_classification: str | None = None


class AssignToolRequest(BaseModel):
    tool_id: str


class IssueCredentialRequest(BaseModel):
    ttl_seconds: int | None = Field(default=None, ge=60, le=86400)


def _get_agent(db: Session, ctx: AuthContext, agent_id: str) -> Agent:
    agent = db.get(Agent, agent_id)
    if agent is None or agent.org_id != ctx.org.id:
        raise NotFound("Agent not found.")
    return agent


def _validate_project(db: Session, ctx: AuthContext, project_id: str) -> Project:
    project = db.get(Project, project_id)
    if project is None or project.org_id != ctx.org.id:
        raise NotFound("Project not found.")
    return project


def _credential_scopes(db: Session, agent: Agent) -> list[str]:
    tool_ids = set(agent.allowed_tools or [])
    assignments = db.scalars(
        select(AgentToolAssignment).where(AgentToolAssignment.agent_id == agent.id)
    ).all()
    tool_ids.update(a.tool_id for a in assignments)
    scopes: set[str] = {"gateway:execute"}
    if tool_ids:
        tools = db.scalars(select(Tool).where(Tool.id.in_(tool_ids), Tool.org_id == agent.org_id)).all()
        for tool in tools:
            scopes.update(tool.required_scopes or [])
    return sorted(scopes)


@router.get("")
def list_agents(
    ctx: AuthContext = Depends(require_permission("agent:read")),
    db: Session = Depends(get_db),
    q: str | None = None,
    status: str | None = None,
    project_id: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    stmt = select(Agent).where(Agent.org_id == ctx.org.id)
    if q:
        stmt = stmt.where(Agent.name.ilike(f"%{q}%"))
    if status:
        stmt = stmt.where(Agent.status == status.upper())
    if project_id:
        stmt = stmt.where(Agent.project_id == project_id)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(Agent.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return {
        "agents": [agent_dict(a) for a in rows],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@router.post("", status_code=201)
def create_agent(
    payload: CreateAgentRequest,
    ctx: AuthContext = Depends(require_permission("agent:manage")),
    db: Session = Depends(get_db),
):
    _validate_project(db, ctx, payload.project_id)
    if db.scalar(select(Agent).where(Agent.org_id == ctx.org.id, Agent.name == payload.name.strip())):
        raise Conflict("An agent with this name already exists in the organization.")
    if payload.environment not in VALID_ENVIRONMENTS:
        raise ValidationError(f"environment must be one of {sorted(VALID_ENVIRONMENTS)}")
    if payload.risk_classification.upper() not in VALID_RISK:
        raise ValidationError(f"risk_classification must be one of {sorted(VALID_RISK)}")

    tool_names: list[str] = []
    tool_ids: list[str] = []
    for reference in payload.allowed_tools:
        tool = db.scalar(
            select(Tool).where(Tool.org_id == ctx.org.id, Tool.name == reference)
        ) or db.get(Tool, reference)
        if tool is None or tool.org_id != ctx.org.id:
            raise ValidationError(f"Tool '{reference}' was not found in this organization.")
        tool_names.append(tool.name)
        tool_ids.append(tool.id)

    policy_ids: list[str] = []
    for reference in payload.assigned_policies:
        policy = db.scalar(
            select(Policy).where(Policy.org_id == ctx.org.id, Policy.name == reference)
        ) or db.get(Policy, reference)
        if policy is None or policy.org_id != ctx.org.id:
            raise ValidationError(f"Policy '{reference}' was not found in this organization.")
        policy_ids.append(policy.id)

    agent = Agent(
        org_id=ctx.org.id,
        project_id=payload.project_id,
        environment=payload.environment,
        name=payload.name.strip(),
        description=payload.description,
        owner_id=ctx.user.id,
        agent_type=payload.agent_type,
        framework=payload.framework,
        version=payload.version,
        risk_classification=payload.risk_classification.upper(),
        status=AgentStatus.ACTIVE,
        allowed_tools=tool_names,
        assigned_policies=policy_ids,
    )
    db.add(agent)
    db.flush()
    for tool_id in tool_ids:
        db.add(
            AgentToolAssignment(
                org_id=ctx.org.id, agent_id=agent.id, tool_id=tool_id, granted_by=ctx.user.id
            )
        )
    db.commit()
    return agent_dict(agent)


@router.get("/{agent_id}")
def get_agent(
    agent_id: str,
    ctx: AuthContext = Depends(require_permission("agent:read")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    bundle = load_effective_policy(db, agent)
    data = agent_dict(agent)
    data["effective_policy"] = {
        "versions": bundle.version_labels,
        "rule_count": len(bundle.rules),
        "deny_by_default": True,
    }
    return data


@router.patch("/{agent_id}")
def update_agent(
    agent_id: str,
    payload: UpdateAgentRequest,
    ctx: AuthContext = Depends(require_permission("agent:manage")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    if payload.name is not None:
        existing = db.scalar(
            select(Agent).where(
                Agent.org_id == ctx.org.id, Agent.name == payload.name.strip(), Agent.id != agent.id
            )
        )
        if existing:
            raise Conflict("An agent with this name already exists.")
        agent.name = payload.name.strip()
    if payload.description is not None:
        agent.description = payload.description
    if payload.environment is not None:
        if payload.environment not in VALID_ENVIRONMENTS:
            raise ValidationError(f"environment must be one of {sorted(VALID_ENVIRONMENTS)}")
        agent.environment = payload.environment
    if payload.agent_type is not None:
        agent.agent_type = payload.agent_type
    if payload.framework is not None:
        agent.framework = payload.framework
    if payload.version is not None:
        agent.version = payload.version
    if payload.risk_classification is not None:
        if payload.risk_classification.upper() not in VALID_RISK:
            raise ValidationError(f"risk_classification must be one of {sorted(VALID_RISK)}")
        agent.risk_classification = payload.risk_classification.upper()
    db.commit()
    return agent_dict(agent)


@router.post("/{agent_id}/suspend")
def suspend_agent(
    agent_id: str,
    ctx: AuthContext = Depends(require_permission("agent:manage")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    agent.status = AgentStatus.SUSPENDED
    db.commit()
    return agent_dict(agent)


@router.post("/{agent_id}/activate")
def activate_agent(
    agent_id: str,
    ctx: AuthContext = Depends(require_permission("agent:manage")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    if agent.status == AgentStatus.REVOKED:
        raise ValidationError("A revoked agent cannot be re-activated. Register a new agent.")
    agent.status = AgentStatus.ACTIVE
    db.commit()
    return agent_dict(agent)


@router.post("/{agent_id}/revoke")
def revoke_agent(
    agent_id: str,
    ctx: AuthContext = Depends(require_permission("credential:revoke")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    agent.status = AgentStatus.REVOKED
    credentials = db.scalars(
        select(AgentCredential).where(
            AgentCredential.agent_id == agent.id, AgentCredential.revoked_at.is_(None)
        )
    ).all()
    now = datetime.now(UTC)
    redis = try_get_redis()
    for credential in credentials:
        credential.revoked_at = now
        credential.revoked_by = ctx.user.id
        if redis is not None:
            ttl = max(1, int((credential.expires_at.replace(tzinfo=credential.expires_at.tzinfo or UTC) - now).total_seconds()))
            try:
                redis.setex(f"revoked:agent_cred:{credential.jti}", ttl, "1")
            except Exception:
                pass
    db.commit()
    return {"ok": True, "revoked_credentials": len(credentials)}


# ---------------------------------------------------------------------------
# Credentials
# ---------------------------------------------------------------------------


@router.post("/{agent_id}/credentials", status_code=201)
def issue_credential(
    agent_id: str,
    payload: IssueCredentialRequest,
    ctx: AuthContext = Depends(require_permission("credential:issue")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    if agent.status != AgentStatus.ACTIVE:
        raise ValidationError("Only active agents can receive credentials.")
    scopes = _credential_scopes(db, agent)
    ttl = payload.ttl_seconds or SETTINGS.agent_token_ttl_seconds
    jti = new_jti()
    token, jti, expires_at = issue_agent_token(
        agent_id=agent.id,
        org_id=agent.org_id,
        project_id=agent.project_id,
        agent_name=agent.name,
        environment=agent.environment,
        scopes=scopes,
        ttl_seconds=ttl,
        jti=jti,
    )
    credential = AgentCredential(
        org_id=agent.org_id,
        agent_id=agent.id,
        jti=jti,
        token_fingerprint=sha256_hex(token),
        scopes=scopes,
        expires_at=datetime.fromtimestamp(expires_at, tz=UTC),
        issued_by=ctx.user.id,
    )
    db.add(credential)
    db.commit()
    return {
        "credential": credential_dict(credential),
        # The raw token is only ever returned once. Store it securely now.
        "token": token,
        "expires_at": iso(credential.expires_at),
        "note": "This token is shown once. AgentTrust stores only a fingerprint.",
    }


@router.post("/{agent_id}/credentials/rotate", status_code=201)
def rotate_credential(
    agent_id: str,
    payload: IssueCredentialRequest,
    ctx: AuthContext = Depends(require_permission("credential:issue")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    now = datetime.now(UTC)
    redis = try_get_redis()
    existing = db.scalars(
        select(AgentCredential).where(
            AgentCredential.agent_id == agent.id, AgentCredential.revoked_at.is_(None)
        )
    ).all()
    for credential in existing:
        credential.revoked_at = now
        credential.revoked_by = ctx.user.id
        if redis is not None:
            try:
                redis.setex(f"revoked:agent_cred:{credential.jti}", 3600, "1")
            except Exception:
                pass
    db.flush()
    return issue_credential(agent_id, payload, ctx, db)


@router.get("/{agent_id}/credentials")
def list_credentials(
    agent_id: str,
    ctx: AuthContext = Depends(require_permission("agent:read")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    rows = db.scalars(
        select(AgentCredential)
        .where(AgentCredential.agent_id == agent.id)
        .order_by(AgentCredential.issued_at.desc())
    ).all()
    return {"credentials": [credential_dict(c) for c in rows]}


@router.post("/{agent_id}/credentials/{credential_id}/revoke")
def revoke_credential(
    agent_id: str,
    credential_id: str,
    ctx: AuthContext = Depends(require_permission("credential:revoke")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    credential = db.get(AgentCredential, credential_id)
    if credential is None or credential.agent_id != agent.id:
        raise NotFound("Credential not found.")
    if credential.revoked_at is None:
        credential.revoked_at = datetime.now(UTC)
        credential.revoked_by = ctx.user.id
        redis = try_get_redis()
        if redis is not None:
            try:
                redis.setex(f"revoked:agent_cred:{credential.jti}", 3600, "1")
            except Exception:
                pass
        db.commit()
    return credential_dict(credential)


# ---------------------------------------------------------------------------
# Tool assignments
# ---------------------------------------------------------------------------


@router.post("/{agent_id}/tools")
def assign_tool(
    agent_id: str,
    payload: AssignToolRequest,
    ctx: AuthContext = Depends(require_permission("agent:manage")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    tool = db.get(Tool, payload.tool_id)
    if tool is None or tool.org_id != ctx.org.id:
        raise NotFound("Tool not found.")
    existing = db.scalar(
        select(AgentToolAssignment).where(
            AgentToolAssignment.agent_id == agent.id, AgentToolAssignment.tool_id == tool.id
        )
    )
    if existing is None:
        db.add(
            AgentToolAssignment(
                org_id=ctx.org.id, agent_id=agent.id, tool_id=tool.id, granted_by=ctx.user.id
            )
        )
    names = set(agent.allowed_tools or [])
    names.add(tool.name)
    agent.allowed_tools = sorted(names)
    db.commit()
    return {"ok": True, "allowed_tools": agent.allowed_tools}


@router.delete("/{agent_id}/tools/{tool_id}")
def unassign_tool(
    agent_id: str,
    tool_id: str,
    ctx: AuthContext = Depends(require_permission("agent:manage")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    assignment = db.scalar(
        select(AgentToolAssignment).where(
            AgentToolAssignment.agent_id == agent.id, AgentToolAssignment.tool_id == tool_id
        )
    )
    if assignment is not None:
        db.delete(assignment)
    tool = db.get(Tool, tool_id)
    if tool is not None:
        agent.allowed_tools = [n for n in (agent.allowed_tools or []) if n != tool.name]
    db.commit()
    return {"ok": True, "allowed_tools": agent.allowed_tools}


# ---------------------------------------------------------------------------
# Agent passport (signed identity document)
# ---------------------------------------------------------------------------


@router.post("/{agent_id}/certificate", status_code=201)
def issue_certificate(
    agent_id: str,
    ctx: AuthContext = Depends(require_permission("agent:read")),
    db: Session = Depends(get_db),
):
    agent = _get_agent(db, ctx, agent_id)
    owner = None
    from agenttrust.core.models import User

    if agent.owner_id:
        owner = db.get(User, agent.owner_id)
    scopes = _credential_scopes(db, agent)
    now = datetime.now(UTC)
    expires = now + timedelta(days=90)
    document = {
        "type": "AgentTrustPassport",
        "version": "1",
        "agent": {"id": agent.id, "name": agent.name, "type": agent.agent_type, "framework": agent.framework},
        "organization": {"id": ctx.org.id, "name": ctx.org.name},
        "owner": {"id": owner.id if owner else None, "email_verified": bool(owner and owner.email_verified)},
        "environment": agent.environment,
        "capabilities": agent.allowed_tools or [],
        "scopes": scopes,
        "validity": {"not_before": now.isoformat(), "not_after": expires.isoformat()},
        "issuer": SETTINGS.auth_issuer,
    }
    signature = get_key_manager().sign_bytes(canonical_json(document).encode())
    certificate = AgentIdentityCertificate(
        org_id=ctx.org.id,
        agent_id=agent.id,
        document=document,
        signature=signature,
        issuer=SETTINGS.auth_issuer,
        expires_at=expires,
    )
    db.add(certificate)
    db.commit()
    return {
        "id": certificate.id,
        "document": document,
        "signature": signature,
        "algorithm": "RS256",
        "note": "Internal AgentTrust identity verification only — not a legal or government identity.",
    }


@router.get("/certificates/{certificate_id}/verify")
def verify_certificate(
    certificate_id: str,
    ctx: AuthContext = Depends(require_permission("agent:read")),
    db: Session = Depends(get_db),
):
    certificate = db.get(AgentIdentityCertificate, certificate_id)
    if certificate is None or certificate.org_id != ctx.org.id:
        raise NotFound("Certificate not found.")
    valid_signature = get_key_manager().verify_bytes(
        canonical_json(certificate.document).encode(), certificate.signature
    )
    return {
        "valid_signature": valid_signature,
        "revoked": certificate.revoked_at is not None,
        "expires_at": iso(certificate.expires_at),
        "issuer": certificate.issuer,
    }
