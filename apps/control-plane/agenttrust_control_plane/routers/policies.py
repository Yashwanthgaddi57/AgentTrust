"""Policy management, versioning, validation and simulation."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.constants import PolicyStatus
from agenttrust.core.db import get_db
from agenttrust.core.enforcement import evaluate_request
from agenttrust.core.exceptions import Conflict, NotFound, ValidationError
from agenttrust.core.models import Agent, Policy, PolicyAssignment, PolicyVersion
from agenttrust.core.policy_engine import validate_rules

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import policy_dict, policy_version_dict

router = APIRouter(prefix="/api/v1/policies", tags=["policies"])


class CreatePolicyRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""
    rules: list[dict] = Field(default_factory=list)


class UpdatePolicyRequest(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    description: str | None = None


class NewVersionRequest(BaseModel):
    rules: list[dict]
    version: str | None = Field(default=None, max_length=16)
    changelog: str = ""


class ValidateRequest(BaseModel):
    rules: list[dict]


class SimulateRequest(BaseModel):
    agent_id: str
    tool: str
    action: str = "invoke"
    resource: str | None = None
    arguments: dict = Field(default_factory=dict)


class AssignPolicyRequest(BaseModel):
    agent_id: str


def _get_policy(db: Session, ctx: AuthContext, policy_id: str) -> Policy:
    policy = db.get(Policy, policy_id)
    if policy is None or policy.org_id != ctx.org.id:
        raise NotFound("Policy not found.")
    return policy


def _latest_version(db: Session, policy_id: str) -> PolicyVersion | None:
    return db.scalars(
        select(PolicyVersion)
        .where(PolicyVersion.policy_id == policy_id)
        .order_by(PolicyVersion.created_at.desc())
        .limit(1)
    ).first()


def _bump(version: str) -> str:
    parts = version.split(".")
    try:
        parts[-1] = str(int(parts[-1]) + 1)
    except ValueError:
        return "1.0.1"
    return ".".join(parts)


@router.get("")
def list_policies(
    ctx: AuthContext = Depends(require_permission("policy:read")), db: Session = Depends(get_db)
):
    rows = db.scalars(
        select(Policy).where(Policy.org_id == ctx.org.id).order_by(Policy.created_at.desc())
    ).all()
    return {"policies": [policy_dict(p, _latest_version(db, p.id)) for p in rows]}


@router.post("", status_code=201)
def create_policy(
    payload: CreatePolicyRequest,
    ctx: AuthContext = Depends(require_permission("policy:manage")),
    db: Session = Depends(get_db),
):
    if db.scalar(select(Policy).where(Policy.org_id == ctx.org.id, Policy.name == payload.name.strip())):
        raise Conflict("A policy with this name already exists.")
    errors = validate_rules(payload.rules or [{"id": "placeholder", "effect": "DENY"}])
    if payload.rules and errors:
        raise ValidationError("; ".join(errors))
    policy = Policy(
        org_id=ctx.org.id,
        name=payload.name.strip(),
        description=payload.description,
        status=PolicyStatus.DRAFT,
        created_by=ctx.user.id,
    )
    db.add(policy)
    db.flush()
    version = PolicyVersion(
        org_id=ctx.org.id,
        policy_id=policy.id,
        version="0.1.0",
        rules=payload.rules,
        is_published=False,
        changelog="Initial draft",
        created_by=ctx.user.id,
    )
    db.add(version)
    db.commit()
    return policy_dict(policy, version)


@router.get("/{policy_id}")
def get_policy(
    policy_id: str,
    ctx: AuthContext = Depends(require_permission("policy:read")),
    db: Session = Depends(get_db),
):
    policy = _get_policy(db, ctx, policy_id)
    versions = db.scalars(
        select(PolicyVersion)
        .where(PolicyVersion.policy_id == policy.id)
        .order_by(PolicyVersion.created_at.desc())
    ).all()
    data = policy_dict(policy)
    data["versions"] = [policy_version_dict(v) for v in versions]
    return data


@router.patch("/{policy_id}")
def update_policy(
    policy_id: str,
    payload: UpdatePolicyRequest,
    ctx: AuthContext = Depends(require_permission("policy:manage")),
    db: Session = Depends(get_db),
):
    policy = _get_policy(db, ctx, policy_id)
    if payload.name is not None:
        policy.name = payload.name.strip()
    if payload.description is not None:
        policy.description = payload.description
    db.commit()
    return policy_dict(policy)


@router.post("/{policy_id}/versions", status_code=201)
def create_version(
    policy_id: str,
    payload: NewVersionRequest,
    ctx: AuthContext = Depends(require_permission("policy:manage")),
    db: Session = Depends(get_db),
):
    policy = _get_policy(db, ctx, policy_id)
    errors = validate_rules(payload.rules)
    if errors:
        raise ValidationError("; ".join(errors))
    latest = _latest_version(db, policy.id)
    version_label = payload.version or _bump(latest.version if latest else "0.0.0")
    if db.scalar(
        select(PolicyVersion).where(
            PolicyVersion.policy_id == policy.id, PolicyVersion.version == version_label
        )
    ):
        raise Conflict("This policy version already exists.")
    version = PolicyVersion(
        org_id=ctx.org.id,
        policy_id=policy.id,
        version=version_label,
        rules=payload.rules,
        is_published=False,
        changelog=payload.changelog,
        created_by=ctx.user.id,
    )
    db.add(version)
    db.commit()
    return policy_version_dict(version)


@router.get("/{policy_id}/versions")
def list_versions(
    policy_id: str,
    ctx: AuthContext = Depends(require_permission("policy:read")),
    db: Session = Depends(get_db),
):
    policy = _get_policy(db, ctx, policy_id)
    versions = db.scalars(
        select(PolicyVersion)
        .where(PolicyVersion.policy_id == policy.id)
        .order_by(PolicyVersion.created_at.desc())
    ).all()
    return {"versions": [policy_version_dict(v, include_rules=False) for v in versions]}


# Registered before ``/versions/{version_id}`` so "compare" is not treated as a version id.
@router.get("/versions/compare")
def compare_versions(
    a: str,
    b: str,
    ctx: AuthContext = Depends(require_permission("policy:read")),
    db: Session = Depends(get_db),
):
    va = db.get(PolicyVersion, a)
    vb = db.get(PolicyVersion, b)
    if va is None or vb is None or va.org_id != ctx.org.id or vb.org_id != ctx.org.id:
        raise NotFound("Policy version not found.")
    ids_a = {r.get("id") for r in (va.rules or [])}
    ids_b = {r.get("id") for r in (vb.rules or [])}
    return {
        "a": policy_version_dict(va),
        "b": policy_version_dict(vb),
        "added_rules": sorted(ids_b - ids_a),
        "removed_rules": sorted(ids_a - ids_b),
        "common_rules": sorted(ids_a & ids_b),
    }


@router.get("/versions/{version_id}")
def get_version(
    version_id: str,
    ctx: AuthContext = Depends(require_permission("policy:read")),
    db: Session = Depends(get_db),
):
    version = db.get(PolicyVersion, version_id)
    if version is None or version.org_id != ctx.org.id:
        raise NotFound("Policy version not found.")
    return policy_version_dict(version)


@router.post("/versions/{version_id}/validate")
def validate_version(
    version_id: str,
    ctx: AuthContext = Depends(require_permission("policy:read")),
    db: Session = Depends(get_db),
):
    version = db.get(PolicyVersion, version_id)
    if version is None or version.org_id != ctx.org.id:
        raise NotFound("Policy version not found.")
    errors = validate_rules(version.rules)
    return {"valid": not errors, "errors": errors}


@router.post("/validate")
def validate_rules_endpoint(
    payload: ValidateRequest,
    ctx: AuthContext = Depends(require_permission("policy:manage")),
):
    errors = validate_rules(payload.rules)
    return {"valid": not errors, "errors": errors}


@router.post("/versions/{version_id}/publish")
def publish_version(
    version_id: str,
    ctx: AuthContext = Depends(require_permission("policy:manage")),
    db: Session = Depends(get_db),
):
    version = db.get(PolicyVersion, version_id)
    if version is None or version.org_id != ctx.org.id:
        raise NotFound("Policy version not found.")
    errors = validate_rules(version.rules)
    if errors:
        raise ValidationError("; ".join(errors))
    version.is_published = True
    policy = db.get(Policy, version.policy_id)
    if policy is not None:
        policy.status = PolicyStatus.PUBLISHED
    db.commit()
    return policy_version_dict(version)


@router.post("/versions/{version_id}/rollback", status_code=201)
def rollback_version(
    version_id: str,
    ctx: AuthContext = Depends(require_permission("policy:manage")),
    db: Session = Depends(get_db),
):
    source = db.get(PolicyVersion, version_id)
    if source is None or source.org_id != ctx.org.id:
        raise NotFound("Policy version not found.")
    latest = _latest_version(db, source.policy_id)
    version = PolicyVersion(
        org_id=ctx.org.id,
        policy_id=source.policy_id,
        version=_bump(latest.version if latest else "0.0.0"),
        rules=source.rules,
        is_published=True,
        changelog=f"Rollback to {source.version}",
        created_by=ctx.user.id,
    )
    db.add(version)
    db.commit()
    return policy_version_dict(version)


@router.post("/{policy_id}/clone", status_code=201)
def clone_policy(
    policy_id: str,
    ctx: AuthContext = Depends(require_permission("policy:manage")),
    db: Session = Depends(get_db),
):
    policy = _get_policy(db, ctx, policy_id)
    latest = _latest_version(db, policy.id)
    name = f"{policy.name} (copy)"
    suffix = 1
    while db.scalar(select(Policy).where(Policy.org_id == ctx.org.id, Policy.name == name)):
        suffix += 1
        name = f"{policy.name} (copy {suffix})"
    clone = Policy(
        org_id=ctx.org.id,
        name=name,
        description=policy.description,
        status=PolicyStatus.DRAFT,
        created_by=ctx.user.id,
    )
    db.add(clone)
    db.flush()
    version = PolicyVersion(
        org_id=ctx.org.id,
        policy_id=clone.id,
        version="0.1.0",
        rules=latest.rules if latest else [],
        is_published=False,
        changelog=f"Cloned from {policy.name}",
        created_by=ctx.user.id,
    )
    db.add(version)
    db.commit()
    return policy_dict(clone, version)


@router.post("/{policy_id}/assign")
def assign_policy(
    policy_id: str,
    payload: AssignPolicyRequest,
    ctx: AuthContext = Depends(require_permission("policy:manage")),
    db: Session = Depends(get_db),
):
    policy = _get_policy(db, ctx, policy_id)
    agent = db.get(Agent, payload.agent_id)
    if agent is None or agent.org_id != ctx.org.id:
        raise NotFound("Agent not found.")
    latest = _latest_version(db, policy.id)
    published = db.scalars(
        select(PolicyVersion)
        .where(PolicyVersion.policy_id == policy.id, PolicyVersion.is_published.is_(True))
        .order_by(PolicyVersion.created_at.desc())
        .limit(1)
    ).first()
    if published is None:
        raise ValidationError("Publish this policy before assigning it to an agent.")
    existing = db.scalar(
        select(PolicyAssignment).where(
            PolicyAssignment.agent_id == agent.id, PolicyAssignment.policy_id == policy.id
        )
    )
    if existing is None:
        db.add(
            PolicyAssignment(
                org_id=ctx.org.id,
                agent_id=agent.id,
                policy_id=policy.id,
                policy_version_id=published.id,
                assigned_by=ctx.user.id,
            )
        )
    else:
        existing.policy_version_id = published.id
    if policy.id not in (agent.assigned_policies or []):
        agent.assigned_policies = list(agent.assigned_policies or []) + [policy.id]
    db.commit()
    return {"ok": True, "policy_version_id": published.id, "agent_id": agent.id}


@router.delete("/{policy_id}/assign/{agent_id}")
def unassign_policy(
    policy_id: str,
    agent_id: str,
    ctx: AuthContext = Depends(require_permission("policy:manage")),
    db: Session = Depends(get_db),
):
    policy = _get_policy(db, ctx, policy_id)
    assignment = db.scalar(
        select(PolicyAssignment).where(
            PolicyAssignment.agent_id == agent_id, PolicyAssignment.policy_id == policy.id
        )
    )
    if assignment is not None:
        db.delete(assignment)
    agent = db.get(Agent, agent_id)
    if agent is not None and agent.org_id == ctx.org.id:
        agent.assigned_policies = [p for p in (agent.assigned_policies or []) if p != policy.id]
    db.commit()
    return {"ok": True}


@router.post("/simulate")
def simulate(
    payload: SimulateRequest,
    ctx: AuthContext = Depends(require_permission("policy:read")),
    db: Session = Depends(get_db),
):
    agent = db.get(Agent, payload.agent_id)
    if agent is None or agent.org_id != ctx.org.id:
        raise NotFound("Agent not found.")
    outcome = evaluate_request(
        db,
        agent=agent,
        tool_name=payload.tool,
        action=payload.action,
        resource=payload.resource,
        arguments=payload.arguments,
        reserve=False,
        record=False,
        create_approval=False,
        enforce_rate_limit=False,
    )
    db.rollback()  # simulation never persists side effects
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
    }
