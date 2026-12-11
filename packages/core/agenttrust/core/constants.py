"""Shared enumerations.

Kept as plain strings so they map cleanly to PostgreSQL ``VARCHAR`` columns
and remain readable in the database and in audit exports.
"""

from __future__ import annotations

from enum import StrEnum


class Decision(StrEnum):
    ALLOW = "ALLOW"
    DENY = "DENY"
    REQUIRE_APPROVAL = "REQUIRE_APPROVAL"


class ExecutionStatus(StrEnum):
    NOT_EXECUTED = "NOT_EXECUTED"
    EXECUTED = "EXECUTED"
    FAILED = "FAILED"
    PENDING_APPROVAL = "PENDING_APPROVAL"


class OrgRole(StrEnum):
    OWNER = "OWNER"
    ADMIN = "ADMIN"
    SECURITY_ENGINEER = "SECURITY_ENGINEER"
    DEVELOPER = "DEVELOPER"
    POLICY_MANAGER = "POLICY_MANAGER"
    APPROVER = "APPROVER"
    AUDITOR = "AUDITOR"
    VIEWER = "VIEWER"


ROLE_RANK: dict[str, int] = {
    "VIEWER": 10,
    "AUDITOR": 20,
    "APPROVER": 30,
    "DEVELOPER": 40,
    "POLICY_MANAGER": 50,
    "SECURITY_ENGINEER": 60,
    "ADMIN": 70,
    "OWNER": 80,
}


PERMISSIONS: dict[str, str] = {
    "org:read": "View organization",
    "org:manage": "Manage organization settings and billing",
    "member:read": "View members",
    "member:manage": "Invite and remove members",
    "project:read": "View projects",
    "project:manage": "Create and modify projects",
    "agent:read": "View agents",
    "agent:manage": "Register, update, suspend and revoke agents",
    "credential:issue": "Issue and rotate agent credentials",
    "credential:revoke": "Revoke agent credentials",
    "tool:read": "View tools",
    "tool:manage": "Register and modify tools",
    "policy:read": "View policies",
    "policy:manage": "Create, edit and publish policies",
    "approval:read": "View approval requests",
    "approval:decide": "Approve or reject requests",
    "budget:read": "View budgets and usage",
    "budget:manage": "Configure budgets",
    "audit:read": "Read audit events",
    "audit:export": "Export audit data",
    "incident:read": "View security incidents",
    "incident:manage": "Resolve security incidents",
    "test:read": "View test suites and runs",
    "test:run": "Execute security test suites",
    "analytics:read": "View analytics",
    "admin:platform": "Platform super-administration",
}

ROLE_PERMISSIONS: dict[str, set[str]] = {
    "VIEWER": {"org:read", "member:read", "project:read", "agent:read", "tool:read", "policy:read", "audit:read", "budget:read"},
    "AUDITOR": {"org:read", "member:read", "project:read", "agent:read", "tool:read", "policy:read", "audit:read", "audit:export", "incident:read", "budget:read", "analytics:read", "approval:read"},
    "APPROVER": {"org:read", "member:read", "project:read", "agent:read", "tool:read", "policy:read", "approval:read", "approval:decide", "audit:read", "budget:read"},
    "DEVELOPER": {"org:read", "member:read", "project:read", "agent:read", "agent:manage", "credential:issue", "tool:read", "tool:manage", "policy:read", "audit:read", "approval:read", "budget:read", "test:read", "test:run", "analytics:read", "incident:read"},
    "POLICY_MANAGER": {"org:read", "member:read", "project:read", "project:manage", "agent:read", "tool:read", "policy:read", "policy:manage", "audit:read", "approval:read", "budget:read", "test:read", "test:run", "analytics:read", "incident:read"},
    "SECURITY_ENGINEER": {"org:read", "member:read", "project:read", "project:manage", "agent:read", "agent:manage", "credential:issue", "credential:revoke", "tool:read", "tool:manage", "policy:read", "policy:manage", "approval:read", "approval:decide", "audit:read", "audit:export", "incident:read", "incident:manage", "budget:read", "budget:manage", "test:read", "test:run", "analytics:read"},
    "ADMIN": {"org:read", "org:manage", "member:read", "member:manage", "project:read", "project:manage", "agent:read", "agent:manage", "credential:issue", "credential:revoke", "tool:read", "tool:manage", "policy:read", "policy:manage", "approval:read", "approval:decide", "audit:read", "audit:export", "incident:read", "incident:manage", "budget:read", "budget:manage", "test:read", "test:run", "analytics:read"},
    "OWNER": set(PERMISSIONS.keys()) - {"admin:platform"},
}


