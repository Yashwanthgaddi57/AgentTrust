import type { Metadata } from "next";
import { Compass, Eye, GitBranch, HeartHandshake, Microscope, Scale } from "lucide-react";

import { PageHero } from "@/components/marketing/page-hero";
import { Section, SectionHeading } from "@/components/marketing/section";
import { FinalCta } from "@/components/marketing/cta";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About"
        title="We think authorization belongs at the boundary, not in the prompt."
        description="AgentTrust is an open-source infrastructure project. Its thesis is simple: an autonomous system should not be trusted because its model is aligned; it should be constrained because its actions are verified."
        primary={{ label: "Read the docs", href: "/docs" }}
        secondary={{ label: "See the threat model", href: "/security" }}
      />
      <Section>
        <div className="mx-auto max-w-3xl space-y-4 text-sm leading-7 text-muted-foreground">
          <p>
            Large language models made it cheap to plan. Tool calling made plans executable. The security
            industry mostly adapted by watching prompts and filtering outputs. That leaves the decisive moment
            unguarded: the instant an agent asks a real system to do something irreversible.
          </p>
          <p>
            AgentTrust treats that moment as an authorization problem. Every protected action gets an identity,
            a deterministic decision, an optional human approval, a budget check and an audit record. The model
            can propose anything. The gateway decides what may happen.
          </p>
          <p>
            We deliberately chose not to put an LLM in the decision path. A probabilistic judge is useful for
            classification and useless as an audit artifact. Policies in AgentTrust are data: versioned,
            diffable, testable and independently re-evaluable.
          </p>
          <p>
            This is an early project. It is not certified, not audited by a third party, and not claiming
            customers or funding it does not have. What it does have is a working enforcement path, an honest
            threat model and tests that try to break both.
          </p>
        </div>
      </Section>
      <Section className="border-y bg-card/30">
        <SectionHeading eyebrow="Principles" title="How decisions get made here." />
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: Compass, title: "Enforcement over dashboards", detail: "A control that cannot block an action is telemetry, not security." },
            { icon: Microscope, title: "Evidence over adjectives", detail: "Claims map to code paths and tests. No invented metrics." },
            { icon: Eye, title: "Limits stated plainly", detail: "The threat model names what the gateway cannot protect." },
            { icon: Scale, title: "Deterministic by default", detail: "Same input, same policy version, same decision." },
            { icon: GitBranch, title: "Swappable internals", detail: "The evaluator can be replaced without weakening the boundary." },
            { icon: HeartHandshake, title: "Operator empathy", detail: "Denials explain themselves, and approvals carry full context." },
          ].map((item) => (
            <div key={item.title} className="rounded-xl border bg-card p-5">
              <item.icon className="h-4 w-4 text-primary" />
              <p className="mt-2 text-xs font-semibold">{item.title}</p>
              <p className="mt-1 text-[11px] leading-6 text-muted-foreground">{item.detail}</p>
            </div>
          ))}
        </div>
      </Section>
      <Section>
        <div className="rounded-xl border bg-card p-6">
          <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Project status</p>
          <p className="mt-2 text-xs leading-6 text-muted-foreground">
            Maintained in the open. Company details, team biographies, funding and customer references are
            intentionally absent until they are real. For commercial deployment questions, use the contact form.
          </p>
        </div>
      </Section>
      <FinalCta />
    </>
  );
}
