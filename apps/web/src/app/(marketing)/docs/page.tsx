import type { Metadata } from "next";
import Link from "next/link";

import { CodeBlock } from "@/components/marketing/code-block";
import { PageHero } from "@/components/marketing/page-hero";
import { Section } from "@/components/marketing/section";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Documentation" };

const toc = [
  ["quickstart", "Quick start"],
  ["concepts", "Core concepts"],
  ["agents", "Agents & credentials"],
  ["tools", "Tools"],
  ["policies", "Policies"],
  ["gateway", "Gateway API"],
  ["approvals", "Approvals"],
  ["budgets", "Budgets"],
  ["audit", "Audit"],
  ["sdk", "SDKs & CLI"],
  ["self-hosting", "Self-hosting"],
  ["limits", "Known limitations"],
];

const quickstart = `# 1. Start the stack
docker compose up --build

# 2. Log in to the CLI
agenttrust login --email demo@agenttrust.dev

# 3. Inspect an agent and its credential
agenttrust agents list
agenttrust agents credential <agent_id>

# 4. Call a protected tool through the gateway
agenttrust execute --tool read_product_catalogue \\
  --args '{"query": "widgets"}' --json`;

const policyDoc = `{
  "version": 1,
  "rules": [
    {
      "id": "deny-production-writes",
      "effect": "DENY",
      "priority": 100,
      "reason_code": "PRODUCTION_WRITE_FORBIDDEN",
      "conditions": [
        { "field": "environment.type", "op": "eq", "value": "production" },
        { "field": "tool.action", "op": "in", "value": ["write", "delete", "deploy"] }
      ]
    },
    {
      "id": "allow-read-tools",
      "effect": "ALLOW",
      "priority": 10,
      "conditions": [
        { "field": "tool.action", "op": "eq", "value": "read" }
      ]
    }
  ]
}`;

function DocSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-t pt-8 first:border-t-0 first:pt-0">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <div className="mt-3 space-y-3 text-xs leading-6 text-muted-foreground">{children}</div>
    </section>
  );
}

