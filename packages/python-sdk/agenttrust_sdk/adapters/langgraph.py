"""LangGraph / LangChain tool adapter.

LangChain is an optional dependency. Import errors are surfaced with an
installation hint instead of failing at module import time.
"""

from __future__ import annotations

from typing import Any

from agenttrust_sdk.client import AgentTrust
from agenttrust_sdk.models import ToolInfo


def as_langchain_tool(client: AgentTrust, tool: ToolInfo):
    """Wrap a single AgentTrust tool as a LangChain ``StructuredTool``."""
    try:
        from langchain_core.tools import StructuredTool
    except ImportError as exc:  # pragma: no cover - optional dependency
        raise ImportError(
            "langchain-core is required for the LangGraph adapter: pip install langchain-core"
        ) from exc

    def _run(**kwargs: Any) -> str:
        result = client.execute(tool.name, kwargs)
        return result.model_dump_json()

    return StructuredTool.from_function(
        func=_run,
        name=tool.name,
        description=tool.description or tool.name,
    )


def as_langgraph_tools(client: AgentTrust) -> list:
    return [as_langchain_tool(client, tool) for tool in client.tools()]
