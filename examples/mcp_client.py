"""Example: drive the AgentTrust MCP server over stdio.

    export AGENTTRUST_API_KEY=<token>
    python examples/mcp_client.py
"""

from __future__ import annotations

import json
import os
import subprocess
import sys


def main() -> int:
    token = os.getenv("AGENTTRUST_API_KEY", "")
    if not token:
        print("Set AGENTTRUST_API_KEY to a short-lived agent credential.")
        return 2

    env = {
        **os.environ,
        "AGENTTRUST_GATEWAY_URL": os.getenv("AGENTTRUST_GATEWAY_URL", "http://localhost:8080"),
        "AGENTTRUST_API_KEY": token,
    }
    process = subprocess.Popen(
        [sys.executable, "-m", "agenttrust_mcp.server"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        env=env,
    )
    assert process.stdin and process.stdout

    def rpc(payload: dict) -> dict:
        process.stdin.write(json.dumps(payload) + "\n")
        process.stdin.flush()
        line = process.stdout.readline()
        return json.loads(line)

    print("initialize:", json.dumps(rpc({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}}), indent=2))
    tools = rpc({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    print("tools:", [t["name"] for t in tools.get("result", {}).get("tools", [])])

    if tools.get("result", {}).get("tools"):
        name = tools["result"]["tools"][0]["name"]
        result = rpc({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": name, "arguments": {}}})
        print("call result:", json.dumps(result, indent=2))

    process.stdin.close()
    process.terminate()
    return 0


if __name__ == "__main__":
    sys.exit(main())