export default function DocsPage() {
  return (
    <>
      <PageHero
        eyebrow="Documentation"
        title="Everything needed to enforce a tool call."
        description="This documentation describes the behavior implemented in this repository, including the parts that are deliberately limited. Where something is planned rather than built, it says so."
        primary={{ label: "Start Building", href: "/register" }}
        secondary={{ label: "View threat model", href: "/security" }}
      />
      <Section>
        <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-20">
              <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">On this page</p>
              <nav className="mt-3 space-y-1.5">
                {toc.map(([id, label]) => (
                  <a key={id} href={`#${id}`} className="block text-[11px] text-muted-foreground hover:text-foreground">
                    {label}
                  </a>
                ))}
              </nav>
              <Card className="mt-6 p-3">
                <p className="text-[11px] font-medium">Need a reference?</p>
                <p className="mt-1 text-[10.5px] leading-5 text-muted-foreground">
                  Every running service exposes OpenAPI at <code className="font-mono">/docs</code> and{" "}
                  <code className="font-mono">/openapi.json</code>.
                </p>
              </Card>
            </div>
          </aside>

          <div className="min-w-0 space-y-8">
            <DocSection id="quickstart" title="Quick start">
              <p>
                The fastest path is Docker Compose, which starts PostgreSQL, Redis, the control plane, the
                gateway and the web app. For the demo dataset, run the seed script.
              </p>
              <CodeBlock code={quickstart} filename="terminal" language="bash" />
              <p>
                The demo organization is <code className="font-mono text-foreground">agenttrust-demo</code> with
                five agents, seven simulated tools and a published policy bundle. Demo credentials are printed by
                the seed script; change them before exposing anything beyond localhost.
              </p>
            </DocSection>

            <DocSection id="concepts" title="Core concepts">
              <ul className="list-disc space-y-1.5 pl-4">
                <li><strong className="text-foreground">Organization</strong> — tenant boundary. All resources are scoped to it.</li>
                <li><strong className="text-foreground">Project</strong> — groups agents, tools and policies.</li>
                <li><strong className="text-foreground">Environment</strong> — development, staging or production context used by policy.</li>
                <li><strong className="text-foreground">Agent</strong> — an identity with an owner, status and assigned tools.</li>
                <li><strong className="text-foreground">Tool</strong> — a protected capability with a schema, risk level and handler.</li>
                <li><strong className="text-foreground">Policy</strong> — versioned JSON evaluated deterministically per request.</li>
                <li><strong className="text-foreground">Decision</strong> — ALLOW, DENY or REQUIRE_APPROVAL, with a reason code.</li>
                <li><strong className="text-foreground">Execution</strong> — the recorded side effect, only after ALLOW.</li>
              </ul>
            </DocSection>

            <DocSection id="agents" title="Agents & credentials">
              <p>
                Create an agent in a project, assign tools, then issue a credential. The raw token is returned
                once. Store it in a secret manager and inject it into the agent runtime.
              </p>
              <CodeBlock
                language="bash"
                filename="credentials"
                code={`agenttrust agents register --name "Finance Agent" --project <id>
agenttrust agents assign-tool <agent_id> <tool_id>
agenttrust agents credential <agent_id> --ttl 3600

# Revoke immediately
agenttrust agents revoke <agent_id>`}
              />
              <p>
                Credentials are RS256 JWTs. The gateway validates signature, issuer, audience, expiry, token id,
                revocation state and agent status. Revocation is effective on the next request.
              </p>
            </DocSection>

            <DocSection id="tools" title="Tools">
              <p>
                A tool definition includes a JSON Schema for arguments, a risk level, an action classification
                and a handler type. In this release handlers are either synthetic (in-process simulators) or an
                allowlisted HTTP endpoint.
              </p>
              <p>
                Unknown or unassigned tools return a deny decision (<code className="font-mono">TOOL_NOT_ASSIGNED</code>),
                not an error. Invalid arguments return <code className="font-mono">INVALID_ARGUMENTS</code>.
              </p>
            </DocSection>

            <DocSection id="policies" title="Policies">
              <p>
                Rules are evaluated in a fixed order. The first matching deny wins; otherwise the highest-priority
                matching rule determines the effect. If nothing matches, the result is DENY.
              </p>
              <CodeBlock code={policyDoc} filename="policy.json" language="json" />
              <p>
                Supported operators include eq, neq, gt, gte, lt, lte, in, not_in, contains, starts_with, matches,
                exists and is_true. Fields cover agent, tool, environment, resource, params, time and spend.
              </p>
            </DocSection>

            <DocSection id="gateway" title="Gateway API">
              <CodeBlock
                language="http"
                filename="execute"
                code={`POST /api/v1/gateway/execute
Authorization: Bearer <agent credential>
Content-Type: application/json

{
  "tool": "create_purchase_order",
  "arguments": { "amount": 750, "currency": "USD" },
  "idempotency_key": "purchase-001"
}

200 OK
{
  "decision": "REQUIRE_APPROVAL",
  "reason_code": "SPENDING_LIMIT_EXCEEDED",
  "executed": false,
  "approval": { "id": "apr_…", "status": "PENDING" },
  "audit_event_id": "evt_…"
}`}
              />
              <p>
                <code className="font-mono">/authorize</code> returns a decision only. It never executes.{" "}
                <code className="font-mono">/execute</code> revalidates and performs the side effect on ALLOW.
                A 403/401 response means authentication failed; a 200 response with DENY means the request was
                authenticated but not authorized.
              </p>
            </DocSection>

            <DocSection id="approvals" title="Approvals">
              <p>
                A REQUIRE_APPROVAL decision creates a request bound to a SHA-256 digest of the agent, tool,
                resource, arguments and policy version. Approving issues a single-use token bound to that digest.
              </p>
              <ul className="list-disc space-y-1.5 pl-4">
                <li>Tokens are single-use; replay is rejected.</li>
                <li>Changing any argument invalidates the token.</li>
                <li>Expired requests cannot be approved.</li>
                <li>Requesters cannot approve their own request when separation of duties is enabled.</li>
              </ul>
            </DocSection>

            <DocSection id="budgets" title="Budgets">
              <p>
                Budgets store integer minor units (cents). An execution reserves funds transactionally before the
                call and releases or commits afterwards. Concurrent requests cannot both consume the same balance.
                Per-request limits produce DENY with <code className="font-mono">BUDGET_PER_REQUEST_EXCEEDED</code>.
              </p>
            </DocSection>

            <DocSection id="audit" title="Audit">
              <p>
                Each audit event stores a hash of the previous event, forming a chain. Verification recomputes the
                chain and reports the first divergence. This detects tampering only if the verifier holds an
                independent trusted head; a privileged attacker who rewrites every subsequent hash can rebuild the
                chain. The limitation is documented rather than hidden.
              </p>
            </DocSection>

            <DocSection id="sdk" title="SDKs & CLI">
              <p>
                Install from source in this repository. The Python SDK ships sync and async clients plus OpenAI,
                LangGraph and generic adapters. The TypeScript SDK targets Node 18+. The CLI is the same API with
                human-friendly output.
              </p>
              <CodeBlock
                language="bash"
                filename="install"
                code={`pip install -e packages/python-sdk
npm install ./packages/typescript-sdk
pip install -e packages/cli

agenttrust status
agenttrust policies validate --file policy.json
agenttrust test run --suite <suite_id> --json`}
              />
              <p className="text-[11px]">
                Code samples live in <Link href="/developer-sdk" className="text-primary underline-offset-4 hover:underline">Developer SDK</Link>.
              </p>
            </DocSection>

            <DocSection id="self-hosting" title="Self-hosting">
              <p>
                Compose is the supported deployment. Provide a strong <code className="font-mono">SECRET_KEY</code>,{" "}
                <code className="font-mono">JWT_SECRET</code>, database and Redis URLs, and TLS in front of both
                services. Do not reuse the demo credentials.
              </p>
              <p>
                The gateway only needs database and Redis access plus the agent signing key. The control plane
                additionally needs the encryption key for tool credentials.
              </p>
            </DocSection>

            <DocSection id="limits" title="Known limitations">
              <ul className="list-disc space-y-1.5 pl-4">
                <li>Prompt-injection and PII detection are heuristic, not exhaustive.</li>
                <li>No SSO/SAML, SCIM or org-level MFA enforcement yet.</li>
                <li>Webhooks for Slack/email notifications are stubbed, not delivered.</li>
                <li>No Kubernetes manifests or Helm chart.</li>
                <li>Rate limiting falls back to in-process when Redis is unavailable.</li>
                <li>Audit retention is configured but automatic archival is not implemented.</li>
                <li>The project has not been independently audited or certified.</li>
              </ul>
            </DocSection>
          </div>
        </div>
      </Section>
    </>
  );
}
