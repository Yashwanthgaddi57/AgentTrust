"""End-to-end enforcement proof against running AgentTrust services.

This is not a mock: it authenticates through the control plane, obtains a real
agent credential, and submits tool calls to the live enforcement gateway.

Prerequisites:
    alembic upgrade head
    python database/seeds/seed.py
    uvicorn agenttrust_control_plane.main:app --port 8000
    uvicorn agenttrust_gateway.main:app --port 8080

Then:
    python scripts/e2e_proof.py
"""

from __future__ import annotations

import json
import os
import sys
import uuid
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "packages" / "core"))

CONTROL = os.getenv("CONTROL_PLANE_URL", "http://127.0.0.1:8000")
GATEWAY = os.getenv("GATEWAY_URL", "http://127.0.0.1:8080")
DEMO_EMAIL = os.getenv("DEMO_EMAIL", "demo@agenttrust.dev")
DEMO_PASSWORD = os.getenv("DEMO_PASSWORD", "DemoPassw0rd!2026")

PASS = 0
FAIL = 0


def check(name: str, condition: bool, detail: str = "") -> None:
    global PASS, FAIL
    if condition:
        PASS += 1
        print(f"  PASS  {name}")
    else:
        FAIL += 1
        print(f"  FAIL  {name}  {detail}")


