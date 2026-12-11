import type { Metadata } from "next";
import Link from "next/link";
import { GitBranch, Github, GitPullRequest, Scale, Terminal, Users } from "lucide-react";

import { PageHero } from "@/components/marketing/page-hero";
import { CodeBlock } from "@/components/marketing/code-block";
import { Section, SectionHeading } from "@/components/marketing/section";
import { FinalCta } from "@/components/marketing/cta";

export const metadata: Metadata = { title: "Open Source" };

export default function OpenSourcePage() {
  return (
    <>
      <PageHero
        eyebrow="Open Source"
        title="Inspect the enforcement path. Then run it."
        description="AgentTrust is Apache-2.0 licensed. The gateway, policy engine, SDKs, CLI and MCP server are in one repository so the security claims can be checked against the code."
        primary={{ label: "Read the license", href: "https://www.apache.org/licenses/LICENSE-2.0" }}
        secondary={{ label: "Documentation", href: "/docs" }}
      />
      <Section>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border bg-card p-5">
            <Scale className="h-4 w-4 text-primary" />
            <p className="mt-2 text-sm font-semibold">Apache-2.0</p>
            <p className="mt-1.5 text-[11px] leading-6 text-muted-foreground">
              Permissive use, modification and distribution with an explicit patent grant and no warranty. You
              may run it commercially. Attribution requirements apply to redistributed derivative works.
            </p>
          </div>
          <div className="rounded-xl border bg-card p-5">
            <GitBranch className="h-4 w-4 text-primary" />
            <p className="mt-2 text-sm font-semibold">One repository, clear modules</p>
            <p className="mt-1.5 text-[11px] leading-6 text-muted-foreground">
              The control plane, separately deployable gateway, shared core library, Python and TypeScript SDKs,
              CLI, MCP server and web application all live here. No closed-source “enterprise edition” is
              required to enforce a decision.
            </p>
          </div>
        </div>
      </Section>
      <Section className="border-y bg-card/30">
        <SectionHeading eyebrow="Repository" title="Layout." />
        <CodeBlock
          language="text"
          filename="tree"
          code={`agenttrust/
├── apps/
│   ├── control-plane/     FastAPI management API
│   ├── gateway/           FastAPI enforcement service
│   ├── worker/            background jobs
│   └── web/               Next.js dashboard + site
├── packages/
│   ├── core/              models, policy engine, enforcement
│   ├── python-sdk/        agenttrust-sdk
│   ├── typescript-sdk/    @agenttrust/sdk
│   └── cli/               agenttrust CLI
├── integrations/
│   ├── mcp/               MCP stdio server
│   ├── openai/            OpenAI tool adapter
│   └── langgraph/         LangGraph adapter
├── database/              Alembic migrations + seed
├── docs/                  architecture, threat model
└── scripts/               e2e proof + demo helpers`}
        />
      </Section>
      <Section>
        <SectionHeading eyebrow="Contributing" title="What is useful." />
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Github, title: "Policy examples", detail: "Real-world bundles for common agent capabilities." },
            { icon: GitPullRequest, title: "Framework adapters", detail: "Adapters that keep the gateway authoritative." },
            { icon: Terminal, title: "Test cases", detail: "Adversarial cases for the security regression suite." },
            { icon: Users, title: "Documentation", detail: "Clarify limits rather than marketing claims." },
          ].map((item) => (
            <div key={item.title} className="rounded-xl border bg-card p-4">
              <item.icon className="h-4 w-4 text-primary" />
              <p className="mt-2 text-xs font-semibold">{item.title}</p>
              <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{item.detail}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 text-xs leading-6 text-muted-foreground">
          Before contributing, read <Link href="/security" className="text-primary underline-offset-4 hover:underline">Security</Link>{" "}
          and the repository’s CONTRIBUTING.md. Security-sensitive changes require tests that demonstrate the
          denied action never executed.
        </p>
      </Section>
      <FinalCta />
    </>
  );
}
