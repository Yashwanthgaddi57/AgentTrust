"""Typed SDK models."""

from __future__ import annotations

from enum import Enum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class Decision(str, Enum):
    ALLOW = "ALLOW"
    DENY = "DENY"
    REQUIRE_APPROVAL = "REQUIRE_APPROVAL"


class ExecutionStatus(str, Enum):
    NOT_EXECUTED = "NOT_EXECUTED"
    EXECUTED = "EXECUTED"
    FAILED = "FAILED"
    PENDING_APPROVAL = "PENDING_APPROVAL"


class FirewallAction(BaseModel):
    model_config = ConfigDict(extra="allow")

    control: str
    action: str
    reason_code: str
    description: str = ""
    field: str = ""


class DecisionResult(BaseModel):
    """Result of an authorization-only request."""

    model_config = ConfigDict(extra="allow")

    request_id: str
    correlation_id: str = ""
    decision: Decision
    reason_code: str = ""
    reason: str = ""
    policy_version: str | None = None
    policy_version_id: str | None = None
    matched_rule_id: str | None = None
    approval_id: str | None = None
    execution_status: ExecutionStatus = ExecutionStatus.NOT_EXECUTED
    firewall_actions: list[FirewallAction] = Field(default_factory=list)
    latency_ms: int = 0


class ExecutionResult(DecisionResult):
    """Result of an executed tool call."""

    result: Any | None = None
    simulated: bool = False
    executed_at: str | None = None
    error_code: str | None = None
    idempotent_replay: bool = False


class ToolInfo(BaseModel):
    model_config = ConfigDict(extra="allow")

    name: str
    description: str = ""
    action: str = "invoke"
    risk: str = "MEDIUM"
    data_classification: str = "internal"
    input_schema: dict[str, Any] = Field(default_factory=dict)
    required_scopes: list[str] = Field(default_factory=list)

    def to_openai_tool(self) -> dict[str, Any]:
        """Convert to an OpenAI function-tool definition."""
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description or self.name,
                "parameters": self.input_schema or {"type": "object", "properties": {}},
            },
        }
