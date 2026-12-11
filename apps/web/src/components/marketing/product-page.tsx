import { Check } from "lucide-react";

import { CodeBlock } from "@/components/marketing/code-block";
import { PageHero } from "@/components/marketing/page-hero";
import { FeatureCard, Section, SectionHeading } from "@/components/marketing/section";
import { FinalCta } from "@/components/marketing/cta";

export interface ProductFeature {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  detail: string;
}

export function ProductPage({
  eyebrow,
  title,
  description,
  features,
  steps,
  bullets,
  code,
  note,
  sections,
}: {
  eyebrow: string;
  title: string;
  description: string;
  features: ProductFeature[];
  steps?: { title: string; detail: string }[];
  bullets?: string[];
  code?: { code: string; filename: string; language?: string };
  note?: string;
  sections?: { title: string; detail: string }[];
}) {
  return (
    <>
      <PageHero
        eyebrow={eyebrow}
        title={title}
        description={description}
        primary={{ label: "Start Building", href: "/register" }}
        secondary={{ label: "Read the docs", href: "/docs" }}
      />

      <Section>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <FeatureCard
                key={feature.title}
                icon={<Icon className="h-4 w-4" />}
                title={feature.title}
                description={feature.detail}
              />
            );
          })}
        </div>
      </Section>

      {steps ? (
        <Section className="border-y bg-card/30">
          <SectionHeading eyebrow="How it works" title="The decision path, step by step." />
          <ol className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step.title} className="rounded-xl border bg-card p-4">
                <span className="font-mono text-[10px] text-primary">{String(index + 1).padStart(2, "0")}</span>
                <p className="mt-1.5 text-xs font-semibold">{step.title}</p>
                <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{step.detail}</p>
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      {(bullets || code) ? (
        <Section>
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            {bullets ? (
              <div>
                <SectionHeading eyebrow="What you get" title="Concrete capabilities." />
                <ul className="mt-5 space-y-2.5">
                  {bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2 text-xs leading-6 text-muted-foreground">
                      <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      {bullet}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {code ? (
              <CodeBlock code={code.code} filename={code.filename} language={code.language} />
            ) : null}
          </div>
        </Section>
      ) : null}

      {sections ? (
        <Section className="border-t bg-card/30">
          <SectionHeading eyebrow="Details" title="Design decisions and limits." />
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {sections.map((section) => (
              <div key={section.title} className="rounded-xl border bg-card p-5">
                <p className="text-xs font-semibold">{section.title}</p>
                <p className="mt-1.5 text-[11px] leading-6 text-muted-foreground">{section.detail}</p>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {note ? (
        <Section className="pt-0">
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-[11px] leading-6 text-muted-foreground">
            <span className="font-medium text-foreground">Limits:</span> {note}
          </div>
        </Section>
      ) : null}

      <FinalCta />
    </>
  );
}
