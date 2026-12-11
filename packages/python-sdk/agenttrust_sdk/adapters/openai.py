"""OpenAI function-calling adapter.

The OpenAI model decides *which* tool to call; AgentTrust decides whether the
call is allowed and performs it. Model output is untrusted input.
"""

from __future__ import annotations

import json
from typing import Any

from agenttrust_sdk.client import AgentTrust
from agenttrust_sdk.models import ExecutionResult, ToolInfo


def openai_tool_definitions(tools: list[ToolInfo]) -> list[dict[str, Any]]:
    return [tool.to_openai_tool() for tool in tools]


def execute_openai_tool_call(
    client: AgentTrust,
    tool_call: Any,
    *,
    idempotency_key: str | None = None,
    approval_token: str | None = None,
) -> ExecutionResult:
    """Accept an OpenAI ``tool_call`` object or dict and execute it.

    ``tool_call`` is usually ``response.choices[0].message.tool_calls[0]`` with
    ``.function.name`` and ``.function.arguments`` (a JSON string).
    """
    if isinstance(tool_call, dict):
        function = tool_call.get("function", {})
        name = function.get("name", "")
        raw_arguments = function.get("arguments", "{}")
    else:
        function = getattr(tool_call, "function", None)
        name = getattr(function, "name", "")
        raw_arguments = getattr(function, "arguments", "{}")

    if not name:
        raise ValueError("tool_call does not contain a function name")
    try:
        arguments = json.loads(raw_arguments or "{}")
    except json.JSONDecodeError as exc:
        raise ValueError("tool_call arguments are not valid JSON") from exc
    if not isinstance(arguments, dict):
        raise ValueError("tool_call arguments must be a JSON object")

    return client.execute(
        name, arguments, idempotency_key=idempotency_key, approval_token=approval_token
    )
