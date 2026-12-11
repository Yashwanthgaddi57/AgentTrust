"""Generic Python tool-calling adapter."""

from __future__ import annotations

from typing import Any, Callable

from agenttrust_sdk.client import AgentTrust
from agenttrust_sdk.models import ExecutionResult, ToolInfo


class AgentTrustToolkit:
    """Expose AgentTrust-authorized tools to any Python agent runtime.

    Example::

        toolkit = AgentTrustToolkit(client)
        toolkit.refresh()
        result = toolkit.call("read_product_catalogue", {})
    """

    def __init__(self, client: AgentTrust):
        self.client = client
        self._tools: dict[str, ToolInfo] = {}

    def refresh(self) -> list[ToolInfo]:
        self._tools = {tool.name: tool for tool in self.client.tools()}
        return list(self._tools.values())

    @property
    def tools(self) -> list[ToolInfo]:
        return list(self._tools.values())

    def tool_specs(self) -> list[dict[str, Any]]:
        return [tool.to_openai_tool() for tool in self._tools.values()]

    def callable(self, name: str) -> Callable[..., ExecutionResult]:
        def _call(**arguments: Any) -> ExecutionResult:
            return self.client.execute(name, arguments)

        return _call

    def call(
        self, name: str, arguments: dict[str, Any], *, idempotency_key: str | None = None
    ) -> ExecutionResult:
        return self.client.execute(name, arguments, idempotency_key=idempotency_key)
