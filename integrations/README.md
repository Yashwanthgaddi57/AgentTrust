# Integrations

All integrations route tool calls through the AgentTrust enforcement gateway.

| Folder | What it does |
| --- | --- |
| `mcp/` | MCP stdio server exposing only the tools the agent is authorized to use |
| `openai/` | OpenAI function-calling helpers |
| `langgraph/` | LangChain/LangGraph tool wrappers |

## MCP quick start

```bash
pip install -e integrations/mcp

export AGENTTRUST_GATEWAY_URL=http://localhost:8080
export AGENTTRUST_API_KEY=<short-lived agent credential>

agenttrust-mcp
```

The server speaks newline-delimited JSON-RPC 2.0 over stdio and implements
`initialize`, `tools/list`, `tools/call` and `ping`.

Important limitations:

* MCP server descriptions and tool outputs are treated as untrusted data.
* The MCP server does not execute tools itself; it calls the gateway, so the
  same default-deny policy applies.
* Protocol compatibility does not provide security. You must still register the
  MCP server as trusted tooling and keep downstream credentials inside the
  gateway.
