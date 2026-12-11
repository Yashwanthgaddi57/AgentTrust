"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  FlaskConical,
  GitBranch,
  Play,
  Plus,
  Rocket,
  Save,
  ShieldHalf,
  Users,
  X,
} from "lucide-react";

import { DecisionBadge } from "@/components/app/decision-badge";
import { ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { JsonEditor } from "@/components/app/json-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import type { Agent, Policy, PolicyVersion } from "@/lib/types";

interface SimulationResult {
  decision: string;
  reason_code: string;
  reason: string;
  policy_version: string | null;
  matched_rule_id: string | null;
  firewall_actions: { control?: string; action: string; description: string }[];
  simulated: boolean;
}

export default function PolicyDetailPage() {
  const params = useParams<{ id: string }>();
  const policyId = params.id;
  const queryClient = useQueryClient();
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [rulesText, setRulesText] = useState("");
  const [changelog, setChangelog] = useState("");
  const [validation, setValidation] = useState<{ valid: boolean; errors: string[] } | null>(null);
  const [agentToAssign, setAgentToAssign] = useState("");
  const [simulation, setSimulation] = useState<SimulationResult | null>(null);
  const [simAgent, setSimAgent] = useState("");
  const [simTool, setSimTool] = useState("create_purchase_order");
  const [simArgs, setSimArgs] = useState(`{ "amount": 750, "currency": "USD" }`);

  const policy = useQuery({
    queryKey: ["policy", policyId],
    queryFn: () => api<Policy>(`/api/v1/policies/${policyId}`),
    enabled: Boolean(policyId),
  });
  const versions = useQuery({
    queryKey: ["policy-versions", policyId],
    queryFn: () => api<{ versions: PolicyVersion[] }>(`/api/v1/policies/${policyId}/versions`),
    enabled: Boolean(policyId),
  });
  const version = useQuery({
    queryKey: ["policy-version", selectedVersionId],
    queryFn: () => api<PolicyVersion>(`/api/v1/policies/versions/${selectedVersionId}`),
    enabled: Boolean(selectedVersionId),
  });
  const agents = useQuery({
    queryKey: ["agents", "policy-assign"],
    queryFn: () => api<{ agents: Agent[] }>("/api/v1/agents?page_size=100"),
  });

  useEffect(() => {
    if (!selectedVersionId && versions.data?.versions.length) {
      const published = versions.data.versions.find((item) => item.is_published);
      setSelectedVersionId(published?.id ?? versions.data.versions[0].id);
    }
  }, [versions.data, selectedVersionId]);

  useEffect(() => {
    if (version.data) setRulesText(JSON.stringify(version.data.rules ?? [], null, 2));
  }, [version.data]);

  useEffect(() => {
    if (agents.data?.agents.length && !simAgent) setSimAgent(agents.data.agents[0].id);
  }, [agents.data, simAgent]);

  const assignedAgents = useMemo(
    () => (agents.data?.agents ?? []).filter((agent) => agent.assigned_policies.includes(policyId)),
    [agents.data, policyId],
  );

  const parseRules = (): unknown[] => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rulesText);
    } catch {
      throw new Error("Rules are not valid JSON.");
    }
    if (!Array.isArray(parsed)) throw new Error("Rules must be a JSON array.");
    return parsed;
  };

  const validate = useMutation({
    mutationFn: async () => {
      const rules = parseRules();
      return api<{ valid: boolean; errors: string[] }>("/api/v1/policies/validate", {
        method: "POST",
        body: { rules },
      });
    },
    onSuccess: (result) => {
      setValidation(result);
      if (result.valid) toast.success("Rules validate");
      else toast.error("Validation failed", { description: result.errors[0] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Validation failed"),
  });

  const saveVersion = useMutation({
    mutationFn: async () => {
      const rules = parseRules();
      return api<PolicyVersion>(`/api/v1/policies/${policyId}/versions`, {
        method: "POST",
        body: { rules, changelog },
      });
    },
    onSuccess: (created) => {
      toast.success(`Version ${created.version} created as a draft`);
      setChangelog("");
      setSelectedVersionId(created.id);
      void queryClient.invalidateQueries({ queryKey: ["policy-versions", policyId] });
      void queryClient.invalidateQueries({ queryKey: ["policies"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save version"),
  });

  const publish = useMutation({
    mutationFn: (versionId: string) =>
      api(`/api/v1/policies/versions/${versionId}/publish`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Version published", { description: "Assigned agents now evaluate this version." });
      void queryClient.invalidateQueries({ queryKey: ["policy-versions", policyId] });
      void queryClient.invalidateQueries({ queryKey: ["policy", policyId] });
      void queryClient.invalidateQueries({ queryKey: ["policies"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Publish failed"),
  });

  const rollback = useMutation({
    mutationFn: (versionId: string) =>
      api<PolicyVersion>(`/api/v1/policies/versions/${versionId}/rollback`, { method: "POST" }),
    onSuccess: (created) => {
      toast.success(`Rolled back as version ${created.version}`);
      setSelectedVersionId(created.id);
      void queryClient.invalidateQueries({ queryKey: ["policy-versions", policyId] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Rollback failed"),
  });

  const assign = useMutation({
    mutationFn: (agentId: string) =>
      api(`/api/v1/policies/${policyId}/assign`, { method: "POST", body: { agent_id: agentId } }),
    onSuccess: () => {
      toast.success("Policy assigned");
      void queryClient.invalidateQueries({ queryKey: ["agents", "policy-assign"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Assignment failed"),
  });

  const unassign = useMutation({
    mutationFn: (agentId: string) =>
      api(`/api/v1/policies/${policyId}/assign/${agentId}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Policy unassigned");
      void queryClient.invalidateQueries({ queryKey: ["agents", "policy-assign"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Unassignment failed"),
  });

  const simulate = useMutation({
    mutationFn: async () => {
      let args: Record<string, unknown>;
      try {
        args = JSON.parse(simArgs);
      } catch {
        throw new Error("Arguments must be valid JSON.");
      }
      return api<SimulationResult>("/api/v1/policies/simulate", {
        method: "POST",
        body: { agent_id: simAgent, tool: simTool, arguments: args },
      });
    },
    onSuccess: setSimulation,
    onError: (error) => toast.error(error instanceof Error ? error.message : "Simulation failed"),
  });

  if (policy.isError) {
    return (
      <ErrorState message={policy.error instanceof Error ? policy.error.message : "Policy not found"} onRetry={() => void policy.refetch()} />
    );
  }

  return (
    <>
      <div className="mb-3">
        <Button asChild variant="ghost" size="sm" className="-ml-1 text-muted-foreground">
          <Link href="/dashboard/policies"><ArrowLeft className="h-3.5 w-3.5" /> All policies</Link>
        </Button>
      </div>

      <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{policy.data?.name ?? "Loading…"}</h1>
            {policy.data ? (
              <Badge variant={policy.data.status === "PUBLISHED" ? "success" : "secondary"}>{policy.data.status}</Badge>
            ) : null}
          </div>
          <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
            {policy.data?.description || "No description"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => validate.mutate()} disabled={validate.isPending || !rulesText}>
            <CheckCircle2 className="h-3.5 w-3.5" /> Validate
          </Button>
          {selectedVersionId ? (
            <Button
              size="sm"
              onClick={() => publish.mutate(selectedVersionId)}
              disabled={publish.isPending || version.data?.is_published}
            >
              <Rocket className="h-3.5 w-3.5" /> {version.data?.is_published ? "Published" : "Publish version"}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <div>
                <CardTitle className="text-sm">Rule set</CardTitle>
                <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                  Editing creates a new immutable version — published rules are never modified in place.
                </p>
              </div>
              <select
                value={selectedVersionId ?? ""}
                onChange={(event) => {
                  setSelectedVersionId(event.target.value);
                  setValidation(null);
                }}
                className="h-8 rounded-md border border-input bg-background px-2 text-[11px]"
                aria-label="Version"
              >
                {(versions.data?.versions ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    v{item.version} {item.is_published ? "(published)" : "(draft)"}
                  </option>
                ))}
              </select>
            </CardHeader>
            <CardContent className="space-y-2 pt-1">
              {version.isLoading ? (
                <div className="h-[320px] animate-pulse rounded-md bg-muted" />
              ) : (
                <JsonEditor value={rulesText} onChange={setRulesText} height={340} />
              )}
              {validation ? (
                <div
                  className={`rounded-md border p-2.5 text-[10.5px] ${validation.valid ? "border-emerald-500/25 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400" : "border-red-500/25 bg-red-500/5 text-red-600 dark:text-red-400"}`}
                >
                  {validation.valid ? "Rules are valid." : validation.errors.join(" · ")}
                </div>
              ) : null}
              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="changelog">Changelog</Label>
                  <Input id="changelog" value={changelog} onChange={(event) => setChangelog(event.target.value)} placeholder="Raise approval threshold to $750" className="h-8 text-xs" />
                </div>
                <Button variant="outline" size="sm" onClick={() => saveVersion.mutate()} disabled={saveVersion.isPending}>
                  <Save className="h-3.5 w-3.5" /> Save as new version
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <FlaskConical className="h-3.5 w-3.5 text-primary" /> Simulate a request
              </CardTitle>
              <p className="text-[10.5px] text-muted-foreground">
                Runs the real evaluator without executing the tool, reserving budget or creating approvals.
              </p>
            </CardHeader>
            <CardContent className="space-y-3 pt-1">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sim-agent">Agent</Label>
                  <select
                    id="sim-agent"
                    value={simAgent}
                    onChange={(event) => setSimAgent(event.target.value)}
                    className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    {(agents.data?.agents ?? []).map((agent) => (
                      <option key={agent.id} value={agent.id}>{agent.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sim-tool">Tool</Label>
                  <Input id="sim-tool" value={simTool} onChange={(event) => setSimTool(event.target.value)} className="h-8 text-xs" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sim-args">Arguments</Label>
                <Textarea id="sim-args" rows={3} value={simArgs} onChange={(event) => setSimArgs(event.target.value)} className="font-mono text-[11px]" />
              </div>
              <Button size="sm" onClick={() => simulate.mutate()} disabled={simulate.isPending || !simAgent}>
                <Play className="h-3.5 w-3.5" /> {simulate.isPending ? "Evaluating…" : "Evaluate"}
              </Button>
              {simulation ? (
                <div className="rounded-lg border bg-background/60 p-3">
                  <div className="flex items-center justify-between">
                    <DecisionBadge decision={simulation.decision} />
                    <span className="font-mono text-[10px] text-muted-foreground">{simulation.reason_code}</span>
                  </div>
                  <p className="mt-2 text-[11px] leading-5 text-muted-foreground">{simulation.reason}</p>
                  <dl className="mt-2 space-y-1 border-t pt-2 text-[10px]">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Policy</dt>
                      <dd className="truncate font-mono">{simulation.policy_version ?? "none"}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Matched rule</dt>
                      <dd className="truncate font-mono">{simulation.matched_rule_id ?? "—"}</dd>
                    </div>
                  </dl>
                  {simulation.firewall_actions.length ? (
                    <p className="mt-2 border-t pt-2 text-[10px] text-muted-foreground">
                      {simulation.firewall_actions.map((finding) => finding.description).join(" · ")}
                    </p>
                  ) : null}
                  <p className="mt-2 text-[9.5px] text-muted-foreground">No side effects were persisted.</p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm"><GitBranch className="h-3.5 w-3.5" /> Versions</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {versions.isLoading ? (
                <TableSkeleton rows={3} />
              ) : (
                <div className="divide-y">
                  {versions.data?.versions.map((item) => (
                    <div key={item.id} className={`flex items-center gap-2 px-4 py-2.5 ${item.id === selectedVersionId ? "bg-primary/5" : ""}`}>
                      <button onClick={() => setSelectedVersionId(item.id)} className="min-w-0 flex-1 text-left">
                        <p className="font-mono text-[11px]">v{item.version}</p>
                        <p className="truncate text-[10px] text-muted-foreground">{item.changelog || "No changelog"}</p>
                      </button>
                      <Badge variant={item.is_published ? "success" : "secondary"} className="shrink-0 text-[9px]">
                        {item.is_published ? "published" : "draft"}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 shrink-0 px-1.5 text-[9.5px] text-muted-foreground"
                        onClick={() => rollback.mutate(item.id)}
                      >
                        Restore
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm"><Users className="h-3.5 w-3.5" /> Assigned agents</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-1">
              {assignedAgents.length === 0 ? (
                <p className="rounded-md border border-dashed p-3 text-center text-[10.5px] text-muted-foreground">
                  Not assigned. Agents using this policy are otherwise evaluated by their other bundles — or denied.
                </p>
              ) : (
                assignedAgents.map((agent) => (
                  <div key={agent.id} className="flex items-center gap-2 rounded-md border px-2 py-1.5">
                    <ShieldHalf className="h-3 w-3 text-muted-foreground" />
                    <Link href={`/dashboard/agents/${agent.id}`} className="flex-1 truncate text-[11px] hover:text-primary">
                      {agent.name}
                    </Link>
                    <button
                      onClick={() => unassign.mutate(agent.id)}
                      className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                      aria-label={`Unassign ${agent.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))
              )}
              <div className="flex gap-2 border-t pt-2.5">
                <select
                  value={agentToAssign}
                  onChange={(event) => setAgentToAssign(event.target.value)}
                  className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-[11px]"
                  aria-label="Agent to assign"
                >
                  <option value="">Select an agent…</option>
                  {(agents.data?.agents ?? [])
                    .filter((agent) => !assignedAgents.some((item) => item.id === agent.id))
                    .map((agent) => (
                      <option key={agent.id} value={agent.id}>{agent.name}</option>
                    ))}
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!agentToAssign || assign.isPending}
                  onClick={() => assign.mutate(agentToAssign)}
                >
                  <Plus className="h-3 w-3" /> Assign
                </Button>
              </div>
              <p className="text-[9.5px] leading-4 text-muted-foreground">
                Only published versions can be assigned. Publishing a new version does not retroactively change
                assignments until they are updated.
              </p>
            </CardContent>
          </Card>

          <div className="rounded-xl border bg-card p-3.5 text-[10.5px] leading-5 text-muted-foreground">
            <p className="font-medium text-foreground">Conflict resolution</p>
            <p className="mt-1">
              DENY wins over REQUIRE_APPROVAL and ALLOW regardless of priority. Among rules with the same effect,
              the highest priority provides the reported reason; ties break by rule id.
            </p>
            <p className="mt-2 text-[9.5px]">Created {formatDate(policy.data?.created_at ?? null)}</p>
          </div>
        </div>
      </div>
    </>
  );
}
