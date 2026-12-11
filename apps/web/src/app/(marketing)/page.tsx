import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  Bell,
  Boxes,
  BrainCircuit,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  Code2,
  Database,
  FileKey2,
  Fingerprint,
  Gauge,
  Github,
  GitBranch,
  KeyRound,
  Layers,
  Lock,
  Network,
  ScrollText,
  ServerCog,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  TestTube2,
  Users,
  Wallet,
  Workflow,
  XCircle,
} from "lucide-react";

import { ArchitectureDiagram } from "@/components/marketing/architecture";
import { CodeBlock } from "@/components/marketing/code-block";
import { FinalCta } from "@/components/marketing/cta";
import { Faq } from "@/components/marketing/faq";
import { SecurityPlayground } from "@/components/marketing/playground";
import { PricingCards, PricingNote } from "@/components/marketing/pricing-cards";
import { FeatureCard, Section, SectionHeading } from "@/components/marketing/section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const pythonExample = `from agenttrust_sdk import AgentTrust

client = AgentTrust(
    gateway_url="http://localhost:8080",
    api_key="YOUR_AGENT_TOKEN",
)

result = client.execute(
    tool="create_purchase_order",
    arguments={"amount": 750, "currency": "USD"},
    idempotency_key="purchase-001",
)

print(result.decision)        # REQUIRE_APPROVAL
print(result.execution_status) # PENDING_APPROVAL
print(result.approval_id)      # review in the dashboard`;

const typescriptExample = `import { AgentTrust } from "@agenttrust/sdk";

const client = new AgentTrust({
  gatewayUrl: "http://localhost:8080",
  apiKey: process.env.AGENTTRUST_API_KEY!,
});

const result = await client.execute({
  tool: "send_simulated_email",
  arguments: {
    recipient: "example@example.com",
    subject: "Demo",
  },
});

console.log(result.decision); // "REQUIRE_APPROVAL" | "ALLOW" | "DENY"`;

const policyExample = `{
  "id": "approval-high-value-purchase",
  "effect": "REQUIRE_APPROVAL",
  "priority": 80,
  "reason_code": "SPENDING_LIMIT_EXCEEDED",
  "description": "Purchases above $500 require a human approver.",
  "conditions": [
    { "field": "tool.name", "op": "eq", "value": "create_purchase_order" },
    { "field": "params.amount", "op": "gt", "value": 500 }
  ]
}`;

const risks = [
  {
    icon: Database,
    title: "Unbounded data access",
    detail: "An agent with a database credential can read or delete anything that credential can see.",
  },
  {
    icon: MailIcon,
    title: "Irreversible external actions",
    detail: "Emails, payments and API writes cannot be un-sent once a model decides to act.",
  },
  {
    icon: Workflow,
    title: "Multi-step compounding",
    detail: "Each step looks reasonable; the chain is not. Audit trails are needed to reconstruct intent.",
  },
  {
    icon: BrainCircuit,
    title: "Prompt injection",
    detail: "Tool output can carry instructions. Model behavior is not a security boundary.",
  },
  {
    icon: Building2,
    title: "Cross-tenant leakage",
    detail: "One mis-scoped query can expose another organization's records to an agent.",
  },
  {
    icon: Wallet,
    title: "Uncontrolled spending",
    detail: "Concurrent tool calls can exceed a budget unless reservations are transactional.",
  },
];

function MailIcon(props: React.ComponentProps<typeof Bell>) {
  return <Bell {...props} />;
}

