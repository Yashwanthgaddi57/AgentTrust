import type { Metadata } from "next";

import { Faq } from "@/components/marketing/faq";
import { PageHero } from "@/components/marketing/page-hero";
import { PricingCards, PricingNote } from "@/components/marketing/pricing-cards";
import { FinalCta } from "@/components/marketing/cta";
import { Section, SectionHeading } from "@/components/marketing/section";

export const metadata: Metadata = { title: "Pricing" };

const rows: { label: string; values: [string, string, string, string] }[] = [
  { label: "Agents", values: ["3", "25", "Unlimited", "Unlimited"] },
  { label: "Protected tools", values: ["10", "100", "Unlimited", "Unlimited"] },
  { label: "Projects", values: ["1", "5", "Unlimited", "Unlimited"] },
  { label: "Organizations", values: ["1", "1", "5", "Unlimited"] },
  { label: "Members", values: ["1", "3", "20", "Custom"] },
  { label: "Deterministic policy engine", values: ["Included", "Included", "Included", "Included"] },
  { label: "Human approvals", values: ["—", "Included", "Included", "Included"] },
  { label: "Audit retention", values: ["7 days", "90 days", "365 days", "Custom"] },
  { label: "Usage analytics", values: ["—", "Included", "Included", "Included"] },
  { label: "Security alerts & incidents", values: ["—", "—", "Included", "Included"] },
  { label: "CI evaluation keys", values: ["—", "—", "Included", "Included"] },
  { label: "SSO / SAML", values: ["—", "—", "—", "Planned"] },
  { label: "Private deployment", values: ["Self-host", "Self-host", "Self-host", "Included"] },
  { label: "Support", values: ["Community", "Community", "Priority email", "Dedicated"] },
];

export default function PricingPage() {
  return (
    <>
      <PageHero
        eyebrow="Pricing"
        title="Pay for governance, not for a model."
        description="The policy engine and gateway are open source. Paid tiers add hosted management, longer retention, approvals at scale and organizational controls. Prices below are a configurable hypothesis for this release."
        primary={{ label: "Start Building", href: "/register" }}
        secondary={{ label: "Self-host instead", href: "/docs" }}
      />
      <Section>
        <PricingCards />
        <PricingNote />
      </Section>
      <Section className="border-y bg-card/30">
        <SectionHeading eyebrow="Compare" title="Plan limits." description="Limits are enforced by the backend plan definitions, not by the marketing page." />
        <div className="mt-6 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-4 py-3 font-medium">Capability</th>
                <th className="px-4 py-3 font-medium">Developer</th>
                <th className="px-4 py-3 font-medium">Pro</th>
                <th className="px-4 py-3 font-medium">Team</th>
                <th className="px-4 py-3 font-medium">Enterprise</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-b last:border-0">
                  <td className="px-4 py-2.5 text-muted-foreground">{row.label}</td>
                  {row.values.map((value, index) => (
                    <td key={index} className="px-4 py-2.5">
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">
          “Planned” means not implemented. Billing runs in sandbox mode: checkout records an intent and never
          charges a card.
        </p>
      </Section>
      <Section>
        <SectionHeading eyebrow="FAQ" title="Pricing questions." />
        <div className="mt-6">
          <Faq />
        </div>
      </Section>
      <FinalCta />
    </>
  );
}
