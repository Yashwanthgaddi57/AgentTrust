"""Synchronous and asynchronous AgentTrust clients.

The SDK only talks to the enforcement gateway. It never executes tools itself
and never receives downstream credentials, so it cannot bypass the gateway's
authorization decisions.

Retry policy:
* ``authorize`` and reads are safe to retry (no side effects).
* ``execute`` is retried only when an ``idempotency_key`` is supplied, because
  the gateway can then return the original result instead of re-executing.
"""

from __future__ import annotations

import json
import time
from typing import Any

import httpx

from agenttrust_sdk.errors import (
    AgentTrustError,
    GatewayUnavailableError,
    error_from_response,
)
from agenttrust_sdk.models import Decision, DecisionResult, ExecutionResult, ToolInfo

DEFAULT_TIMEOUT = 10.0
DEFAULT_MAX_RETRIES = 2


class _BaseClient:
    def __init__(
        self,
        *,
        gateway_url: str,
        api_key: str,
        timeout: float = DEFAULT_TIMEOUT,
        max_retries: int = DEFAULT_MAX_RETRIES,
        verify_tls: bool = True,
        transport: httpx.BaseTransport | None = None,
    ):
        if not gateway_url:
            raise ValueError("gateway_url is required")
        if not api_key:
            raise ValueError("api_key (agent credential) is required")
        self.gateway_url = gateway_url.rstrip("/")
        self.api_key = api_key
        self.timeout = timeout
        self.max_retries = max_retries
        self.verify_tls = verify_tls
        self.transport = transport

    @property
    def _headers(self) -> dict[str, str]:
        return {"authorization": f"Bearer {self.api_key}", "content-type": "application/json"}

    def _backoff(self, attempt: int) -> None:
        time.sleep(min(2.0, 0.2 * (2**attempt)))

    @staticmethod
    def _payload(tool: str, arguments: dict | None, **extra: Any) -> dict[str, Any]:
        body: dict[str, Any] = {"tool": tool, "arguments": arguments or {}}
        for key, value in extra.items():
            if value is not None:
                body[key] = value
        return body

    @staticmethod
    def _raise(status_code: int, body: dict[str, Any]) -> None:
        raise error_from_response(status_code, body)


class AgentTrust(_BaseClient):
    """Synchronous client.

    Example::

        client = AgentTrust(gateway_url="http://localhost:8080", api_key=token)
        result = client.execute(
            tool="create_purchase_order",
            arguments={"amount": 750, "currency": "USD"},
            idempotency_key="purchase-001",
        )
        print(result.decision)  # Decision.REQUIRE_APPROVAL
    """

    def __init__(self, gateway_url: str, api_key: str, **kwargs):
        super().__init__(gateway_url=gateway_url, api_key=api_key, **kwargs)
        self._client = httpx.Client(timeout=self.timeout, verify=self.verify_tls, transport=self.transport)

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "AgentTrust":
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    def _request(self, method: str, path: str, *, json_body: dict | None = None, retryable: bool) -> dict:
        last_error: Exception | None = None
        attempts = self.max_retries + 1 if retryable else 1
        for attempt in range(attempts):
            try:
                response = self._client.request(
                    method, f"{self.gateway_url}{path}", headers=self._headers, json=json_body
                )
            except httpx.HTTPError as exc:
                last_error = GatewayUnavailableError(str(exc))
                if attempt + 1 < attempts:
                    self._backoff(attempt)
                    continue
                raise last_error from exc
            if response.status_code >= 500 and attempt + 1 < attempts:
                self._backoff(attempt)
                continue
            try:
                body = response.json()
            except (json.JSONDecodeError, ValueError):
                body = {"message": response.text[:500]}
            if response.status_code >= 400:
                self._raise(response.status_code, body)
            return body
        raise last_error or GatewayUnavailableError("Gateway request failed")

    def execute(
        self,
        tool: str,
        arguments: dict[str, Any] | None = None,
        *,
        idempotency_key: str | None = None,
        approval_token: str | None = None,
        correlation_id: str | None = None,
        resource: str | None = None,
        action: str | None = None,
        requested_amount_cents: int | None = None,
    ) -> ExecutionResult:
        body = self._payload(
            tool,
            arguments,
            idempotency_key=idempotency_key,
            approval_token=approval_token,
            correlation_id=correlation_id,
            resource=resource,
            action=action,
            requested_amount_cents=requested_amount_cents,
        )
        data = self._request(
            "POST", "/api/v1/gateway/execute", json_body=body, retryable=bool(idempotency_key)
        )
        return ExecutionResult.model_validate(data)

    def authorize(
        self,
        tool: str,
        arguments: dict[str, Any] | None = None,
        *,
        correlation_id: str | None = None,
        resource: str | None = None,
        action: str | None = None,
    ) -> DecisionResult:
        body = self._payload(
            tool, arguments, correlation_id=correlation_id, resource=resource, action=action
        )
        data = self._request("POST", "/api/v1/gateway/authorize", json_body=body, retryable=True)
        return DecisionResult.model_validate(data)

    def tools(self) -> list[ToolInfo]:
        data = self._request("GET", "/api/v1/gateway/tools", retryable=True)
        return [ToolInfo.model_validate(t) for t in data.get("tools", [])]

    def health(self) -> dict[str, Any]:
        return self._request("GET", "/health", retryable=True)

    @staticmethod
    def is_allowed(result: DecisionResult | ExecutionResult) -> bool:
        return result.decision == Decision.ALLOW

    @staticmethod
    def needs_approval(result: DecisionResult | ExecutionResult) -> bool:
        return result.decision == Decision.REQUIRE_APPROVAL


