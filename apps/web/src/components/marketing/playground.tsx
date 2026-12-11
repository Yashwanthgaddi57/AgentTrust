"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, LogIn, ShieldQuestion, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, decisionTone } from "@/lib/utils";

interface ScenarioAgent {
  id: string;
  name: string;
  environment: string;
  risk_classification: string;
  allowed_tools: string[];
}

interface ScenarioTool {
  name: string;
  description: string;
  risk_classification: string;
  action: string;
  data_classification: string;
  input_schema: Record<string, unknown>;
}

interface Scenario {
  agents: ScenarioAgent[];
  tools: ScenarioTool[];
  note: string;
}

interface Evaluation {
  request_id: string;
  decision: string;
  reason_code: string;
  reason: string;
  approval_id: string | null;
  policy_version?: string | null;
  matched_rule_id?: string | null;
  firewall_actions: { control: string; description: string; action: string }[];
}

function sampleArguments(schema: Record<string, unknown> | undefined): Record<string, unknown> {
  const properties = (schema?.properties ?? {}) as Record<string, { type?: string }>;
  const sample: Record<string, unknown> = {};
  for (const [key, definition] of Object.entries(properties)) {
    switch (definition?.type) {
      case "number":
      case "integer":
        sample[key] = 0;
        break;
      case "boolean":
        sample[key] = false;
        break;
      case "array":
        sample[key] = [];
        break;
      case "object":
        sample[key] = {};
        break;
      default:
        sample[key] = "";
    }
  }
  return sample;
}