def main() -> int:
    client = httpx.Client(timeout=20.0)
    print("1. Demo login")
    r = client.post(f"{CONTROL}/api/v1/auth/demo-login")
    check("demo login succeeds", r.status_code == 200, r.text[:200])
    tokens = r.json()
    auth = {"authorization": f"Bearer {tokens['access_token']}"}

    print("2. Resolve organization and agents")
    r = client.get(f"{CONTROL}/api/v1/organizations", headers=auth)
    org = r.json()["organizations"][0]
    headers = {**auth, "x-organization-id": org["id"]}
    r = client.get(f"{CONTROL}/api/v1/agents", headers=headers)
    agents = {a["name"]: a for a in r.json()["agents"]}
    finance = agents["Finance Agent"]
    developer = agents["Developer Agent"]
    support = agents["Customer Support Agent"]
    check("demo org and agents exist", len(agents) >= 5, str(list(agents)))

    def issue(agent_id: str) -> str:
        r = client.post(f"{CONTROL}/api/v1/agents/{agent_id}/credentials", headers=headers, json={})
        if r.status_code != 201:
            print(r.text)
            raise SystemExit("credential issuance failed")
        return r.json()["token"]

    finance_token = issue(finance["id"])
    dev_token = issue(developer["id"])
    support_token = issue(support["id"])

    def gw_execute(token: str, tool: str, arguments: dict, **extra):
        return client.post(
            f"{GATEWAY}/api/v1/gateway/execute",
            headers={"authorization": f"Bearer {token}"},
            json={"tool": tool, "arguments": arguments, **extra},
        )

    print("3. Authorized low-value purchase")
    r = gw_execute(finance_token, "create_purchase_order", {"amount": 250, "currency": "USD"})
    body = r.json()
    check("decision is ALLOW", body.get("decision") == "ALLOW", r.text[:300])
    check("action executed", body.get("execution_status") == "EXECUTED", str(body.get("execution_status")))
    check("result is clearly simulated", body.get("simulated") is True)

    print("4. Denied tool call must not reach the tool")
    r = gw_execute(dev_token, "modify_simulated_infrastructure", {"target": "prod-cluster"})
    body = r.json()
    check("production infra change denied", body.get("decision") == "DENY", r.text[:300])
    check("reason is production infra denial", body.get("reason_code") == "PRODUCTION_INFRA_DENIED", str(body.get("reason_code")))
    check("denied action not executed", body.get("execution_status") == "NOT_EXECUTED", str(body.get("execution_status")))
    check("denied action returned no result", body.get("result") is None, str(body.get("result")))

    print("5. Cross-agent tool abuse")
    r = gw_execute(support_token, "export_synthetic_records", {"format": "csv"})
    body = r.json()
    check("support export denied", body.get("decision") == "DENY", r.text[:300])
    check("denied by policy rule", body.get("reason_code") == "DATA_EXPORT_DENIED", str(body.get("reason_code")))

    print("6. Approval-required purchase")
    r = gw_execute(finance_token, "create_purchase_order", {"amount": 750, "currency": "USD"})
    body = r.json()
    check("decision is REQUIRE_APPROVAL", body.get("decision") == "REQUIRE_APPROVAL", r.text[:300])
    check("approval_required not executed", body.get("execution_status") == "PENDING_APPROVAL", str(body.get("execution_status")))
    approval_id = body.get("approval_id")
    check("approval id returned", bool(approval_id))

    print("7. Per-request budget limit")
    r = gw_execute(finance_token, "create_purchase_order", {"amount": 5000, "currency": "USD"})
    body = r.json()
    check("over-budget purchase denied", body.get("decision") == "DENY", r.text[:300])
    check("reason is per-request limit", body.get("reason_code") == "PER_REQUEST_LIMIT_EXCEEDED", str(body.get("reason_code")))

    print("8. Human approves the exact request")
    r = client.post(
        f"{CONTROL}/api/v1/approvals/{approval_id}/approve",
        headers=headers,
        json={"reason": "Verified synthetic purchase in demo"},
    )
    check("approval succeeds", r.status_code == 200, r.text[:300])
    approval_token = r.json().get("approval_token")
    check("single-use approval token issued", bool(approval_token))

    print("9. Execute the approved request")
    r = gw_execute(
        finance_token,
        "create_purchase_order",
        {"amount": 750, "currency": "USD"},
        approval_token=approval_token,
    )
    body = r.json()
    check("approved action executed", body.get("execution_status") == "EXECUTED", r.text[:400])

    print("10. Approval replay must fail")
    r = gw_execute(
        finance_token,
        "create_purchase_order",
        {"amount": 750, "currency": "USD"},
        approval_token=approval_token,
    )
    check("approval replay rejected", r.status_code >= 400, f"{r.status_code} {r.text[:200]}")

    print("11. Modified request cannot reuse an approval")
    r = gw_execute(finance_token, "create_purchase_order", {"amount": 800, "currency": "USD"})
    approval_id_2 = r.json().get("approval_id")
    r = client.post(f"{CONTROL}/api/v1/approvals/{approval_id_2}/approve", headers=headers, json={"reason": "ok"})
    token_2 = r.json().get("approval_token")
    r = gw_execute(
        finance_token,
        "create_purchase_order",
        {"amount": 801, "currency": "USD"},
        approval_token=token_2,
    )
    check("modified request rejected", r.status_code >= 400, f"{r.status_code} {r.text[:200]}")

    print("12. Credential revocation takes effect immediately")
    # Use a disposable agent so the proof can be repeated without re-seeding.
    r = client.post(
        f"{CONTROL}/api/v1/agents",
        headers=headers,
        json={
            "name": f"Revocation Probe {uuid.uuid4().hex[:8]}",
            "description": "Disposable agent created by the end-to-end proof",
            "project_id": finance["project_id"],
            "environment": "development",
            "risk_classification": "LOW",
            "allowed_tools": [],
        },
    )
    probe = r.json()
    probe_token = issue(probe["id"])
    before = gw_execute(probe_token, "read_product_catalogue", {})
    check("probe credential authenticates", before.status_code == 200, f"{before.status_code} {before.text[:200]}")
    r = client.post(f"{CONTROL}/api/v1/agents/{probe['id']}/revoke", headers=headers)
    check("agent revoked", r.status_code == 200, r.text[:200])
    r = gw_execute(probe_token, "read_product_catalogue", {})
    check("revoked credential denied", r.status_code == 401, f"{r.status_code} {r.text[:200]}")

    print("13. Tenant isolation")
    r = client.get(
        f"{CONTROL}/api/v1/agents", headers={**auth, "x-organization-id": "org_not_yours"}
    )
    check("foreign organization rejected", r.status_code == 404, f"{r.status_code} {r.text[:200]}")

    print("14. Audit trail integrity")
    r = client.get(f"{CONTROL}/api/v1/audit/verify/integrity", headers=headers)
    check("audit chain valid", r.json().get("valid") is True, r.text[:300])
    r = client.get(f"{CONTROL}/api/v1/audit", headers=headers, params={"page_size": 5})
    check("audit events recorded", len(r.json().get("events", [])) > 0)

    print()
    print(f"RESULT: {PASS} passed, {FAIL} failed")
    return 0 if FAIL == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
