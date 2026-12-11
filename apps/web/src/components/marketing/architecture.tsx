import { ArrowDown, CheckCircle2, KeyRound, Layers, Lock, ScrollText, ShieldAlert, Wallet } from "lucide-react";

const checks = [
  { icon: KeyRound, label: "Authenticate agent", detail: "RS256 credential · issuer & audience · revocation" },
  { icon: Layers, label: "Resolve tool", detail: "Project registry · explicit tool allowlist" },
  { icon: ShieldAlert, label: "Evaluate policy", detail: "Deterministic rules · deny overrides · default deny" },
  { icon: Lock, label: "Security controls", detail: "Secrets, PII, SSRF, cross-tenant, prompt-injection signals" },
  { icon: Wallet, label: "Budget check", detail: "Transactional reservation · per-request limits" },
  { icon: ScrollText, label: "Record & return", detail: "Hash-chained audit event · structured decision" },
];

export function ArchitectureDiagram() {
  return (
    <div className="rounded-2xl border bg-card p-5 sm:p-7">
      <div className="grid gap-5 lg:grid-cols-[1fr_auto_1.25fr_auto_1fr] lg:items-center">
        <div className="rounded-xl border border-dashed p-4">
          <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Caller</p>
          <p className="mt-1 text-sm font-semibold">AI Agent</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Holds only a short-lived AgentTrust credential. No downstream API keys.
          </p>
        </div>

        <div className="hidden justify-center text-muted-foreground lg:flex">
          <ArrowDown className="h-4 w-4 -rotate-90" />
        </div>

        <div className="rounded-xl border bg-background p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">AgentTrust Gateway</p>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary">
              enforce
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {checks.map((check) => (
              <div key={check.label} className="flex items-start gap-2 rounded-lg border bg-card/60 px-2.5 py-2">
                <check.icon className="mt-0.5 h-3.5 w-3.5 text-primary" />
                <div>
                  <p className="text-[11px] font-medium">{check.label}</p>
                  <p className="text-[10px] text-muted-foreground">{check.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="hidden justify-center text-muted-foreground lg:flex">
          <ArrowDown className="h-4 w-4 -rotate-90" />
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> ALLOW
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              The gateway executes the tool with scoped downstream credentials.
            </p>
          </div>
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4">
            <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">REQUIRE_APPROVAL</p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Nothing executes. A human approves the exact request digest first.
            </p>
          </div>
          <div className="rounded-xl border border-red-500/25 bg-red-500/5 p-4">
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">DENY</p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              The protected tool is never invoked. The decision is audited.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
