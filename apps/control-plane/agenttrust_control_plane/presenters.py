"""Model → API dict serialisers (never expose secrets)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from agenttrust.core.models import (
    Agent,
    AgentCredential,
    ApprovalRequest,
    AuditEvent,
    Budget,
    Organization,
    OrganizationMember,
    Policy,
    PolicyVersion,
    Project,
    SecurityIncident,
    Tool,
    User,
)


def iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat()


def user_dict(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "email_verified": user.email_verified,
        "is_super_admin": user.is_super_admin,
        "mfa_enabled": user.mfa_enabled,
        "created_at": iso(user.created_at),
        "last_login_at": iso(user.last_login_at),
    }


def org_dict(org: Organization, role: str | None = None) -> dict[str, Any]:
    data = {
        "id": org.id,
        "name": org.name,
        "slug": org.slug,
        "status": org.status,
        "is_demo": org.is_demo,
        "created_at": iso(org.created_at),
    }
    if role is not None:
        data["role"] = role
    return data


def member_dict(member: OrganizationMember, user: User | None = None) -> dict[str, Any]:
    return {
        "id": member.id,
        "user_id": member.user_id,
        "role": member.role,
        "status": member.status,
        "joined_at": iso(member.joined_at),
        "email": user.email if user else None,
        "full_name": user.full_name if user else None,
    }


def project_dict(project: Project) -> dict[str, Any]:
    return {
        "id": project.id,
        "org_id": project.org_id,
        "name": project.name,
        "slug": project.slug,
        "description": project.description,
        "created_at": iso(project.created_at),
    }


def agent_dict(agent: Agent, credential: AgentCredential | None = None) -> dict[str, Any]:
    data = {
        "id": agent.id,
        "org_id": agent.org_id,
        "project_id": agent.project_id,
        "name": agent.name,
        "description": agent.description,
        "owner_id": agent.owner_id,
        "agent_type": agent.agent_type,
        "framework": agent.framework,
        "environment": agent.environment,
        "version": agent.version,
        "risk_classification": agent.risk_classification,
        "status": agent.status,
        "allowed_tools": agent.allowed_tools or [],
        "assigned_policies": agent.assigned_policies or [],
        "group_id": agent.group_id,
        "created_at": iso(agent.created_at),
        "last_active_at": iso(agent.last_active_at),
    }
    if credential is not None:
        data["credential"] = credential_dict(credential)
    return data


def credential_dict(credential: AgentCredential) -> dict[str, Any]:
    return {
        "id": credential.id,
        "agent_id": credential.agent_id,
        "jti": credential.jti,
        "scopes": credential.scopes,
        "issued_at": iso(credential.issued_at),
        "expires_at": iso(credential.expires_at),
        "revoked_at": iso(credential.revoked_at),
    }


def tool_dict(tool: Tool) -> dict[str, Any]:
    return {
        "id": tool.id,
        "org_id": tool.org_id,
        "project_id": tool.project_id,
        "name": tool.name,
        "description": tool.description,
        "tool_type": tool.tool_type,
        "action": tool.action,
        "handler": tool.handler,
        "endpoint": tool.endpoint,
        "input_schema": tool.input_schema or {},
        "output_schema": tool.output_schema or {},
        "required_scopes": tool.required_scopes or [],
        "risk_classification": tool.risk_classification,
        "data_classification": tool.data_classification,
        "allowed_destinations": tool.allowed_destinations or [],
        "timeout_ms": tool.timeout_ms,
        "rate_limit_per_minute": tool.rate_limit_per_minute,
        "status": tool.status,
        "version": tool.version,
        "created_at": iso(tool.created_at),
    }


def policy_dict(policy: Policy, latest: PolicyVersion | None = None) -> dict[str, Any]:
    data = {
        "id": policy.id,
        "org_id": policy.org_id,
        "name": policy.name,
        "description": policy.description,
        "status": policy.status,
        "created_at": iso(policy.created_at),
        "updated_at": iso(policy.updated_at),
    }
    if latest is not None:
        data["latest_version"] = policy_version_dict(latest)
    return data


def policy_version_dict(version: PolicyVersion, include_rules: bool = True) -> dict[str, Any]:
    data = {
        "id": version.id,
        "policy_id": version.policy_id,
        "version": version.version,
        "is_published": version.is_published,
        "conflict_resolution": version.conflict_resolution,
        "changelog": version.changelog,
        "created_at": iso(version.created_at),
        "created_by": version.created_by,
    }
    if include_rules:
        data["rules"] = version.rules or []
    return data


def approval_dict(approval: ApprovalRequest) -> dict[str, Any]:
    return {
        "id": approval.id,
        "org_id": approval.org_id,
        "project_id": approval.project_id,
        "agent_id": approval.agent_id,
        "tool_id": approval.tool_id,
        "tool_name": approval.tool_name,
        "action": approval.action,
        "resource": approval.resource,
        "parameters_redacted": approval.parameters_redacted or {},
        "parameters_digest": approval.parameters_digest,
        "policy_version_id": approval.policy_version_id,
        "reason": approval.reason,
        "status": approval.status,
        "required_approvals": approval.required_approvals,
        "approvals_received": approval.approvals_received,
        "expires_at": iso(approval.expires_at),
        "consumed_at": iso(approval.consumed_at),
        "created_at": iso(approval.created_at),
    }


def budget_dict(budget: Budget) -> dict[str, Any]:
    return {
        "id": budget.id,
        "org_id": budget.org_id,
        "scope_type": budget.scope_type,
        "scope_id": budget.scope_id,
        "period": budget.period,
        "limit_cents": budget.limit_cents,
        "currency": budget.currency,
        "per_request_limit_cents": budget.per_request_limit_cents,
        "approval_threshold_cents": budget.approval_threshold_cents,
        "spent_cents": budget.spent_cents,
        "suspended": budget.suspended,
        "created_at": iso(budget.created_at),
    }


def audit_dict(event: AuditEvent) -> dict[str, Any]:
    return {
        "id": event.id,
        "org_id": event.org_id,
        "sequence": event.sequence,
        "project_id": event.project_id,
        "agent_id": event.agent_id,
        "user_id": event.user_id,
        "tool_id": event.tool_id,
        "event_type": event.event_type,
        "action": event.action,
        "resource": event.resource,
        "parameters_redacted": event.parameters_redacted or {},
        "decision": event.decision,
        "policy_version_id": event.policy_version_id,
        "decision_reason": event.decision_reason,
        "approval_id": event.approval_id,
        "execution_status": event.execution_status,
        "correlation_id": event.correlation_id,
        "request_id": event.request_id,
        "latency_ms": event.latency_ms,
        "prev_hash": event.prev_hash,
        "event_hash": event.event_hash,
        "created_at": iso(event.created_at),
    }


def incident_dict(incident: SecurityIncident) -> dict[str, Any]:
    return {
        "id": incident.id,
        "org_id": incident.org_id,
        "project_id": incident.project_id,
        "agent_id": incident.agent_id,
        "title": incident.title,
        "incident_type": incident.incident_type,
        "severity": incident.severity,
        "status": incident.status,
        "details_redacted": incident.details_redacted or {},
        "created_at": iso(incident.created_at),
        "resolved_at": iso(incident.resolved_at),
    }
