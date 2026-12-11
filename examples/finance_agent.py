"""Example: a finance agent that can only act through AgentTrust.

Prerequisite: obtain a short-lived agent credential for the Finance Agent from
the dashboard or:

    curl -X POST http://localhost:8000/api/v1/agents/<AGENT_ID>/credentials \
      -H "authorization: Bearer <access token>" \
      -H "x-organization-id: <org id>"

Then:

    export AGENTTRUST_API_KEY=<token>
    python examples/finance_agent.py
"""

from __future__ import annotations

import os
import sys

from agenttrust_sdk import AgentTrust, AgentTrustError

GATEWAY = os.getenv("AGENTTRUST_GATEWAY_URL", "http://localhost:8080")
TOKEN = os.getenv("AGENTTRUST_API_KEY", "")


def main() -> int:
    if not TOKEN:
        print("Set AGENTTRUST_API_KEY to a short-lived agent credential.")
        return 2

    client = AgentTrust(gateway_url=GATEWAY, api_key=TOKEN)

    scenarios = [
        ("Allowed low-value purchase", "create_purchase_order", {"amount": 250, "currency": "USD"}),
        ("Approval-required purchase", "create_purchase_order", {"amount": 750, "currency": "USD"}),
        ("Budget-denied purchase", "create_purchase_order", {"amount": 5000, "currency": "USD"}),
        ("Denied tool", "export_synthetic_records", {"format": "csv"}),
    ]

    for label, tool, arguments in scenarios:
        print(f"\n=== {label} ===")
        try:
            result = client.execute(tool, arguments, idempotency_key=f"demo-{tool}-{arguments.get('amount', 0)}")
        except AgentTrustError as exc:
            print(f"error: {exc.code} {exc}")
            continue
        print(f"decision:         {result.decision}")
        print(f"reason:           {result.reason_code} — {result.reason}")
        print(f"execution_status: {result.execution_status}")
        if result.approval_id:
            print(f"approval_id:      {result.approval_id}")
        if result.result:
            print(f"result:           {result.result}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
