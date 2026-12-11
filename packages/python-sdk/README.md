# agenttrust-sdk (Python)

Official Python SDK for **AgentTrust** — runtime authorization for AI agent tool
calls.

The SDK only talks to the enforcement gateway. It does not execute tools itself
and never receives downstream credentials, so it cannot bypass a decision.

## Install

```bash
pip install ./packages/python-sdk
```

## Quick start

```python
from agenttrust_sdk import AgentTrust

client = AgentTrust(
    gateway_url="http://localhost:8080",
    api_key="YOUR_AGENT_TOKEN",  # short-lived credential from the control plane
)

result = client.execute(
    tool="create_purchase_order",
    arguments={"amount": 750, "currency": "USD"},
    idempotency_key="purchase-001",
)

print(result.decision)          # Decision.REQUIRE_APPROVAL | ALLOW | DENY
print(result.reason_code)       # SPENDING_LIMIT_EXCEEDED
print(result.approval_id)       # approval request to review in the dashboard
print(result.result)            # tool output (only present when executed)
```

Retry an approved request with the single-use approval token issued by the
control plane after a human approves:

```python
result = client.execute(
    tool="create_purchase_order",
    arguments={"amount": 750, "currency": "USD"},
    approval_token=approval_token,
)
```

## Async

```python
from agenttrust_sdk import AsyncAgentTrust

async with AsyncAgentTrust(gateway_url="http://localhost:8080", api_key=token) as client:
    result = await client.execute("read_product_catalogue", {})
```

## Framework adapters

```python
from agenttrust_sdk.adapters import AgentTrustToolkit, openai_tool_definitions, execute_openai_tool_call
from agenttrust_sdk.adapters.langgraph import as_langgraph_tools
```

`openai_tool_definitions(client.tools())` produces OpenAI function schemas.
`execute_openai_tool_call(client, tool_call)` executes a model's tool call
through AgentTrust. `as_langgraph_tools(client)` wraps tools for LangChain.

## Security notes

* Never embed an agent credential in a browser or a public repository.
* Always give `execute` an `idempotency_key` when retrying is possible.
* A `DENY` or `REQUIRE_APPROVAL` result means the tool was **not** executed.
* The SDK cannot grant permissions: decisions come from the gateway policy engine.

## Tests

```bash
pytest packages/python-sdk/tests -q
```
