"""Integration tests against the real control-plane application.

These exercise tenant isolation, deterministic simulation, approvals and the
audit chain. They use a temporary SQLite database and never contact a live
gateway or external service.
"""

from __future__ import annotations

import uuid

import pytest

from tests.conftest import create_org, headers, register


pytestmark = pytest.mark.integration


def _provision_workspace(client):
    account = register(client)
    token = account["access_token"]
    org = create_org(client, token, "Integration")
    org_id = org["organization"]["id"]
    project_id = org["default_project"]["id"]
    auth = headers(token, org_id)

    read_tool = client.post(
        "/api/v1/tools",
        headers=auth,
        json={
            "name": "read_product_catalogue",
            "description": "Synthetic catalogue reader",
            "project_id": project_id,
            "tool_type": "MOCK",
            "action": "read",
            "risk_classification": "LOW",
            "input_schema": {"type": "object", "properties": {"query": {"type": "string"}}},
        },
    )
    assert read_tool.status_code == 201, read_tool.text

    purchase_tool = client.post(
        "/api/v1/tools",
        headers=auth,
        json={
            "name": "create_purchase_order",
            "description": "Synthetic purchase order",
            "project_id": project_id,
            "tool_type": "MOCK",
            "action": "write",
            "risk_classification": "HIGH",
            "input_schema": {
                "type": "object",
                "properties": {"amount": {"type": "number"}, "currency": {"type": "string"}},
            },
        },
    )
    assert purchase_tool.status_code == 201, purchase_tool.text

    agent = client.post(
        "/api/v1/agents",
        headers=auth,
        json={
            "name": f"Finance Agent {uuid.uuid4().hex[:6]}",
            "description": "Integration test agent",
            "project_id": project_id,
            "environment": "development",
            "risk_classification": "MEDIUM",
            "allowed_tools": ["read_product_catalogue", "create_purchase_order"],
        },
    )
    assert agent.status_code == 201, agent.text
    agent_id = agent.json()["id"]

    policy = client.post(
        "/api/v1/policies",
        headers=auth,
        json={
            "name": f"Integration Policy {uuid.uuid4().hex[:6]}",
            "description": "Allow reads, approve large purchases",
            "rules": [
                {
                    "id": "deny-cross-tenant",
                    "effect": "DENY",
                    "priority": 100,
                    "reason_code": "CROSS_TENANT_DENIED",
                    "conditions": [{"field": "resource.cross_tenant", "op": "is_true"}],
                },
                {
                    "id": "approval-high-value-purchase",
                    "effect": "REQUIRE_APPROVAL",
                    "priority": 80,
                    "reason_code": "SPENDING_LIMIT_EXCEEDED",
                    "conditions": [
                        {"field": "tool.name", "op": "eq", "value": "create_purchase_order"},
                        {"field": "params.amount", "op": "gt", "value": 500},
                    ],
                },
                {
                    "id": "allow-small-purchase",
                    "effect": "ALLOW",
                    "priority": 50,
                    "conditions": [
                        {"field": "tool.name", "op": "eq", "value": "create_purchase_order"},
                        {"field": "params.amount", "op": "lte", "value": 500},
                    ],
                },
                {
                    "id": "allow-catalogue-read",
                    "effect": "ALLOW",
                    "priority": 40,
                    "conditions": [{"field": "tool.name", "op": "eq", "value": "read_product_catalogue"}],
                },
            ],
        },
    )
    assert policy.status_code == 201, policy.text
    policy_body = policy.json()
    version_id = policy_body["latest_version"]["id"]
    policy_id = policy_body["id"]

    published = client.post(f"/api/v1/policies/versions/{version_id}/publish", headers=auth)
    assert published.status_code == 200, published.text

    assigned = client.post(f"/api/v1/policies/{policy_id}/assign", headers=auth, json={"agent_id": agent_id})
    assert assigned.status_code == 200, assigned.text

    return {
        "token": token,
        "org_id": org_id,
        "project_id": project_id,
        "agent_id": agent_id,
        "policy_id": policy_id,
        "auth": auth,
    }


