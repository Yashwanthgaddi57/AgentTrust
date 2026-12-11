import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function PageHero({
  eyebrow,
  title,
  description,
  primary,
  secondary,
  children,
  className,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  primary?: { label: string; href: string };
  secondary?: { label: string; href: string };
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden border-b", className)}>
      <div className="pointer-events-none absolute inset-0 grid-background opacity-60" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-primary/10 to-transparent" />
      <div className="container relative py-16 sm:py-20">
        <div className="max-w-3xl">
          {eyebrow ? (
            <p className="mb-4 font-mono text-[11px] uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
          ) : null}
          <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground sm:text-base">{description}</p>
          {primary || secondary ? (
            <div className="mt-7 flex flex-wrap items-center gap-3">
              {primary ? (
                <Button asChild size="lg">
                  <Link href={primary.href}>
                    {primary.label}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              ) : null}
              {secondary ? (
                <Button asChild size="lg" variant="outline">
                  <Link href={secondary.href}>{secondary.label}</Link>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  );
}
