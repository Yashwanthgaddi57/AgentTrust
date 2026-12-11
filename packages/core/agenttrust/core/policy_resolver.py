"""Resolve the effective published policy for an agent."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.models import Agent, Policy, PolicyAssignment, PolicyVersion
from agenttrust.core.policy_engine import PolicyBundle, bundle_from_versions


def _latest_published_version(session: Session, *, org_id: str, policy_id: str) -> PolicyVersion | None:
    return session.scalars(
        select(PolicyVersion)
        .where(
            PolicyVersion.org_id == org_id,
            PolicyVersion.policy_id == policy_id,
            PolicyVersion.is_published.is_(True),
        )
        .order_by(PolicyVersion.created_at.desc())
        .limit(1)
    ).first()


def load_effective_policy(session: Session, agent: Agent) -> PolicyBundle:
    """Return the combined published policy for ``agent``.

    Resolution rules:
    1. Explicit ``policy_assignments`` rows for the agent take precedence.
    2. Otherwise the policy ids stored on the agent (``assigned_policies``).
    3. If nothing is assigned the bundle is empty and the gateway defaults to
       DENY (written into the decision as ``NO_POLICY_ASSIGNED``).
    """
    versions: list[tuple[str, str, list[dict]]] = []
    seen: set[str] = set()

    assignments = session.scalars(
        select(PolicyAssignment).where(
            PolicyAssignment.org_id == agent.org_id, PolicyAssignment.agent_id == agent.id
        )
    ).all()

    for assignment in assignments:
        version = None
        if assignment.policy_version_id:
            version = session.get(PolicyVersion, assignment.policy_version_id)
            if version is not None and (version.org_id != agent.org_id or not version.is_published):
                version = None
        if version is None:
            version = _latest_published_version(
                session, org_id=agent.org_id, policy_id=assignment.policy_id
            )
        if version is not None and version.id not in seen:
            seen.add(version.id)
            versions.append((version.id, f"{_policy_name(session, version.policy_id)}@{version.version}", version.rules))

    for policy_id in agent.assigned_policies or []:
        version = _latest_published_version(session, org_id=agent.org_id, policy_id=policy_id)
        if version is not None and version.id not in seen:
            seen.add(version.id)
            versions.append((version.id, f"{_policy_name(session, version.policy_id)}@{version.version}", version.rules))

    return bundle_from_versions(versions)


def _policy_name(session: Session, policy_id: str) -> str:
    policy = session.get(Policy, policy_id)
    return policy.name if policy else policy_id
