import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";

export function FinalCta() {
  return (
    <section className="border-t">
      <div className="container py-16 sm:py-20">
        <div className="relative overflow-hidden rounded-2xl border bg-card p-8 sm:p-12">
          <div className="pointer-events-none absolute inset-0 grid-background opacity-40" />
          <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-primary/15 blur-3xl" />
          <div className="relative max-w-xl">
            <h2 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
              Put a deterministic boundary between your agents and your systems.
            </h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              Register an agent, issue a scoped credential, publish a default-deny policy and watch the
              gateway refuse everything it was not explicitly told to allow.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/register">
                  Start Building
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/docs">Explore Documentation</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
