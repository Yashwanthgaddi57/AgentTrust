from __future__ import annotations

import json

import httpx
import pytest

from agenttrust_sdk import (
    AgentTrust,
    AuthenticationError,
    Decision,
    GatewayUnavailableError,
)
from agenttrust_sdk.adapters.openai import execute_openai_tool_call


def _mock(handler):
    return httpx.MockTransport(handler)


def _execute_body(**overrides):
    body = {
        "request_id": "req_1",
        "correlation_id": "cor_1",
        "decision": "ALLOW",
        "reason_code": "PURCHASE_WITHIN_LIMIT",
        "reason": "ok",
        "policy_version": "finance@1.0.0",
        "execution_status": "EXECUTED",
        "latency_ms": 3,
        "result": {"simulated": True, "order_id": "po_1"},
        "simulated": True,
    }
    body.update(overrides)
    return body


def test_execute_allowed():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer tok"
        return httpx.Response(200, json=_execute_body())

    client = AgentTrust("http://gw", "tok", transport=_mock(handler), max_retries=0)
    result = client.execute("create_purchase_order", {"amount": 10})
    assert result.decision == Decision.ALLOW
    assert result.simulated is True
    assert result.result["order_id"] == "po_1"


def test_deny_is_returned_not_raised():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=_execute_body(decision="DENY", reason_code="DEFAULT_DENY", result=None))

    client = AgentTrust("http://gw", "tok", transport=_mock(handler), max_retries=0)
    result = client.execute("export_synthetic_records", {})
    assert result.decision == Decision.DENY
    assert result.result is None


def test_401_raises_authentication_error():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"code": "CREDENTIAL_REVOKED", "message": "revoked"})

    client = AgentTrust("http://gw", "tok", transport=_mock(handler), max_retries=0)
    with pytest.raises(AuthenticationError):
        client.execute("read_product_catalogue", {})


def test_execute_without_idempotency_is_not_retried():
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(500, json={"code": "INTERNAL_ERROR", "message": "boom"})

    client = AgentTrust("http://gw", "tok", transport=_mock(handler), max_retries=2)
    with pytest.raises(GatewayUnavailableError):
        client.execute("read_product_catalogue", {})
    assert calls["n"] == 1


def test_execute_with_idempotency_is_retried():
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(500, json={"code": "INTERNAL_ERROR", "message": "boom"})
        return httpx.Response(200, json=_execute_body())

    client = AgentTrust("http://gw", "tok", transport=_mock(handler), max_retries=2)
    result = client.execute("read_product_catalogue", {}, idempotency_key="k1")
    assert result.decision == Decision.ALLOW
    assert calls["n"] == 2


def test_openai_adapter_parses_tool_call():
    def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        assert payload["tool"] == "send_simulated_email"
        assert payload["arguments"]["recipient"] == "x@example.com"
        return httpx.Response(200, json=_execute_body(decision="REQUIRE_APPROVAL", execution_status="PENDING_APPROVAL"))

    client = AgentTrust("http://gw", "tok", transport=_mock(handler), max_retries=0)
    tool_call = {
        "function": {
            "name": "send_simulated_email",
            "arguments": json.dumps({"recipient": "x@example.com", "subject": "Hi"}),
        }
    }
    result = execute_openai_tool_call(client, tool_call)
    assert result.decision == Decision.REQUIRE_APPROVAL
