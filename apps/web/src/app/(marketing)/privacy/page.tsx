import type { Metadata } from "next";

import { PageHero } from "@/components/marketing/page-hero";
import { Section } from "@/components/marketing/section";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <>
      <PageHero
        eyebrow="Legal"
        title="Privacy Policy"
        description="A plain-language description of what this software processes. This is a template for a self-hosted deployment, not legal advice, and it must be reviewed by counsel before commercial use."
      />
      <Section>
        <div className="max-w-3xl space-y-6 text-xs leading-7 text-muted-foreground">
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-4">
            <p className="font-medium text-foreground">Template notice</p>
            <p className="mt-1">
              The operator of this deployment is the data controller. The project maintainers do not receive data
              from self-hosted instances unless telemetry is explicitly enabled. No telemetry is enabled by
              default in this release.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">What is stored</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Account data: name, email address, hashed password and organization membership.</li>
              <li>Agent data: agent names, owners, credentials as hashes, scopes and status.</li>
              <li>Authorization data: tool requests, parameters (redacted where configured), decisions and reason codes.</li>
              <li>Execution data: status, latency, usage and error summaries.</li>
              <li>Audit data: hash-chained events, actor identity and timestamps.</li>
              <li>Technical logs: request ids, status codes and timing. Secrets and full payloads are not logged.</li>
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Why it is stored</h2>
            <p className="mt-2">
              To authenticate users, enforce authorization, operate budgets, present approvals, investigate
              security events and satisfy the operator&apos;s audit obligations. The legal basis is determined by
              the operator, not by this template.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Retention</h2>
            <p className="mt-2">
              Retention is configured per plan (7, 90, 365 days or custom). Automatic archival and deletion jobs
              are not implemented in this release; operators must schedule them.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Sharing</h2>
            <p className="mt-2">
              This software does not send data to third parties by default. Optional integrations (for example
              an email or chat provider) transmit only what the operator configures. Billing runs in sandbox mode
              and no card data is processed.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Your rights</h2>
            <p className="mt-2">
              Contact the operator of this deployment to request access, correction, export or deletion. The
              backend provides organization and audit export endpoints; account deletion tooling is not included
              in this release.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Security</h2>
            <p className="mt-2">
              Passwords are hashed, credentials are stored as hashes, tool secrets are encrypted at rest and
              access is scoped per organization. No system is perfectly secure; see the Security page for the
              threat model and residual risks.
            </p>
          </div>
          <p className="border-t pt-4 text-[11px]">
            Last updated 2026-12-04. Replace the operator name, contact address and jurisdiction before publishing.
          </p>
        </div>
      </Section>
    </>
  );
}
