import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, FileWarning, Lock, Mail, ShieldCheck } from "lucide-react";

import { PageHero } from "@/components/marketing/page-hero";
import { Section, SectionHeading } from "@/components/marketing/section";

export const metadata: Metadata = { title: "Security" };

const controls = [
  ["Authentication", "Short-lived RS256 agent credentials; user access tokens; password hashing with Argon2 when available."],
  ["Authorization", "Deterministic policy, default deny, deny-overrides, explicit tool allowlists."],
  ["Tenant isolation", "Every query is scoped by the authenticated organization; foreign ids return 404."],
  ["Approvals", "Digest-bound, single-use tokens; argument changes invalidate approval."],
  ["Budgets", "Transactional reservations in integer minor units; per-request limits."],
  ["Data protection", "Tool credentials encrypted at rest with Fernet; tokens stored as hashes."],
  ["Audit", "Hash-chained events with verification; export in CSV and JSON."],
  ["Network", "SSRF allowlists, DNS checks, no redirects; CORS restricted to the configured origin."],
];

const risks = [
  ["Bypass outside the gateway", "A tool that remains directly reachable with its own credentials can be called without a decision. Remove standing credentials and restrict egress."],
  ["Compromised control plane", "An attacker with database and signing-key access can mint valid agent credentials. Protect the keys and audit administrative changes."],
  ["Audit chain limits", "The chain detects edits but not a full rewrite by a privileged attacker. Anchor the head hash externally for stronger evidence."],
  ["Heuristic detection", "Prompt-injection and PII detection have false positives and negatives. They are signals, not guarantees."],
  ["Shared responsibility", "TLS termination, network policy, secret management, backups and host hardening are deployment responsibilities."],
  ["No certification", "This project has not completed SOC 2, ISO 27001 or an independent penetration test. Do not represent it as compliant."],
];

export default function SecurityPage() {
  return (
    <>
      <PageHero
        eyebrow="Security"
        title="What is enforced, what is not, and how to report it."
        description="Security pages are usually marketing. This one is a summary of the threat model in the repository, including the parts AgentTrust does not solve."
        primary={{ label: "Read threat model", href: "/docs" }}
        secondary={{ label: "Contact security", href: "mailto:security@example.com" }}
      />

      <Section>
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-xs leading-6 text-muted-foreground">
          <p className="flex items-center gap-2 font-medium text-foreground">
            <AlertTriangle className="h-4 w-4 text-amber-500" /> Current assurance status
          </p>
          <p className="mt-1.5">
            AgentTrust is an early-stage open-source project. It has automated regression tests for its core
            guarantees, but no third-party audit, certification or bug-bounty program. It should be evaluated by
            your own security team before protecting production systems.
          </p>
        </div>
      </Section>

      <Section className="border-y bg-card/30">
        <SectionHeading eyebrow="Controls" title="Implemented in this repository." />
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          {controls.map(([title, detail]) => (
            <div key={title} className="flex items-start gap-2.5 rounded-lg border bg-card p-3.5">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
              <div>
                <p className="text-xs font-medium">{title}</p>
                <p className="mt-0.5 text-[11px] leading-5 text-muted-foreground">{detail}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section>
        <SectionHeading eyebrow="Residual risk" title="Threats AgentTrust does not eliminate." />
        <div className="mt-6 space-y-2">
          {risks.map(([title, detail]) => (
            <div key={title} className="flex items-start gap-3 rounded-lg border bg-card p-4">
              <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <p className="text-xs font-medium">{title}</p>
                <p className="mt-1 text-[11px] leading-6 text-muted-foreground">{detail}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section className="border-y bg-card/30">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-xl border bg-card p-5">
            <Lock className="h-4 w-4 text-primary" />
            <p className="mt-2 text-sm font-semibold">Reporting a vulnerability</p>
            <p className="mt-1.5 text-[11px] leading-6 text-muted-foreground">
              Email the maintainers privately with reproduction steps and impact. Do not open a public issue for
              an unpatched vulnerability. Replace the placeholder address in this repository’s SECURITY.md before
              publishing a deployment.
            </p>
            <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Mail className="h-3 w-3" /> security@example.com (placeholder)
            </p>
          </div>
          <div className="rounded-xl border bg-card p-5">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <p className="mt-2 text-sm font-semibold">Hardening checklist</p>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-6 text-muted-foreground">
              <li>Rotate every demo credential and secret</li>
              <li>Terminate TLS in front of both services</li>
              <li>Restrict egress so tools are only reachable via the gateway</li>
              <li>Remove standing downstream credentials from agents</li>
              <li>Enable database backups and restore drills</li>
            </ul>
          </div>
          <div className="rounded-xl border bg-card p-5">
            <FileWarning className="h-4 w-4 text-primary" />
            <p className="mt-2 text-sm font-semibold">Supported versions</p>
            <p className="mt-1.5 text-[11px] leading-6 text-muted-foreground">
              Only the latest commit on the main branch receives security fixes. There are no LTS releases yet.
              The project follows coordinated disclosure with a target acknowledgement window, but no guaranteed
              SLA.
            </p>
          </div>
        </div>
      </Section>

      <Section>
        <p className="text-xs leading-6 text-muted-foreground">
          For the full analysis, including trusted components, attacker capabilities and per-threat mitigations,
          see the repository’s <strong className="text-foreground">docs/THREAT_MODEL.md</strong>. For deployment
          hardening see <strong className="text-foreground">docs/DEPLOYMENT.md</strong>. Licensing and warranty
          terms are in <Link href="/terms" className="text-primary underline-offset-4 hover:underline">Terms</Link>.
        </p>
      </Section>
    </>
  );
}
