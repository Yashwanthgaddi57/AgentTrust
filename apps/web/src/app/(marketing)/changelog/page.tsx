import type { Metadata } from "next";

import { PageHero } from "@/components/marketing/page-hero";
import { Section } from "@/components/marketing/section";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Changelog" };

const releases = [
  {
    version: "0.1.0",
    date: "2026-12-04",
    tag: "Initial release",
    sections: [
      {
        title: "Enforcement",
        items: [
          "Separate FastAPI gateway with authorize and execute endpoints",
          "Default-deny deterministic policy engine with deny-overrides",
          "Tool allowlists, JSON Schema validation and risk classification",
          "Secrets, PII, SSRF and prompt-injection signals with configurable actions",
          "Idempotency keys, per-agent rate limits and circuit breakers",
          "Transactional budget reservations in integer minor units",
        ],
      },
      {
        title: "Identity & approvals",
        items: [
          "Short-lived RS256 agent credentials with JWKS and immediate revocation",
          "Digest-bound, single-use approval tokens",
          "Revalidation at execution time",
          "Separation of duties for approvers",
        ],
      },
      {
        title: "Audit & operations",
        items: [
          "Hash-chained audit events with integrity verification",
          "Incidents, alerts and credential-expiry notifications",
          "Usage analytics with observed latency percentiles",
          "Security regression suite with per-case results",
        ],
      },
      {
        title: "Developers",
        items: [
          "Python SDK with sync/async clients and OpenAI, LangGraph, generic adapters",
          "TypeScript SDK for Node 18+",
          "agenttrust CLI for login, agents, tools, policies, execute, approvals, audit and tests",
          "MCP stdio server and client",
          "Next.js dashboard and public security playground",
        ],
      },
    ],
  },
];

export default function ChangelogPage() {
  return (
    <>
      <PageHero
        eyebrow="Changelog"
        title="Every change, dated."
        description="This release is the first. The changelog records shipped behavior only; planned work lives in the documentation and is labelled as planned."
      />
      <Section>
        <div className="space-y-10">
          {releases.map((release) => (
            <div key={release.version} className="relative border-l pl-6">
              <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight">v{release.version}</h2>
                <Badge variant="secondary">{release.tag}</Badge>
                <span className="font-mono text-[10px] text-muted-foreground">{release.date}</span>
              </div>
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                {release.sections.map((section) => (
                  <div key={section.title}>
                    <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      {section.title}
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {section.items.map((item) => (
                        <li key={item} className="flex gap-2 text-[11px] leading-5 text-muted-foreground">
                          <span className="text-primary">+</span>
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-10 rounded-xl border border-dashed p-4 text-[11px] leading-6 text-muted-foreground">
          <span className="font-medium text-foreground">Not in this release:</span> SSO/SAML, SCIM, live Slack
          or email webhook delivery, Kubernetes manifests, cold-storage audit archival, and a hosted multi-region
          control plane. These are documented as planned rather than listed as shipped.
        </div>
      </Section>
    </>
  );
}