export function SecurityPlayground() {
  const { user, orgId, loading: authLoading } = useAuth();
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [agentId, setAgentId] = useState("");
  const [tool, setTool] = useState("");
  const [args, setArgs] = useState("{}");
  const [result, setResult] = useState<Evaluation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !orgId) {
      setScenario(null);
      return;
    }
    api<Scenario>("/api/v1/playground/scenario")
      .then((data) => {
        setScenario(data);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load your workspace"));
  }, [user, orgId]);

  useEffect(() => {
    if (scenario?.agents.length && !scenario.agents.some((agent) => agent.id === agentId)) {
      setAgentId(scenario.agents[0].id);
    }
  }, [scenario, agentId]);

  const selectedAgent = scenario?.agents.find((agent) => agent.id === agentId);

  const toolsForAgent = useMemo(() => {
    if (!scenario) return [];
    if (!selectedAgent) return scenario.tools;
    return scenario.tools.filter((item) => selectedAgent.allowed_tools.includes(item.name));
  }, [scenario, selectedAgent]);

  useEffect(() => {
    if (!toolsForAgent.length) return;
    const current = toolsForAgent.find((item) => item.name === tool);
    if (!current) {
      setTool(toolsForAgent[0].name);
      setArgs(JSON.stringify(sampleArguments(toolsForAgent[0].input_schema), null, 2));
    }
  }, [toolsForAgent, tool]);

  function selectTool(name: string) {
    setTool(name);
    const next = toolsForAgent.find((item) => item.name === name);
    setArgs(JSON.stringify(sampleArguments(next?.input_schema), null, 2));
    setResult(null);
  }

  async function evaluate() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      let parsed: Record<string, unknown>;
      try {
        const value = JSON.parse(args || "{}");
        if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error();
        parsed = value as Record<string, unknown>;
      } catch {
        throw new Error("Arguments must be a JSON object.");
      }
      const evaluation = await api<Evaluation>("/api/v1/playground/evaluate", {
        method: "POST",
        body: { agent_id: agentId, tool, arguments: parsed },
      });
      setResult(evaluation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setLoading(false);
    }
  }

  const tone = decisionTone(result?.decision);
  const toneClasses = {
    success: "border-emerald-500/30 bg-emerald-500/5",
    danger: "border-red-500/30 bg-red-500/5",
    warning: "border-amber-500/30 bg-amber-500/5",
    muted: "border-border bg-muted/30",
  }[tone];

  const signedOut = !authLoading && !user;
  const noWorkspace = Boolean(user) && (authLoading || !orgId);
  const noAgents = Boolean(scenario) && (scenario?.agents.length ?? 0) === 0;

  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <div className="flex flex-col gap-1 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold">Interactive agent security playground</p>
          <p className="text-xs text-muted-foreground">
            Evaluates your own workspace with the real deterministic policy engine. Nothing is executed.
          </p>
        </div>
        <Badge variant="secondary" className="w-fit font-mono">
          live engine
        </Badge>
      </div>

      {signedOut ? (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <LogIn className="h-8 w-8 text-muted-foreground/60" />
          <p className="mt-3 text-sm font-medium">Sign in to evaluate your own agents</p>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            The playground runs against the agents, tools and policies in your workspace, so it needs a
            session. Nothing is seeded or simulated for you.
          </p>
          <div className="mt-5 flex gap-2">
            <Button asChild size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/register">Create account</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-2">
          <div className="space-y-4 border-b p-5 lg:border-b-0 lg:border-r">
            <div className="space-y-1.5">
              <label className="text-xs font-medium" htmlFor="pg-agent">
                Agent
              </label>
              <select
                id="pg-agent"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
                value={agentId}
                onChange={(event) => {
                  setAgentId(event.target.value);
                  setResult(null);
                }}
                disabled={noWorkspace || noAgents || !scenario}
              >
                {(scenario?.agents ?? []).map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} · {agent.environment}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium" htmlFor="pg-tool">
                Protected tool
              </label>
              <select
                id="pg-tool"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
                value={tool}
                onChange={(event) => selectTool(event.target.value)}
                disabled={noWorkspace || noAgents || !toolsForAgent.length}
              >
                {toolsForAgent.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name} · {item.risk_classification}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium" htmlFor="pg-args">
                Arguments (JSON)
              </label>
              <Textarea
                id="pg-args"
                className="font-mono text-xs"
                rows={5}
                value={args}
                onChange={(event) => setArgs(event.target.value)}
                disabled={noWorkspace || noAgents}
                spellCheck={false}
              />
            </div>

            <Button
              className="w-full"
              onClick={() => void evaluate()}
              disabled={loading || noWorkspace || noAgents || !tool}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldQuestion className="h-4 w-4" />}
              Evaluate authorization
            </Button>

            <p className="text-[11px] text-muted-foreground">
              Decisions come from the policies assigned to this agent in your organization. No tool is called
              and no external request is made.
            </p>
          </div>

          <div className="p-5">
            {error ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs text-amber-600 dark:text-amber-400">
                <p className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" /> Playground unavailable
                </p>
                <p className="mt-1.5 text-muted-foreground">{error}</p>
              </div>
            ) : noWorkspace ? (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center">
                <ShieldQuestion className="h-8 w-8 text-muted-foreground/60" />
                <p className="mt-3 text-xs font-medium">Loading your workspace</p>
                <p className="mt-1 max-w-xs text-[11px] text-muted-foreground">
                  Create or join an organization to evaluate agents here.
                </p>
              </div>
            ) : noAgents ? (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center">
                <ShieldQuestion className="h-8 w-8 text-muted-foreground/60" />
                <p className="mt-3 text-xs font-medium">No agents in this workspace yet</p>
                <p className="mt-1 max-w-xs text-[11px] text-muted-foreground">
                  Register an agent and assign it a tool to see a real authorization decision.
                </p>
                <Button asChild size="sm" variant="outline" className="mt-4">
                  <Link href="/dashboard/agents">Register an agent</Link>
                </Button>
              </div>
            ) : result ? (
              <div className={cn("animate-fade-in rounded-xl border p-4", toneClasses)}>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold">{result.decision}</p>
                  {result.decision === "ALLOW" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  ) : result.decision === "DENY" ? (
                    <XCircle className="h-4 w-4 text-red-500" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                  )}
                </div>
                <p className="mt-2 font-mono text-[11px] text-muted-foreground">{result.reason_code}</p>
                <p className="mt-2 text-xs leading-6">{result.reason}</p>
                <dl className="mt-4 space-y-2 border-t pt-3 text-[11px]">
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Policy</dt>
                    <dd className="truncate font-mono">{result.policy_version ?? "none"}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Matched rule</dt>
                    <dd className="truncate font-mono">{result.matched_rule_id ?? "—"}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Approval</dt>
                    <dd className="truncate font-mono">{result.approval_id ? "requested" : "not required"}</dd>
                  </div>
                </dl>
                {result.firewall_actions.length ? (
                  <div className="mt-3 space-y-1.5 border-t pt-3">
                    <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      Security signals
                    </p>
                    {result.firewall_actions.map((action, index) => (
                      <p key={index} className="text-[11px] text-muted-foreground">
                        <span className="font-mono text-foreground">{action.action}</span> · {action.description}
                      </p>
                    ))}
                  </div>
                ) : null}
                <p className="mt-3 text-[10px] text-muted-foreground">
                  Evaluation only — the tool was not executed. No LLM is involved in the decision.
                </p>
              </div>
            ) : (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center">
                <ShieldQuestion className="h-8 w-8 text-muted-foreground/60" />
                <p className="mt-3 text-xs font-medium">Pick an agent and evaluate</p>
                <p className="mt-1 max-w-xs text-[11px] text-muted-foreground">
                  You will see the exact rule that decided, the policy version, and any security signals the
                  firewall raised.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