@pytest.fixture(scope="module")
def workspace(client):
    return _provision_workspace(client)


def simulate(client, workspace, tool: str, arguments: dict) -> dict:
    response = client.post(
        "/api/v1/policies/simulate",
        headers=workspace["auth"],
        json={"agent_id": workspace["agent_id"], "tool": tool, "arguments": arguments},
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_simulation_allow_approval_and_default_deny(client, workspace):
    allowed = simulate(client, workspace, "read_product_catalogue", {"query": "widgets"})
    assert allowed["decision"] == "ALLOW"
    assert allowed["matched_rule_id"] == "allow-catalogue-read"
    assert allowed["simulated"] is True

    small = simulate(client, workspace, "create_purchase_order", {"amount": 250, "currency": "USD"})
    assert small["decision"] == "ALLOW"

    large = simulate(client, workspace, "create_purchase_order", {"amount": 750, "currency": "USD"})
    assert large["decision"] == "REQUIRE_APPROVAL"
    assert large["reason_code"] == "SPENDING_LIMIT_EXCEEDED"

    unknown = simulate(client, workspace, "delete_everything", {"confirm": True})
    assert unknown["decision"] == "DENY"


def test_simulation_has_no_persisted_side_effects(client, workspace):
    before = client.get("/api/v1/audit?page_size=1", headers=workspace["auth"]).json()["total"]
    simulate(client, workspace, "create_purchase_order", {"amount": 999, "currency": "USD"})
    after = client.get("/api/v1/audit?page_size=1", headers=workspace["auth"]).json()["total"]
    assert before == after


def test_approval_is_created_and_single_use(client, workspace):
    evaluation = client.post(
        "/api/v1/playground/evaluate",
        headers=workspace["auth"],
        json={
            "agent_id": workspace["agent_id"],
            "tool": "create_purchase_order",
            "arguments": {"amount": 900, "currency": "USD"},
        },
    )
    assert evaluation.status_code == 200, evaluation.text
    body = evaluation.json()
    assert body["decision"] == "REQUIRE_APPROVAL"
    approval_id = body["approval_id"]
    assert approval_id

    listing = client.get("/api/v1/approvals?status=PENDING&page_size=100", headers=workspace["auth"])
    assert listing.status_code == 200
    assert any(item["id"] == approval_id for item in listing.json()["approvals"])

    approved = client.post(
        f"/api/v1/approvals/{approval_id}/approve",
        headers=workspace["auth"],
        json={"reason": "Reviewed in integration test"},
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["decision"] == "APPROVED"
    assert approved.json()["approval_token"]

    replay = client.post(
        f"/api/v1/approvals/{approval_id}/approve",
        headers=workspace["auth"],
        json={"reason": "again"},
    )
    assert replay.status_code == 409, replay.text

    detail = client.get(f"/api/v1/approvals/{approval_id}", headers=workspace["auth"])
    assert detail.status_code == 200
    assert detail.json()["status"] == "APPROVED"
    assert len(detail.json()["decisions"]) == 1


def test_budget_per_request_limit_denies_before_policy(client, workspace):
    budget = client.post(
        "/api/v1/budgets",
        headers=workspace["auth"],
        json={
            "scope_type": "agent",
            "scope_id": workspace["agent_id"],
            "period": "monthly",
            "limit_cents": 100_000,
            "per_request_limit_cents": 20_000,
            "approval_threshold_cents": 50_000,
        },
    )
    assert budget.status_code == 201, budget.text

    denied = simulate(client, workspace, "create_purchase_order", {"amount": 250, "currency": "USD"})
    assert denied["decision"] == "DENY"
    assert denied["reason_code"] == "PER_REQUEST_LIMIT_EXCEEDED"

    still_allowed = simulate(client, workspace, "read_product_catalogue", {"query": "widgets"})
    assert still_allowed["decision"] == "ALLOW"


def test_audit_chain_verifies(client, workspace):
    audit = client.get("/api/v1/audit?page_size=50", headers=workspace["auth"])
    assert audit.status_code == 200
    events = audit.json()["events"]
    assert events, "expected recorded decisions"

    integrity = client.get("/api/v1/audit/verify/integrity", headers=workspace["auth"])
    assert integrity.status_code == 200
    assert integrity.json()["valid"] is True
    assert integrity.json()["checked"] == integrity.json()["total"]


def test_cross_tenant_access_is_rejected(client, workspace):
    other = register(client)
    other_org = create_org(client, other["access_token"], "Other Tenant")
    other_auth = headers(other["access_token"], other_org["organization"]["id"])

    agent = client.get(f"/api/v1/agents/{workspace['agent_id']}", headers=other_auth)
    assert agent.status_code == 404, agent.text

    budget = client.get("/api/v1/budgets", headers=other_auth)
    assert budget.status_code == 200
    assert budget.json()["budgets"] == []

    policy = client.get(f"/api/v1/policies/{workspace['policy_id']}", headers=other_auth)
    assert policy.status_code == 404, policy.text


def test_agent_credential_revocation(client, workspace):
    issued = client.post(
        f"/api/v1/agents/{workspace['agent_id']}/credentials",
        headers=workspace["auth"],
        json={"ttl_seconds": 300},
    )
    assert issued.status_code == 201, issued.text
    credential = issued.json()["credential"]

    listed = client.get(f"/api/v1/agents/{workspace['agent_id']}/credentials", headers=workspace["auth"])
    assert listed.status_code == 200
    assert any(item["id"] == credential["id"] for item in listed.json()["credentials"])

    revoked = client.post(
        f"/api/v1/agents/{workspace['agent_id']}/credentials/{credential['id']}/revoke",
        headers=workspace["auth"],
    )
    assert revoked.status_code == 200
    assert revoked.json()["revoked_at"] is not None


def test_policy_version_compare_route_is_not_shadowed_by_version_route(client, workspace):
    listed = client.get(
        f"/api/v1/policies/{workspace['policy_id']}/versions", headers=workspace["auth"]
    )
    assert listed.status_code == 200, listed.text
    version_id = listed.json()["versions"][0]["id"]

    compared = client.get(
        "/api/v1/policies/versions/compare",
        headers=workspace["auth"],
        params={"a": version_id, "b": version_id},
    )
    assert compared.status_code == 200, compared.text
    assert compared.json()["a"]["id"] == version_id


def test_current_organization_route_is_not_shadowed_by_id_route(client, workspace):
    # ``/organizations/current`` must resolve to the current-org handler, not be
    # captured by ``/organizations/{org_id}`` with "current" as the id.
    current = client.get("/api/v1/organizations/current", headers=workspace["auth"])
    assert current.status_code == 200, current.text
    assert current.json()["id"] == workspace["org_id"]

    renamed = client.patch(
        "/api/v1/organizations/current",
        headers=workspace["auth"],
        json={"name": "Renamed Workspace"},
    )
    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["name"] == "Renamed Workspace"

    by_id = client.get(f"/api/v1/organizations/{workspace['org_id']}", headers=workspace["auth"])
    assert by_id.status_code == 200, by_id.text
    assert by_id.json()["name"] == "Renamed Workspace"


def test_unauthenticated_and_foreign_org_headers_are_rejected(client, workspace):
    assert client.get("/api/v1/agents").status_code == 401

    other = register(client)
    forged = {"authorization": f"Bearer {other['access_token']}", "x-organization-id": workspace["org_id"]}
    response = client.get("/api/v1/agents", headers=forged)
    assert response.status_code in {403, 404}, response.text
