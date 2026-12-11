"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CircleSlash, Loader2, RefreshCw, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { API_BASE, GATEWAY_BASE } from "@/lib/api";
import { cn, formatDate } from "@/lib/utils";

type Health = "checking" | "operational" | "unreachable";

export function StatusBoard() {
  const [control, setControl] = useState<Health>("checking");
  const [gateway, setGateway] = useState<Health>("checking");
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const check = useCallback(async () => {
    setRefreshing(true);
    const probe = async (url: string) => {
      try {
        const response = await fetch(`${url}/health`, { cache: "no-store" });
        return response.ok ? "operational" : "unreachable";
      } catch {
        return "unreachable";
      }
    };
    const [controlStatus, gatewayStatus] = await Promise.all([
      probe(API_BASE),
      probe(GATEWAY_BASE),
    ]);
    setControl(controlStatus);
    setGateway(gatewayStatus);
    setCheckedAt(new Date().toISOString());
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void check();
    const timer = setInterval(() => void check(), 30_000);
    return () => clearInterval(timer);
  }, [check]);

  const services: { name: string; detail: string; state: Health }[] = [
    { name: "Control plane API", detail: "Identity, policy, approvals and audit endpoints", state: control },
    { name: "Enforcement gateway", detail: "Authorization and protected tool execution", state: gateway },
    {
      name: "Web application",
      detail: "This dashboard and marketing site",
      state: "operational",
    },
    {
      name: "Policy engine",
      detail: "Evaluated in-process by the gateway",
      state: gateway,
    },
    {
      name: "PostgreSQL & Redis",
      detail: "Reported through the gateway readiness endpoint",
      state: gateway,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-xl border bg-card p-5 sm:flex-row sm:items-center">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold">
            {control === "operational" && gateway === "operational" ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" /> All probed services reachable
              </>
            ) : control === "checking" || gateway === "checking" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Probing services
              </>
            ) : (
              <>
                <XCircle className="h-4 w-4 text-red-500" /> One or more services are unreachable
              </>
            )}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Live probe of this deployment ·{" "}
            {checkedAt ? `last checked ${formatDate(checkedAt)}` : "waiting for first result"}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void check()} disabled={refreshing}>
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Re-check
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        {services.map((service) => (
          <div key={service.name} className="flex items-center justify-between gap-4 border-b px-5 py-3.5 last:border-0">
            <div>
              <p className="text-xs font-medium">{service.name}</p>
              <p className="text-[11px] text-muted-foreground">{service.detail}</p>
            </div>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-medium",
                service.state === "operational" && "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                service.state === "unreachable" && "bg-red-500/10 text-red-600 dark:text-red-400",
                service.state === "checking" && "bg-muted text-muted-foreground",
              )}
            >
              {service.state === "operational" ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : service.state === "unreachable" ? (
                <CircleSlash className="h-3 w-3" />
              ) : (
                <Loader2 className="h-3 w-3 animate-spin" />
              )}
              {service.state === "operational" ? "Operational" : service.state === "unreachable" ? "Unreachable" : "Checking"}
            </span>
          </div>
        ))}
      </div>

      <p className="text-[11px] leading-5 text-muted-foreground">
        This page reports reachability from your browser, not a global availability guarantee. There is no
        external status provider or incident history feed in this release.
      </p>
    </div>
  );
}