class AgentStatus(StrEnum):
    ACTIVE = "ACTIVE"
    SUSPENDED = "SUSPENDED"
    REVOKED = "REVOKED"
    PENDING = "PENDING"


class CredentialType(StrEnum):
    AGENT_JWT = "AGENT_JWT"
    REFRESH = "REFRESH"
    APPROVAL = "APPROVAL"


class ToolType(StrEnum):
    MOCK = "MOCK"
    HTTP = "HTTP"
    MCP = "MCP"
    PYTHON = "PYTHON"


class ToolStatus(StrEnum):
    ACTIVE = "ACTIVE"
    DISABLED = "DISABLED"


class PolicyStatus(StrEnum):
    DRAFT = "DRAFT"
    PUBLISHED = "PUBLISHED"
    ARCHIVED = "ARCHIVED"


class ApprovalStatus(StrEnum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    EXPIRED = "EXPIRED"
    CONSUMED = "CONSUMED"


class RiskLevel(StrEnum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class Severity(StrEnum):
    INFO = "INFO"
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class EnvironmentName(StrEnum):
    DEVELOPMENT = "development"
    STAGING = "staging"
    PRODUCTION = "production"


PLAN_DEFINITIONS: list[dict] = [
    {
        "slug": "developer",
        "name": "Developer",
        "price_monthly_cents": 0,
        "currency": "USD",
        "tagline": "Local gateway, core policy engine, community support.",
        "features": [
            "Self-hosted gateway and control plane",
            "Deterministic policy engine",
            "3 agents, 10 tools",
            "7-day local audit retention",
            "Python and TypeScript SDKs",
            "Community support",
        ],
        "limits": {"agents": 3, "tools": 10, "members": 1, "requests_per_month": 10000, "audit_retention_days": 7},
    },
    {
        "slug": "pro",
        "name": "Pro",
        "price_monthly_cents": 2900,
        "currency": "USD",
        "tagline": "Hosted control plane, approvals and extended retention.",
        "features": [
            "Hosted control plane",
            "25 agents, 100 tools",
            "Human approval workflows",
            "90-day audit retention",
            "Usage analytics",
            "Email support",
        ],
        "limits": {"agents": 25, "tools": 100, "members": 3, "requests_per_month": 500000, "audit_retention_days": 90},
    },
    {
        "slug": "team",
        "name": "Team",
        "price_monthly_cents": 14900,
        "currency": "USD",
        "tagline": "Shared projects, advanced permissions and alerts.",
        "features": [
            "Everything in Pro",
            "Unlimited agents and tools",
            "Advanced RBAC and separation of duties",
            "CI integration",
            "Security alerts and incident management",
            "Priority support",
        ],
        "limits": {"agents": -1, "tools": -1, "members": 25, "requests_per_month": 5000000, "audit_retention_days": 365},
    },
    {
        "slug": "enterprise",
        "name": "Enterprise",
        "price_monthly_cents": None,
        "currency": "USD",
        "tagline": "SSO, private deployment and custom governance.",
        "features": [
            "Everything in Team",
            "SSO / SAML (planned)",
            "Private deployment",
            "Custom retention and data residency",
            "Dedicated support",
        ],
        "limits": {"agents": -1, "tools": -1, "members": -1, "requests_per_month": -1, "audit_retention_days": -1},
    },
]
