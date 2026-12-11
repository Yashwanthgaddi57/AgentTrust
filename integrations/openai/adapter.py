"""OpenAI Agents / function-calling adapter.

Thin wrapper over the Python SDK adapter so the integration can be imported
from the repository without installing the SDK's optional extras.

The model proposes a tool call; AgentTrust authorizes and executes it. Model
output is untrusted and must never be treated as an authorization decision.
"""

from __future__ import annotations

from typing import Any

from agenttrust_sdk import AgentTrust, ExecutionResult, ToolInfo
from agenttrust_sdk.adapters.openai import execute_openai_tool_call, openai_tool_definitions


def build_tools(client: AgentTrust) -> list[dict[str, Any]]:
    return openai_tool_definitions(client.tools())


def handle_tool_call(
    client: AgentTrust,
    tool_call: Any,
    *,
    idempotency_key: str | None = None,
    approval_token: str | None = None,
) -> ExecutionResult:
    return execute_openai_tool_call(
        client, tool_call, idempotency_key=idempotency_key, approval_token=approval_token
    )


__all__ = ["build_tools", "handle_tool_call", "ToolInfo"]
