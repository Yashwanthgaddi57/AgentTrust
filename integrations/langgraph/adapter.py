"""LangGraph / LangChain adapter.

Tools exposed to a LangGraph agent are backed by AgentTrust, so every call goes
through the gateway before execution.
"""

from __future__ import annotations

from agenttrust_sdk import AgentTrust


def build_tools(client: AgentTrust) -> list:
    try:
        from agenttrust_sdk.adapters.langgraph import as_langgraph_tools
    except ImportError as exc:  # pragma: no cover
        raise ImportError("Install langchain-core to use the LangGraph adapter") from exc
    return as_langgraph_tools(client)


__all__ = ["build_tools"]