class AsyncAgentTrust(_BaseClient):
    """Async client using ``httpx.AsyncClient``."""

    def __init__(self, gateway_url: str, api_key: str, **kwargs):
        super().__init__(gateway_url=gateway_url, api_key=api_key, **kwargs)
        self._client = httpx.AsyncClient(timeout=self.timeout, verify=self.verify_tls, transport=self.transport)

    async def aclose(self) -> None:
        await self._client.aclose()

    async def __aenter__(self) -> "AsyncAgentTrust":
        return self

    async def __aexit__(self, *exc) -> None:
        await self.aclose()

    async def _request(self, method: str, path: str, *, json_body: dict | None = None, retryable: bool) -> dict:
        import asyncio

        last_error: Exception | None = None
        attempts = self.max_retries + 1 if retryable else 1
        for attempt in range(attempts):
            try:
                response = await self._client.request(
                    method, f"{self.gateway_url}{path}", headers=self._headers, json=json_body
                )
            except httpx.HTTPError as exc:
                last_error = GatewayUnavailableError(str(exc))
                if attempt + 1 < attempts:
                    await asyncio.sleep(min(2.0, 0.2 * (2**attempt)))
                    continue
                raise last_error from exc
            if response.status_code >= 500 and attempt + 1 < attempts:
                await asyncio.sleep(min(2.0, 0.2 * (2**attempt)))
                continue
            try:
                body = response.json()
            except (json.JSONDecodeError, ValueError):
                body = {"message": response.text[:500]}
            if response.status_code >= 400:
                self._raise(response.status_code, body)
            return body
        raise last_error or GatewayUnavailableError("Gateway request failed")

    async def execute(
        self,
        tool: str,
        arguments: dict[str, Any] | None = None,
        *,
        idempotency_key: str | None = None,
        approval_token: str | None = None,
        correlation_id: str | None = None,
        resource: str | None = None,
        action: str | None = None,
        requested_amount_cents: int | None = None,
    ) -> ExecutionResult:
        body = self._payload(
            tool,
            arguments,
            idempotency_key=idempotency_key,
            approval_token=approval_token,
            correlation_id=correlation_id,
            resource=resource,
            action=action,
            requested_amount_cents=requested_amount_cents,
        )
        data = await self._request(
            "POST", "/api/v1/gateway/execute", json_body=body, retryable=bool(idempotency_key)
        )
        return ExecutionResult.model_validate(data)

    async def authorize(
        self,
        tool: str,
        arguments: dict[str, Any] | None = None,
        *,
        correlation_id: str | None = None,
    ) -> DecisionResult:
        body = self._payload(tool, arguments, correlation_id=correlation_id)
        data = await self._request("POST", "/api/v1/gateway/authorize", json_body=body, retryable=True)
        return DecisionResult.model_validate(data)

    async def tools(self) -> list[ToolInfo]:
        data = await self._request("GET", "/api/v1/gateway/tools", retryable=True)
        return [ToolInfo.model_validate(t) for t in data.get("tools", [])]

    async def health(self) -> dict[str, Any]:
        return await self._request("GET", "/health", retryable=True)
