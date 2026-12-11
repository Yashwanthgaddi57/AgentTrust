import type { Metadata } from "next";
import { Braces, Boxes, Code2, Command, FileJson, Package, Terminal, Type } from "lucide-react";

import { ProductPage } from "@/components/marketing/product-page";

export const metadata: Metadata = { title: "Developer SDK" };

const code = `# Python
from agenttrust_sdk import AgentTrust

client = AgentTrust(gateway_url="http://localhost:8080", api_key=token)
result = client.execute(
    tool="create_purchase_order",
    arguments={"amount": 750, "currency": "USD"},
    idempotency_key="purchase-001",
)
print(result.decision, result.execution_status)

# TypeScript
# const result = await client.execute({
#   tool: "create_purchase_order",
#   arguments: { amount: 750, currency: "USD" },
# });

# CLI
# agenttrust execute --tool create_purchase_order --args '{"amount":750}' --json`;

export default function DeveloperSdkPage() {
  return (
    <ProductPage
      eyebrow="Developer SDK"
      title="A thin client for a strict boundary."
      description="The SDK only calls the gateway. It cannot execute tools, hold downstream credentials or override a decision. Typed results make DENY and REQUIRE_APPROVAL explicit states in your agent loop."
      features={[
        { icon: Package, title: "agenttrust-sdk (Python)", detail: "Sync and async clients, typed Pydantic models, safe retries and framework adapters." },
        { icon: Type, title: "@agenttrust/sdk (TypeScript)", detail: "Node 18+ client with typed requests, timeouts and idempotency-aware retries." },
        { icon: Terminal, title: "agenttrust CLI", detail: "Login, register agents and tools, validate policies, execute calls and run test suites." },
        { icon: Boxes, title: "MCP server", detail: "Expose only the tools the agent may use, with every call proxied through the gateway." },
        { icon: Braces, title: "OpenAI adapter", detail: "Convert tools to function schemas and execute model tool calls through AgentTrust." },
        { icon: Code2, title: "LangGraph adapter", detail: "Wrap AgentTrust tools as LangChain tools for graph-based agents." },
      ]}
      bullets={[
        "Decisions are data, not exceptions: ALLOW, DENY, REQUIRE_APPROVAL",
        "Transport and authentication failures do throw",
        "Execute retries require an idempotency key",
        "CLI stores tokens in the OS keyring when available",
        "JSON output for CI automation",
      ]}
      code={{ code, filename: "quickstart.py", language: "python" }}
      sections={[
        { title: "Package names are provisional", detail: "agenttrust-sdk and @agenttrust/sdk have not been published to public registries. Verify availability before publishing; this repository installs them from source." },
        { title: "Do not ship credentials to browsers", detail: "Agent credentials are privileged. Use the TypeScript SDK server-side. Never embed a token in a public web application." },
        { title: "Framework compatibility", detail: "OpenAI, LangGraph, MCP and generic Python/TypeScript calling are implemented. Other frameworks are not claimed until tested." },
        { title: "Retries", detail: "authorize and read calls retry on transport errors. execute retries only with an idempotency key so the gateway can return the original result." },
      ]}
      note="The SDK does not implement a fallback execution path. If the gateway is unavailable, the protected tool is not called."
    />
  );
}
