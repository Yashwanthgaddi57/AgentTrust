import type { Metadata } from "next";
import { Braces, Boxes, Code2, Plug, Server, Terminal, Workflow } from "lucide-react";

import { PageHero } from "@/components/marketing/page-hero";
import { CodeBlock } from "@/components/marketing/code-block";
import { Section, SectionHeading } from "@/components/marketing/section";
import { FinalCta } from "@/components/marketing/cta";

export const metadata: Metadata = { title: "Integrations" };

const mcpConfig = `{
  "mcpServers": {
    "agenttrust": {
      "command": "agenttrust-mcp",
      "env": {
        "AGENTTRUST_GATEWAY_URL": "http://localhost:8080",
        "AGENTTRUST_API_KEY": "<short-lived agent credential>"
      }
    }
  }
}`;

const openai = `from agenttrust_sdk import AgentTrust
from agenttrust_sdk.adapters.openai import (
    openai_tool_definitions,
    execute_openai_tool_call,
)

client = AgentTrust(gateway_url="http://localhost:8080", api_key=token)
tools = openai_tool_definitions(client.tools())

# ... model returns a tool call ...
result = execute_openai_tool_call(client, tool_call)
if result.decision != "ALLOW":
    # The tool was not executed.
    handle(result)`;

export default function IntegrationsPage() {
  const integrations = [
    { icon: Boxes, title: "Model Context Protocol", detail: "Stdio JSON-RPC server implementing initialize, tools/list, tools/call and ping." },
    { icon: Braces, title: "OpenAI tool calling", detail: "Function schema generation and tool-call execution through the gateway." },
    { icon: Workflow, title: "LangGraph / LangChain", detail: "StructuredTool wrappers when langchain-core is installed." },
    { icon: Code2, title: "Generic Python", detail: "AgentTrustToolkit exposes specs and a callable for any runtime." },
    { icon: Code2, title: "Generic TypeScript", detail: "Typed client for Node.js agents and backends." },
    { icon: Terminal, title: "CLI and CI", detail: "Shell-based execution and JSON output for pipelines." },
    { icon: Server, title: "HTTP tools", detail: "Allowlisted outbound destinations with SSRF checks and scoped credentials." },
    { icon: Plug, title: "Webhooks (planned)", detail: "Notification integrations for Slack and email are stubbed in the data model, not live." },
  ];

  return (
    <>
      <PageHero
        eyebrow="Integrations"
        title="Bring the gateway to your agent runtime."
        description="Adapters are deliberately thin. The security decision and the side effect both live in the gateway, so an integration cannot weaken enforcement."
        primary={{ label: "Read integration docs", href: "/docs" }}
        secondary={{ label: "Start Building", href: "/register" }}
      />
      <Section>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {integrations.map((integration) => (
            <div key={integration.title} className="rounded-xl border bg-card p-4">
              <integration.icon className="h-4 w-4 text-primary" />
              <p className="mt-2.5 text-xs font-semibold">{integration.title}</p>
              <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{integration.detail}</p>
            </div>
          ))}
        </div>
      </Section>
      <Section className="border-y bg-card/30">
        <SectionHeading eyebrow="MCP" title="One server, only the tools this agent may use." />
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <CodeBlock code={mcpConfig} filename="mcp.json" language="json" />
          <div className="rounded-xl border bg-card p-5 text-xs leading-6 text-muted-foreground">
            <p className="font-medium text-foreground">Protocol compatibility is not security.</p>
            <p className="mt-2">
              Tool descriptions and tool outputs are untrusted. The MCP server forwards calls to the gateway,
              so the same default-deny policy applies. It does not expose any tool the agent is not assigned.
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-4">
              <li>Newline-delimited JSON-RPC 2.0 over stdio</li>
              <li>Only documented methods are implemented</li>
              <li>Errors are returned as MCP tool errors, not crashes</li>
              <li>Human approval flows produce an approval-required result</li>
            </ul>
          </div>
        </div>
      </Section>
      <Section>
        <SectionHeading eyebrow="OpenAI" title="The model proposes, the gateway disposes." />
        <div className="mt-6 max-w-3xl">
          <CodeBlock code={openai} filename="openai_agent.py" language="python" />
        </div>
      </Section>
      <FinalCta />
    </>
  );
}
