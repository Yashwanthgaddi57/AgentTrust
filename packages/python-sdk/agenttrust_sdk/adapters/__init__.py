"""Framework adapters.

Every adapter routes tool execution through the AgentTrust gateway. They never
call downstream tools directly, and they never receive downstream credentials.
"""

from agenttrust_sdk.adapters.generic import AgentTrustToolkit
from agenttrust_sdk.adapters.openai import execute_openai_tool_call, openai_tool_definitions

__all__ = ["AgentTrustToolkit", "openai_tool_definitions", "execute_openai_tool_call"]
