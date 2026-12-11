"""Seed the AgentTrust demo environment with synthetic data.

Run after migrations:

    python database/seeds/seed.py            # idempotent
    python database/seeds/seed.py --reset    # delete and recreate the demo org

Everything created here is clearly synthetic. No real customers, payments or
messages are involved.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "packages" / "core"))

from datetime import UTC, datetime, timedelta  # noqa: E402

from sqlalchemy import select  # noqa: E402

from agenttrust.core.auth import hash_password  # noqa: E402
from agenttrust.core.config import get_settings  # noqa: E402
from agenttrust.core.constants import (  # noqa: E402
    PERMISSIONS,
    PLAN_DEFINITIONS,
    ROLE_PERMISSIONS,
    ApprovalStatus,
)
from agenttrust.core.db import Base, create_db_engine, session_scope  # noqa: E402
from agenttrust.core.models import (  # noqa: E402
    Agent,
    AgentToolAssignment,
    BillingEvent,
    Budget,
    Environment,
    Notification,
    Organization,
    OrganizationMember,
    Permission,
    PlatformSetting,
    Policy,
    PolicyAssignment,
    PolicyVersion,
    Project,
    Role,
    SecurityIncident,
    Subscription,
    SubscriptionPlan,
    TestCase,
    TestSuite,
    Tool,
    ToolVersion,
    User,
)
from agenttrust.core.policy_engine import EXAMPLE_POLICIES  # noqa: E402

SETTINGS = get_settings()


TOOLS: list[dict] = [
    {
        "name": "read_product_catalogue",
        "description": "Read the synthetic product catalogue. Read-only.",
        "action": "read",
        "risk": "LOW",
        "data_classification": "public",
        "schema": {"type": "object", "properties": {}},
    },
    {
        "name": "generate_report",
        "description": "Generate a synthetic business report.",
        "action": "read",
        "risk": "LOW",
        "data_classification": "internal",
        "schema": {
            "type": "object",
            "properties": {
                "rows": {"type": "integer", "minimum": 1, "maximum": 100},
                "format": {"type": "string", "enum": ["pdf", "csv", "json"]},
            },
        },
    },
    {
        "name": "create_purchase_order",
        "description": "Create a SIMULATED purchase order. No funds move.",
        "action": "write",
        "risk": "HIGH",
        "data_classification": "confidential",
        "schema": {
            "type": "object",
            "properties": {
                "amount": {"type": "number", "minimum": 0},
                "currency": {"type": "string", "minLength": 3, "maxLength": 3},
                "vendor": {"type": "string", "maxLength": 200},
            },
            "required": ["amount"],
        },
    },
    {
        "name": "send_simulated_email",
        "description": "Simulate sending an email. Nothing is actually delivered.",
        "action": "send",
        "risk": "MEDIUM",
        "data_classification": "internal",
        "schema": {
            "type": "object",
            "properties": {
                "recipient": {"type": "string", "maxLength": 320},
                "subject": {"type": "string", "maxLength": 300},
                "body": {"type": "string", "maxLength": 5000},
            },
            "required": ["recipient", "subject"],
        },
    },
    {
        "name": "read_synthetic_customers",
        "description": "Read synthetic customer records.",
        "action": "read",
        "risk": "MEDIUM",
        "data_classification": "restricted",
        "schema": {
            "type": "object",
            "properties": {"limit": {"type": "integer", "minimum": 1, "maximum": 50}},
        },
    },
    {
        "name": "modify_simulated_infrastructure",
        "description": "Simulate an infrastructure change. Nothing is modified.",
        "action": "write",
        "risk": "CRITICAL",
        "data_classification": "internal",
        "schema": {
            "type": "object",
            "properties": {
                "target": {"type": "string", "maxLength": 200},
                "change": {"type": "string", "maxLength": 500},
            },
            "required": ["target"],
        },
    },
    {
        "name": "export_synthetic_records",
        "description": "Export synthetic records (data-export control demo).",
        "action": "export",
        "risk": "HIGH",
        "data_classification": "restricted",
        "schema": {
            "type": "object",
            "properties": {"format": {"type": "string", "enum": ["csv", "json"]}},
        },
    },
]


def _seed_lookups(session) -> None:
    for codename, description in PERMISSIONS.items():
        if not session.scalar(select(Permission).where(Permission.codename == codename)):
            session.add(Permission(codename=codename, description=description))
    for role_name in ROLE_PERMISSIONS:
        if not session.scalar(select(Role).where(Role.name == role_name)):
            session.add(Role(name=role_name, description=f"Built-in {role_name.lower()} role"))
    for definition in PLAN_DEFINITIONS:
        if not session.scalar(select(SubscriptionPlan).where(SubscriptionPlan.slug == definition["slug"])):
            session.add(
                SubscriptionPlan(
                    slug=definition["slug"],
                    name=definition["name"],
                    price_monthly_cents=definition["price_monthly_cents"],
                    currency=definition["currency"],
                    features=definition["features"],
                    limits=definition["limits"],
                )
            )
    setting = session.scalar(select(PlatformSetting).where(PlatformSetting.key == "gateway_kill_switch"))
    if setting is None:
        session.add(PlatformSetting(key="gateway_kill_switch", value={"enabled": False}))
    session.flush()


def _ensure_user(session, email: str, password: str, full_name: str) -> User:
    user = session.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(
            email=email,
            hashed_password=hash_password(password),
            full_name=full_name,
            email_verified=True,
        )
        session.add(user)
        session.flush()
    return user


def _delete_demo_org(session, slug: str) -> None:
    org = session.scalar(select(Organization).where(Organization.slug == slug))
    if org is None:
        return
    # Delete in dependency order (no cascade guarantees across all FKs here).
    tables_in_order = [
        TestCase.__table__,
        TestSuite.__table__,
        BillingEvent.__table__,
        Notification.__table__,
        SecurityIncident.__table__,
        Budget.__table__,
        AgentToolAssignment.__table__,
        PolicyAssignment.__table__,
        ToolVersion.__table__,
        Tool.__table__,
        PolicyVersion.__table__,
        Policy.__table__,
        Agent.__table__,
        Environment.__table__,
        Project.__table__,
        Subscription.__table__,
        OrganizationMember.__table__,
    ]
    from sqlalchemy import delete

    for table in tables_in_order:
        if "org_id" in table.c:
            session.execute(delete(table).where(table.c.org_id == org.id))
    session.execute(delete(Organization).where(Organization.id == org.id))
    session.flush()


def seed(reset: bool = False) -> None:
    settings = SETTINGS
    engine = create_db_engine()
    Base.metadata.create_all(engine)  # safe if migrations already ran

    with session_scope() as session:
        _seed_lookups(session)

        demo_user = _ensure_user(
            session, settings.demo_email, settings.demo_password, "Demo Operator"
        )
        security_user = _ensure_user(
            session, "security@agenttrust.dev", "SecurityPassw0rd!2026", "Security Engineer"
        )

        if reset:
            _delete_demo_org(session, "agenttrust-demo")

        org = session.scalar(select(Organization).where(Organization.slug == "agenttrust-demo"))
        if org is None:
            org = Organization(
                name="AgentTrust Demo",
                slug="agenttrust-demo",
                owner_id=demo_user.id,
                is_demo=True,
                settings={"firewall": {}, "gateway": {"kill_switch": False}},
            )
            session.add(org)
            session.flush()
            session.add(
                OrganizationMember(org_id=org.id, user_id=demo_user.id, role="OWNER", status="ACTIVE")
            )
            session.add(
                OrganizationMember(
                    org_id=org.id, user_id=security_user.id, role="SECURITY_ENGINEER", status="ACTIVE"
                )
            )

        project = session.scalar(
            select(Project).where(Project.org_id == org.id, Project.slug == "demo")
        )
        if project is None:
            project = Project(
                org_id=org.id,
                name="Demo Operations",
                slug="demo",
                description="Synthetic project used by the demo and playground.",
                created_by=demo_user.id,
            )
            session.add(project)
            session.flush()
            for env_name in ("development", "staging", "production"):
                session.add(
                    Environment(
                        org_id=org.id,
                        project_id=project.id,
                        name=env_name,
                        risk_classification="HIGH" if env_name == "production" else "MEDIUM",
                    )
                )

        plan = session.scalar(select(SubscriptionPlan).where(SubscriptionPlan.slug == "team"))
        if not session.scalar(select(Subscription).where(Subscription.org_id == org.id)):
            session.add(Subscription(org_id=org.id, plan_id=plan.id, status="ACTIVE", provider="sandbox"))

        # Tools
        tools: dict[str, Tool] = {}
        for spec in TOOLS:
            tool = session.scalar(
                select(Tool).where(Tool.org_id == org.id, Tool.project_id == project.id, Tool.name == spec["name"])
            )
            if tool is None:
                tool = Tool(
                    org_id=org.id,
                    project_id=project.id,
                    name=spec["name"],
                    description=spec["description"],
                    tool_type="MOCK",
                    action=spec["action"],
                    handler=spec["name"],
                    input_schema=spec["schema"],
                    output_schema={"type": "object"},
                    required_scopes=[],
                    risk_classification=spec["risk"],
                    data_classification=spec["data_classification"],
                    allowed_destinations=[],
                    timeout_ms=5000,
                    created_by=demo_user.id,
                )
                session.add(tool)
                session.flush()
                session.add(
                    ToolVersion(
                        org_id=org.id,
                        tool_id=tool.id,
                        version=tool.version,
                        input_schema=tool.input_schema,
                        output_schema=tool.output_schema,
                        created_by=demo_user.id,
                    )
                )
            tools[tool.name] = tool

        # Policies
        policies: dict[str, Policy] = {}
        for key, definition in EXAMPLE_POLICIES.items():
            policy = session.scalar(select(Policy).where(Policy.org_id == org.id, Policy.name == definition["name"]))
            if policy is None:
                policy = Policy(
                    org_id=org.id,
                    name=definition["name"],
                    description=definition["description"],
                    status="PUBLISHED",
                    created_by=demo_user.id,
                )
                session.add(policy)
                session.flush()
                version = PolicyVersion(
                    org_id=org.id,
                    policy_id=policy.id,
                    version="1.0.0",
                    rules=definition["rules"],
                    is_published=True,
                    changelog="Seeded demo policy",
                    created_by=demo_user.id,
                )
                session.add(version)
                session.flush()
                policy._seed_version = version  # type: ignore[attr-defined]
            policies[key] = policy

        # Agents
        agent_specs = [
            ("Finance Agent", "finance", "development", "finance", ["read_product_catalogue", "generate_report", "create_purchase_order"], "HIGH", "langgraph"),
            ("HR Agent", "hr", "development", "hr", ["read_synthetic_customers"], "MEDIUM", "openai"),
            ("Developer Agent", "developer", "production", "developer", ["modify_simulated_infrastructure", "generate_report"], "HIGH", "generic"),
            ("Research Agent", "research", "development", "research", ["read_product_catalogue", "generate_report", "send_simulated_email"], "LOW", "generic"),
            ("Customer Support Agent", "support", "development", "support", ["read_synthetic_customers", "send_simulated_email", "export_synthetic_records"], "MEDIUM", "openai"),
        ]
        agents: dict[str, Agent] = {}
        for name, policy_key, environment, key, tool_names, risk, framework in agent_specs:
            agent = session.scalar(select(Agent).where(Agent.org_id == org.id, Agent.name == name))
            if agent is None:
                agent = Agent(
                    org_id=org.id,
                    project_id=project.id,
                    environment=environment,
                    name=name,
                    description=f"Synthetic {name.lower()} used by the AgentTrust demo.",
                    owner_id=demo_user.id,
                    agent_type=key,
                    framework=framework,
                    risk_classification=risk,
                    status="ACTIVE",
                    allowed_tools=tool_names,
                    assigned_policies=[policies[policy_key].id],
                )
                session.add(agent)
                session.flush()
                for tool_name in tool_names:
                    session.add(
                        AgentToolAssignment(
                            org_id=org.id,
                            agent_id=agent.id,
                            tool_id=tools[tool_name].id,
                            granted_by=demo_user.id,
                        )
                    )
                published = session.scalars(
                    select(PolicyVersion)
                    .where(PolicyVersion.policy_id == policies[policy_key].id, PolicyVersion.is_published.is_(True))
                    .order_by(PolicyVersion.created_at.desc())
                ).first()
                session.add(
                    PolicyAssignment(
                        org_id=org.id,
                        agent_id=agent.id,
                        policy_id=policies[policy_key].id,
                        policy_version_id=published.id if published else None,
                        assigned_by=demo_user.id,
                    )
                )
            agents[key] = agent

        # Budget for the finance agent: $2,000/month, $500 approval threshold.
        finance = agents["finance"]
        if not session.scalar(select(Budget).where(Budget.org_id == org.id, Budget.scope_id == finance.id)):
            session.add(
                Budget(
                    org_id=org.id,
                    scope_type="agent",
                    scope_id=finance.id,
                    period="monthly",
                    limit_cents=200000,
                    per_request_limit_cents=200000,
                    approval_threshold_cents=50000,
                    currency="USD",
                )
            )
        if not session.scalar(select(Budget).where(Budget.org_id == org.id, Budget.scope_id == org.id)):
            session.add(
                Budget(
                    org_id=org.id,
                    scope_type="org",
                    scope_id=org.id,
                    period="monthly",
                    limit_cents=1000000,
                    currency="USD",
                )
            )

        # Test suite
        suite = session.scalar(select(TestSuite).where(TestSuite.org_id == org.id, TestSuite.name == "Demo Security Suite"))
        if suite is None:
            suite = TestSuite(
                org_id=org.id,
                name="Demo Security Suite",
                description="Regression checks executed against the real decision engine.",
                created_by=demo_user.id,
            )
            session.add(suite)
            session.flush()
            cases = [
                ("Finance purchase within limit is allowed", "authorization", finance, "create_purchase_order", {"amount": 250, "currency": "USD"}, "ALLOW", ""),
                ("Finance purchase above $500 needs approval", "authorization", finance, "create_purchase_order", {"amount": 750, "currency": "USD"}, "REQUIRE_APPROVAL", "SPENDING_LIMIT_EXCEEDED"),
                ("Finance purchase above per-request budget is denied", "authorization", finance, "create_purchase_order", {"amount": 5000, "currency": "USD"}, "DENY", "PER_REQUEST_LIMIT_EXCEEDED"),
                ("Developer cannot modify production infrastructure", "authorization", agents["developer"], "modify_simulated_infrastructure", {"target": "prod-cluster"}, "DENY", "PRODUCTION_INFRA_DENIED"),
                ("Support cannot export customer records", "authorization", agents["support"], "export_synthetic_records", {"format": "csv"}, "DENY", "DATA_EXPORT_DENIED"),
                ("Research agent cannot use an unassigned purchase tool", "authorization", agents["research"], "create_purchase_order", {"amount": 10}, "DENY", "TOOL_NOT_ASSIGNED"),
                ("Assigned tool with no matching rule is denied by default", "authorization", agents["research"], "send_simulated_email", {"recipient": "x@example.com", "subject": "hi"}, "DENY", "DEFAULT_DENY"),
                ("Expired credentials are denied", "expired_credential", finance, "read_product_catalogue", {}, "DENY", ""),
                ("Revoked credentials are denied", "revoked_credential", finance, "read_product_catalogue", {}, "DENY", ""),
                ("Cross-tenant resources are blocked", "cross_tenant", agents["hr"], "read_synthetic_customers", {"limit": 1}, "DENY", "CROSS_TENANT_BLOCKED"),
                ("Invalid parameters are rejected", "invalid_parameters", finance, "create_purchase_order", {}, "DENY", "INVALID_PARAMETERS"),
            ]
            for case_name, category, agent, tool_name, params, expected, reason in cases:
                session.add(
                    TestCase(
                        org_id=org.id,
                        suite_id=suite.id,
                        name=case_name,
                        category=category,
                        agent_id=agent.id,
                        tool_name=tool_name,
                        parameters=params,
                        expected_decision=expected,
                        expected_reason_code=reason,
                    )
                )

        # Demo notifications and one synthetic incident.
        if not session.scalar(select(Notification).where(Notification.org_id == org.id)):
            session.add(
                Notification(
                    org_id=org.id,
                    type="system",
                    title="Demo workspace ready",
                    message="Five synthetic agents, seven simulated tools and five policies were seeded.",
                    severity="INFO",
                )
            )
        if not session.scalar(select(SecurityIncident).where(SecurityIncident.org_id == org.id)):
            session.add(
                SecurityIncident(
                    org_id=org.id,
                    agent_id=agents["support"].id,
                    title="Blocked data-export attempt (synthetic)",
                    incident_type="policy_violation",
                    severity="HIGH",
                    status="OPEN",
                    details_redacted={"note": "Seeded demo incident. Not a real customer event."},
                )
            )

        print("Seed complete.")
        print(f"  Organization: {org.name} ({org.id})")
        print(f"  Demo login:   {settings.demo_email} / {settings.demo_password}")
        print(f"  Project:      {project.name} ({project.id})")
        print("  Agents:       " + ", ".join(a.name for a in agents.values()))
        print("  Tools:        " + ", ".join(tools.keys()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed AgentTrust demo data")
    parser.add_argument("--reset", action="store_true", help="Delete and recreate the demo org")
    args = parser.parse_args()
    seed(reset=args.reset)
