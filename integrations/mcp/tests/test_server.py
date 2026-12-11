from __future__ import annotations

from agenttrust_mcp.server import MCPServer


class FakeClient:
    def list_tools(self):
        return [
            {
                "name": "read_product_catalogue",
                "description": "Read catalogue",
                "inputSchema": {"type": "object", "properties": {}},
            }
        ]

    def call_tool(self, name, arguments):
        if name == "read_product_catalogue":
            return {"content": [{"type": "text", "text": "{}"}], "isError": False}
        return {"content": [{"type": "text", "text": '{"decision":"DENY"}'}], "isError": True}


def test_initialize():
    server = MCPServer(FakeClient())
    response = server.handle({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}})
    assert response["result"]["protocolVersion"] == "2025-06-18"
    assert response["result"]["capabilities"]["tools"] is not None


def test_tools_list():
    server = MCPServer(FakeClient())
    response = server.handle({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    assert response["result"]["tools"][0]["name"] == "read_product_catalogue"


def test_tools_call_denied_is_error():
    server = MCPServer(FakeClient())
    response = server.handle(
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "blocked", "arguments": {}}}
    )
    assert response["result"]["isError"] is True


def test_unknown_method():
    server = MCPServer(FakeClient())
    response = server.handle({"jsonrpc": "2.0", "id": 4, "method": "nope"})
    assert response["error"]["code"] == -32601
