"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Loader2, Play, ShieldQuestion, Terminal } from "lucide-react";

import { DecisionBadge } from "@/components/app/decision-badge";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Agent, Tool } from "@/lib/types";

interface Evaluation {
  request_id: string;
  decision: string;
  reason_code: string;
  reason: string;
  approval_id: string | null;
  firewall_actions: { action: string; description: string; control?: string }[];
  policy_version: string | null;
  matched_rule_id: string | null;
}

interface ExecutionResult {
  decision?: string;
  reason_code?: string;
  execution_status?: string;
  result?: unknown;
  error?: string;
  gateway_status?: number;
  approval?: { id: string; status: string } | null;
}

export default function PlaygroundPage() {
  const { orgId } = useAuth();
  const queryClient = useQueryClient();
  const [agentId, setAgentId] = useState("");
  const [tool, setTool] = useState("");
  const [args, setArgs] = useState(`{ "amount": 750, "currency": "USD" }`);
  const [approvalToken, setApprovalToken] = useState("");
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [execution, setExecution] = useState<ExecutionResult | null>(null);

  const scenario = useQuery({
    queryKey: ["playground-scenario", orgId],
    queryFn: () => api<{ agents: Agent[]; tools: Tool[]; note: string }>("/api/v1/playground/scenario"),
    enabled: Boolean(orgId),
  });

  useEffect(() => {
    if (scenario.data?.agents.length && !agentId) setAgentId(scenario.data.agents[0].id);
  }, [scenario.data, agentId]);

  const selectedAgent = scenario.data?.agents.find((agent) => agent.id === agentId);
  const toolsForAgent = useMemo(() => {
    if (!scenario.data) return [];
    if (!selectedAgent) return scenario.data.tools;
    return scenario.data.tools.filter((item) => selectedAgent.allowed_tools.includes(item.name));
  }, [scenario.data, selectedAgent]);

  useEffect(() => {
    if (toolsForAgent.length && !toolsForAgent.some((item) => item.name === tool)) {
      setTool(toolsForAgent[0].name);
    }
  }, [toolsForAgent, tool]);

  function parseArgs(): Record<string, unknown> {
    try {
      const parsed = JSON.parse(args);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
      return parsed as Record<string, unknown>;
    } catch {
      throw new Error("Arguments must be a JSON object.");
    }
  }

  const evaluate = useMutation({
    mutationFn: () =>
      api<Evaluation>("/api/v1/playground/evaluate", {
        method: "POST",
        body: { agent_id: agentId, tool, arguments: parseArgs() },
      }),
    onSuccess: (data) => {
      setEvaluation(data);
      setExecution(null);
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      void queryClient.invalidateQueries({ queryKey: ["recent-events"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Evaluation failed"),
  });

  const execute = useMutation({
    mutationFn: () =>
      api<ExecutionResult>("/api/v1/playground/execute", {
        method: "POST",
        body: {
          agent_id: agentId,
          tool,
          arguments: parseArgs(),
          approval_token: approvalToken || null,
        },
      }),
    onSuccess: (data) => {
      setExecution(data);
      if (data.gateway_status && data.gateway_status >= 400) {
        toast.error("Gateway rejected the request", { description: data.error });
      } else {
        toast.success(`Gateway returned ${data.decision ?? data.execution_status ?? "a response"}`);
      }
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
      void queryClient.invalidateQueries({ queryKey: ["recent-events"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Execution failed"),
  });

  return (
    <>
      <PageHeader
        title="Playground"
        description="Evaluate or execute through the real enforcement path. Evaluate never executes; execute is a real gateway call using a short-lived credential minted for this request only."
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Request</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pg-agent">Agent</Label>
              <select id="pg-agent" value={agentId} onChange={(event) => setAgentId(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                {(scenario.data?.agents ?? []).map((agent) => (
                  <option key={agent.id} value={agent.id}>{agent.name} · {agent.environment}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pg-tool">Tool</Label>
              <select id="pg-tool" value={tool} onChange={(event) => setTool(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                {toolsForAgent.map((item) => (
                  <option key={item.id} value={item.name}>{item.name} · {item.risk_classification}</option>
                ))}
              </select>
              {selectedAgent && toolsForAgent.length === 0 ? (
                <p className="text-[10.5px] text-amber-500">This agent has no assigned tools — every call will be denied.</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pg-args">Arguments (JSON)</Label>
              <Textarea id="pg-args" rows={6} value={args} onChange={(event) => setArgs(event.target.value)} className="font-mono text-[11px]" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pg-token">Approval token (optional)</Label>
              <Input id="pg-token" value={approvalToken} onChange={(event) => setApprovalToken(event.target.value)} placeholder="Paste a single-use approval token" className="font-mono text-[10px]" />
              <p className="text-[10px] leading-4 text-muted-foreground">
                The token must match these exact arguments. Changing them invalidates it.
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => evaluate.mutate()} disabled={evaluate.isPending || !agentId || !tool}>
                {evaluate.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldQuestion className="h-3.5 w-3.5" />}
                Evaluate
              </Button>
              <Button className="flex-1" onClick={() => execute.mutate()} disabled={execute.isPending || !agentId || !tool}>
                {execute.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Execute through gateway
              </Button>
            </div>
            <p className="text-[10px] leading-4 text-muted-foreground">{scenario.data?.note ?? "All demo tools are simulators."}</p>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Evaluation</CardTitle></CardHeader>
            <CardContent>
              {evaluation ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <DecisionBadge decision={evaluation.decision} />
                    <span className="font-mono text-[10px] text-muted-foreground">{evaluation.reason_code}</span>
                  </div>
                  <p className="text-[11px] leading-5 text-muted-foreground">{evaluation.reason}</p>
                  <dl className="space-y-1.5 border-t pt-2 text-[10.5px]">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Policy version</dt>
                      <dd className="truncate font-mono">{evaluation.policy_version ?? "none"}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Matched rule</dt>
                      <dd className="truncate font-mono">{evaluation.matched_rule_id ?? "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Request id</dt>
                      <dd className="truncate font-mono">{evaluation.request_id}</dd>
                    </div>
                  </dl>
                  {evaluation.firewall_actions.length ? (
                    <div className="space-y-1 border-t pt-2">
                      {evaluation.firewall_actions.map((finding, index) => (
                        <p key={index} className="text-[10.5px] text-muted-foreground">
                          <span className="font-mono text-foreground">{finding.action}</span> · {finding.description}
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {evaluation.approval_id ? (
                    <Button asChild variant="outline" size="sm" className="w-full">
                      <Link href="/dashboard/approvals">
                        Approval required — review request <ArrowRight className="h-3 w-3" />
                      </Link>
                    </Button>
                  ) : null}
                  <p className="text-[9.5px] text-muted-foreground">
                    Evaluation recorded a decision but did not execute the tool.
                  </p>
                </div>
              ) : (
                <div className="flex min-h-[180px] flex-col items-center justify-center rounded-lg border border-dashed text-center">
                  <ShieldQuestion className="h-7 w-7 text-muted-foreground/50" />
                  <p className="mt-2 text-[11px] font-medium">No evaluation yet</p>
                  <p className="mt-1 max-w-xs text-[10px] text-muted-foreground">Evaluate to see the deterministic decision and its provenance.</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm"><Terminal className="h-3.5 w-3.5" /> Execution</CardTitle>
            </CardHeader>
            <CardContent>
              {execution ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {execution.decision ? <DecisionBadge decision={execution.decision} /> : null}
                    {execution.execution_status ? (
                      <Badge variant={execution.execution_status === "SUCCEEDED" || execution.execution_status === "COMPLETED" ? "success" : "secondary"} className="font-mono text-[9.5px]">
                        {execution.execution_status}
                      </Badge>
                    ) : null}
                    {execution.gateway_status ? <span className="font-mono text-[10px] text-muted-foreground">HTTP {execution.gateway_status}</span> : null}
                  </div>
                  {execution.reason_code ? <p className="font-mono text-[10px] text-muted-foreground">{execution.reason_code}</p> : null}
                  <pre className="max-h-56 overflow-auto rounded-md bg-muted p-3 font-mono text-[10px] leading-5 scrollbar-thin">
                    {JSON.stringify(execution.result ?? execution, null, 2)}
                  </pre>
                  <p className="text-[9.5px] leading-4 text-muted-foreground">
                    The playground credential is revoked immediately after this call. Demo tool results are synthetic.
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Nothing executed. Execution only happens when the gateway returns ALLOW and the request reaches
                  the executor.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
