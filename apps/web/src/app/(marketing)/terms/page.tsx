import type { Metadata } from "next";

import { PageHero } from "@/components/marketing/page-hero";
import { Section } from "@/components/marketing/section";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <>
      <PageHero
        eyebrow="Legal"
        title="Terms of Service"
        description="Terms for use of this deployment. This is a template, not legal advice, and it is not a substitute for a reviewed commercial agreement."
      />
      <Section>
        <div className="max-w-3xl space-y-6 text-xs leading-7 text-muted-foreground">
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-4">
            <p className="font-medium text-foreground">Template notice</p>
            <p className="mt-1">
              Replace the operator entity, governing law and contact details before publishing. The software is
              provided under the Apache License 2.0 without warranties; these terms govern the hosted service,
              not the license grant.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">1. The service</h2>
            <p className="mt-2">
              AgentTrust provides agent identity, authorization decisions, approvals, budgets, audit records and
              related tooling. Features labelled “planned” are not provided. Availability targets are not offered
              unless a separate written agreement says so.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">2. Acceptable use</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Do not use the service to attack systems you are not authorized to test.</li>
              <li>Do not attempt to access another organization&apos;s data.</li>
              <li>Do not upload unlawful content or deploy agents for unlawful actions.</li>
              <li>Do not misrepresent the service as certified, audited or compliant.</li>
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">3. Accounts and credentials</h2>
            <p className="mt-2">
              You are responsible for safeguarding account and agent credentials, for the actions of agents you
              deploy, and for removing access promptly when an agent is compromised. Notify the operator of
              suspected compromise.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">4. Customer data</h2>
            <p className="mt-2">
              You retain ownership of data you submit. You grant the operator permission to process it to
              provide the service. The operator&apos;s processing terms are described in the Privacy Policy.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">5. Security and no warranty</h2>
            <p className="mt-2">
              The service is provided “as is” and “as available,” without warranties of merchantability, fitness
              for a particular purpose or non-infringement. AgentTrust reduces risk; it does not eliminate it and
              is not a guarantee against security incidents. Nothing here constitutes a certification.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">6. Limitation of liability</h2>
            <p className="mt-2">
              To the maximum extent permitted by law, the operator is not liable for indirect, incidental or
              consequential damages, or for lost profits or data. Any aggregate liability cap must be set by the
              operator&apos;s counsel.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">7. Suspension and termination</h2>
            <p className="mt-2">
              Access may be suspended for abuse, non-payment where applicable, or risk to the service or third
              parties. On termination, export your data before access ends; retention follows the configured
              policy.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">8. Changes</h2>
            <p className="mt-2">
              Material changes will be noted in the changelog. Continued use after a change constitutes
              acceptance. Governing law and dispute resolution are intentionally blank in this template.
            </p>
          </div>
          <p className="border-t pt-4 text-[11px]">
            Last updated 2026-12-04. Not reviewed by counsel. Do not publish as a binding agreement without legal review.
          </p>
        </div>
      </Section>
    </>
  );
}
