import Link from "next/link";
import { Check } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const plans = [
  {
    slug: "developer",
    name: "Developer",
    price: "$0",
    cadence: "forever",
    tagline: "Local gateway, core policy engine, community support.",
    features: [
      "Self-hosted gateway and control plane",
      "Deterministic policy engine",
      "3 agents, 10 tools",
      "7-day local audit retention",
      "Python and TypeScript SDKs",
    ],
    cta: { label: "Start Building", href: "/register" },
    highlight: false,
  },
  {
    slug: "pro",
    name: "Pro",
    price: "$29",
    cadence: "per month",
    tagline: "Hosted control plane, approvals and extended retention.",
    features: [
      "Hosted control plane",
      "25 agents, 100 tools",
      "Human approval workflows",
      "90-day audit retention",
      "Usage analytics",
    ],
    cta: { label: "Start a trial", href: "/register" },
    highlight: true,
  },
  {
    slug: "team",
    name: "Team",
    price: "$149",
    cadence: "per month",
    tagline: "Shared projects, advanced permissions and alerts.",
    features: [
      "Everything in Pro",
      "Unlimited agents and tools",
      "Advanced RBAC and separation of duties",
      "CI integration",
      "Security alerts and incidents",
    ],
    cta: { label: "Start a trial", href: "/register" },
    highlight: false,
  },
  {
    slug: "enterprise",
    name: "Enterprise",
    price: "Custom",
    cadence: "annual",
    tagline: "SSO, private deployment and custom governance.",
    features: [
      "Everything in Team",
      "SSO / SAML (planned)",
      "Private deployment",
      "Custom retention and data residency",
      "Dedicated support",
    ],
    cta: { label: "Contact us", href: "/contact" },
    highlight: false,
  },
];

export function PricingCards({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn("grid gap-4", compact ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-2")}>
      {plans.map((plan) => (
        <div
          key={plan.slug}
          className={cn(
            "relative flex flex-col rounded-xl border bg-card p-5",
            plan.highlight && "border-primary/40 shadow-[0_0_0_1px_hsl(var(--primary)/0.15)]",
          )}
        >
          {plan.highlight ? (
            <Badge className="absolute right-4 top-4" variant="default">
              Popular
            </Badge>
          ) : null}
          <p className="text-sm font-semibold">{plan.name}</p>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-semibold tracking-tight">{plan.price}</span>
            <span className="text-[11px] text-muted-foreground">{plan.cadence}</span>
          </div>
          <p className="mt-1.5 min-h-[36px] text-xs leading-5 text-muted-foreground">{plan.tagline}</p>
          <ul className="mt-4 flex-1 space-y-2">
            {plan.features.map((feature) => (
              <li key={feature} className="flex items-start gap-2 text-[11px] text-muted-foreground">
                <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                {feature}
              </li>
            ))}
          </ul>
          <Button asChild className="mt-5" variant={plan.highlight ? "default" : "outline"} size="sm">
            <Link href={plan.cta.href}>{plan.cta.label}</Link>
          </Button>
        </div>
      ))}
    </div>
  );
}

export function PricingNote() {
  return (
    <p className="mt-4 text-[11px] leading-5 text-muted-foreground">
      Pricing is a configurable business hypothesis, not a published commercial commitment. Billing in this
      release runs in sandbox mode and processes no real payments. Enterprise features marked “planned” are
      not implemented yet.
    </p>
  );
}