const modules = [
  { icon: Network, name: "AgentGateway", detail: "Runtime enforcement before execution" },
  { icon: Fingerprint, name: "AgentIdentity", detail: "Machine identity and short-lived credentials" },
  { icon: Layers, name: "AgentPolicy", detail: "Deterministic contextual authorization" },
  { icon: ShieldAlert, name: "AgentFirewall", detail: "Secrets, PII, SSRF and injection signals" },
  { icon: ClipboardCheck, name: "AgentApproval", detail: "Human-in-the-loop, digest-bound decisions" },
  { icon: ScrollText, name: "AgentLedger", detail: "Hash-chained, exportable audit trail" },
  { icon: TestTube2, name: "AgentTest", detail: "Security regression suites" },
  { icon: Activity, name: "AgentObserve", detail: "Metrics, latency and trace exploration" },
  { icon: Wallet, name: "AgentBudget", detail: "Transactional spending authorization" },
  { icon: Boxes, name: "AgentRegistry", detail: "Tool and capability registry" },
  { icon: Code2, name: "AgentSDK", detail: "Python, TypeScript and MCP adapters" },
  { icon: Cloud, name: "AgentCloud", detail: "Hosted control plane (self-host first)" },
];

const frameworks = ["OpenAI", "LangGraph", "Model Context Protocol", "Python", "TypeScript", "Generic tool calling"];

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden border-b">
        <div className="pointer-events-none absolute inset-0 grid-background opacity-70" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-gradient-to-b from-primary/10 via-transparent to-transparent" />
        <div className="pointer-events-none absolute -right-32 top-10 h-80 w-80 rounded-full bg-primary/10 blur-3xl" />
        <div className="container relative py-16 sm:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-[11px] text-muted-foreground">
                <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-emerald-500" />
                Open-source enforcement layer for AI agents
              </div>
              <h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
                Your AI Agents Can Act.
                <span className="block text-primary">Make Sure They Act Safely.</span>
              </h1>
              <p className="mt-5 max-w-xl text-sm leading-7 text-muted-foreground sm:text-base">
                AgentTrust provides identity, runtime authorization, security policies, human approvals and
                auditability for autonomous AI systems.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button asChild size="lg">
                  <Link href="/register">
                    Start Building
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/docs">Explore Documentation</Link>
                </Button>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Default-deny
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Deny overrides allow
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Framework-independent
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Self-hostable
                </span>
              </div>
            </div>

            {/* Decision terminal */}
            <div className="relative">
              <div className="overflow-hidden rounded-2xl border bg-[#070c17] text-slate-200 shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
                  </div>
                  <span className="font-mono text-[10px] text-slate-400">gateway · decision</span>
                </div>
                <div className="space-y-3 p-5 font-mono text-[11.5px] leading-6">
                  <p className="text-slate-400">
                    POST <span className="text-slate-200">/api/v1/gateway/execute</span>
                  </p>
                  <p className="rounded-md border border-white/10 bg-white/[0.03] p-3 text-slate-300">
                    {`{ "tool": "create_purchase_order",`}
                    <br />
                    {`  "arguments": { "amount": 750, "currency": "USD" } }`}
                  </p>
                  <div className="rounded-md border border-amber-400/30 bg-amber-400/10 p-3">
                    <p className="flex items-center gap-2 text-amber-300">
                      <ShieldAlert className="h-3.5 w-3.5" /> REQUIRE_APPROVAL
                    </p>
                    <p className="mt-1 text-slate-300">SPENDING_LIMIT_EXCEEDED</p>
                    <p className="text-slate-400">policy: finance@1.0.0 · rule: approval-high-value-purchase</p>
                  </div>
                  <div className="rounded-md border border-white/10 bg-white/[0.03] p-3 text-slate-400">
                    <p className="flex items-center gap-2">
                      <XCircle className="h-3.5 w-3.5 text-red-400" /> execution_status: PENDING_APPROVAL
                    </p>
                    <p>tool_invoked: false</p>
                    <p>approval_id: apr_8f1c…</p>
                    <p>audit_event: recorded</p>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    The denied action never reached the protected tool.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Playground */}
      <Section id="playground">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            eyebrow="Try it"
            title="Ask the engine, not a model."
            description="This playground calls the same deterministic evaluator the gateway uses. Choose an agent, a tool and an amount; the decision comes back with the exact rule and policy version."
          />
          <Badge variant="secondary" className="w-fit">
            No sign-up required
          </Badge>
        </div>
        <SecurityPlayground />
      </Section>

      {/* Risk explanation */}
      <Section className="border-y bg-card/30">
        <SectionHeading
          eyebrow="Why this exists"
          title="Authentication tells you who is calling. It does not tell you whether this action is safe."
          description="Agents now hold real capabilities. The missing control is contextual authorization at the moment of action — with a deterministic decision and an audit trail."
        />
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {risks.map((risk) => (
            <FeatureCard key={risk.title} icon={<risk.icon className="h-4 w-4" />} title={risk.title} description={risk.detail} />
          ))}
        </div>
      </Section>

      {/* Architecture */}
      <Section id="architecture">
        <SectionHeading
          eyebrow="Enforcement path"
          title="Every protected action crosses one deterministic boundary."
          description="The agent authenticates, the gateway decides, and only then does an executor run with scoped downstream credentials. Agents never receive those credentials."
        />
        <div className="mt-8">
          <ArchitectureDiagram />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border bg-card p-3 text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground">Authorization latency</span> is measured separately
            from tool execution. Both are recorded per request.
          </div>
          <div className="rounded-lg border bg-card p-3 text-[11px] text-muted-foreground">
            Authorization failure is <span className="font-medium text-foreground">fail-closed</span>: if the
            engine cannot decide, the action does not run.
          </div>
          <div className="rounded-lg border bg-card p-3 text-[11px] text-muted-foreground">
            Policy bundles are versioned. Every decision records the exact version that produced it.
          </div>
        </div>
      </Section>

      {/* Capabilities */}
      <Section className="border-y bg-card/30" id="capabilities">
        <SectionHeading
          eyebrow="Platform"
          title="Twelve modules, one control plane."
          description="Logical product modules, not unnecessary microservices. The core runs as a modular monolith with a separately deployable enforcement gateway."
        />
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((module) => (
            <div key={module.name} className="flex items-start gap-3 rounded-xl border bg-card p-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <module.icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold">{module.name}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{module.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* Developer examples */}
      <Section id="developers">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <SectionHeading
              eyebrow="Developer experience"
              title="Three lines to route a tool call through the gateway."
              description="The SDK only talks to the gateway. It cannot execute tools itself, and it never sees downstream credentials."
            />
            <ul className="mt-6 space-y-3 text-xs text-muted-foreground">
              {[
                "Typed decisions: ALLOW, DENY, REQUIRE_APPROVAL",
                "Safe retries only with an idempotency key",
                "Single-use approval tokens bound to the request digest",
                "Adapters for OpenAI tool calling, LangGraph and MCP",
                "CLI with JSON output for CI pipelines",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <BadgeCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-6 flex gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/developer-sdk">SDK reference</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/docs">Quick start</Link>
              </Button>
            </div>
          </div>
          <div className="space-y-4">
            <CodeBlock code={pythonExample} filename="finance_agent.py" />
            <div className="grid gap-4 sm:grid-cols-2">
              <CodeBlock code={typescriptExample} filename="agent.ts" language="typescript" />
              <CodeBlock code={policyExample} filename="policy.json" language="json" />
            </div>
          </div>
        </div>
      </Section>

      {/* Frameworks */}
      <Section className="border-y bg-card/30">
        <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
          <SectionHeading
            eyebrow="Integrations"
            title="Bring your own agent runtime."
            description="AgentTrust is framework-independent by design. The adapter layer is thin because the gateway owns the security decision."
          />
          <div className="flex flex-wrap gap-2">
            {frameworks.map((framework) => (
              <span key={framework} className="rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground">
                {framework}
              </span>
            ))}
          </div>
        </div>
      </Section>

      {/* Security architecture */}
      <Section id="security">
        <SectionHeading
          eyebrow="Security architecture"
          title="Controls that are enforced, not described."
          description="These are properties of the running system. Each one maps to code and to a regression test."
        />
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: Shield, title: "Default deny", detail: "No matching rule means DENY. An empty policy denies everything." },
            { icon: Lock, title: "Deny overrides", detail: "A matching deny rule wins over any allow rule, regardless of priority." },
            { icon: KeyRound, title: "Short-lived credentials", detail: "Agent credentials are RS256 tokens with issuer, audience and revocation checks." },
            { icon: ServerCog, title: "Scoped downstream access", detail: "Tools are proxied with credentials held by the gateway, never by the agent." },
            { icon: Building2, title: "Tenant isolation", detail: "Every query is scoped by authenticated membership; foreign ids are rejected." },
            { icon: ScrollText, title: "Hash-chained audit", detail: "Each event links to the previous one. Verification recomputes the chain." },
          ].map((control) => (
            <FeatureCard key={control.title} icon={<control.icon className="h-4 w-4" />} title={control.title} description={control.detail} />
          ))}
        </div>
        <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-[11px] leading-6 text-muted-foreground">
          <span className="font-medium text-foreground">What it cannot protect:</span> actions that bypass the
          gateway — a tool that remains directly reachable with its own credentials, or an agent running on a
          host with unrestricted network access. The threat model documents the trusted computing boundary and
          the residual risks. AgentTrust is not certified or independently audited.
        </div>
      </Section>

      {/* Deployment */}
      <Section className="border-y bg-card/30">
        <SectionHeading eyebrow="Deployment" title="Self-hosted is a first-class option." />
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            {
              icon: Terminal,
              title: "Local Docker Compose",
              detail: "Web app, control plane, gateway, PostgreSQL, Redis and the worker with health checks.",
              command: "docker compose up --build",
            },
            {
              icon: Cloud,
              title: "Managed control plane",
              detail: "Run the gateway next to your workloads and use a hosted control plane for identity and policy.",
              command: "agenttrust init --control-plane https://…",
            },
            {
              icon: GitBranch,
              title: "Kubernetes (planned)",
              detail: "Manifests and Helm charts are not part of this release. Compose is the supported path today.",
              command: "not yet available",
            },
          ].map((option) => (
            <div key={option.title} className="rounded-xl border bg-card p-5">
              <option.icon className="h-4 w-4 text-primary" />
              <p className="mt-3 text-sm font-semibold">{option.title}</p>
              <p className="mt-1 text-xs leading-6 text-muted-foreground">{option.detail}</p>
              <code className="mt-3 block rounded-md bg-muted px-2 py-1.5 font-mono text-[10.5px] text-muted-foreground">
                {option.command}
              </code>
            </div>
          ))}
        </div>
      </Section>

      {/* Pricing */}
      <Section id="pricing">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading eyebrow="Pricing" title="Start free. Upgrade when you need governance." />
          <Button asChild variant="ghost" size="sm">
            <Link href="/pricing">
              Full comparison <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
        <PricingCards compact />
        <PricingNote />
      </Section>

      {/* FAQ */}
      <Section className="border-y bg-card/30" id="faq">
        <SectionHeading eyebrow="FAQ" title="Honest answers." />
        <div className="mt-6">
          <Faq />
        </div>
      </Section>

      {/* Community */}
      <Section>
        <div className="grid gap-6 rounded-2xl border bg-card p-6 sm:p-8 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Developer community</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight">Build in the open.</h2>
            <p className="mt-2 max-w-xl text-xs leading-6 text-muted-foreground">
              The source is Apache-2.0 licensed. Issues, policy examples and framework adapters are welcome.
              There is no fabricated adoption metric here — it is a new project and you can inspect every line.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <Link href="/open-source">
                  <Github className="h-3.5 w-3.5" /> Repository & license
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/docs">Documentation</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/changelog">Changelog</Link>
              </Button>
            </div>
          </div>
          <div className="grid gap-2 text-xs">
            {[
              { icon: ShieldCheck, label: "Deterministic decisions", value: "no LLM in the loop" },
              { icon: Gauge, label: "Separate latency", value: "authz vs execution" },
              { icon: FileKey2, label: "Verifiable audit", value: "hash-chained events" },
              { icon: Users, label: "Multi-tenant", value: "org-scoped by default" },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between rounded-lg border bg-background px-3 py-2">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <item.icon className="h-3.5 w-3.5 text-primary" />
                  {item.label}
                </span>
                <span className="font-mono text-[10px]">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </Section>

      <FinalCta />
    </>
  );
}
