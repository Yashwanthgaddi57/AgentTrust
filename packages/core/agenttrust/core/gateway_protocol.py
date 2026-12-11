"""Wire contracts shared by the gateway, control plane, SDKs and CLI."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class AuthorizeRequest(BaseModel):
    tool: str = Field(..., min_length=1, max_length=120)
    action: str = Field(default="invoke", max_length=64)
    resource: str | None = Field(default=None, max_length=500)
    arguments: dict[str, Any] = Field(default_factory=dict)
    idempotency_key: str | None = Field(default=None, max_length=200)
    correlation_id: str | None = Field(default=None, max_length=64)
    requested_amount_cents: int | None = Field(default=None, ge=0)
    currency: str = Field(default="USD", max_length=8)
    approval_token: str | None = None
    context: dict[str, Any] = Field(default_factory=dict)


class ExecuteRequest(AuthorizeRequest):
    """Execution carries the same fields as authorization plus an optional
    single-use approval token."""


class DecisionResponse(BaseModel):
    request_id: str
    correlation_id: str
    decision: str
    reason_code: str
    reason: str
    policy_version: str | None = None
    policy_version_id: str | None = None
    matched_rule_id: str | None = None
    approval_id: str | None = None
    execution_status: str
    firewall_actions: list[dict[str, Any]] = Field(default_factory=list)
    latency_ms: int = 0


class ExecuteResponse(DecisionResponse):
    result: Any | None = None
    simulated: bool = False
    executed_at: str | None = None
    error_code: str | None = None


class ApprovalRecord(BaseModel):
    id: str
    status: str
    tool: str
    action: str
    resource: str
    reason: str
    expires_at: str
    approvals_received: int
    required_approvals: int
    approval_token: str | None = None


class GatewayHealth(BaseModel):
    status: str
    version: str
    database: str
    redis: str
    policy_engine: str
