"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertOctagon, Pause, Play, Plus, Wallet } from "lucide-react";

import { EmptyState, ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, formatCents } from "@/lib/utils";
import type { Agent, Budget, Project, Tool } from "@/lib/types";

interface Usage {
  window_days: number;
  total_cents: number;
  by_kind: { kind: string; amount_cents: number; count: number }[];
}

export default function BudgetsPage() {
  const { orgId } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [scopeType, setScopeType] = useState("agent");
  const [scopeId, setScopeId] = useState("");
  const [period, setPeriod] = useState("monthly");
  const [limit, setLimit] = useState("2000");
  const [perRequest, setPerRequest] = useState("2000");
  const [threshold, setThreshold] = useState("500");

  const budgets = useQuery({
    queryKey: ["budgets", orgId],
    queryFn: () => api<{ budgets: Budget[] }>("/api/v1/budgets"),
    enabled: Boolean(orgId),
  });
  const usage = useQuery({
    queryKey: ["usage", orgId],
    queryFn: () => api<Usage>("/api/v1/usage?days=30"),
    enabled: Boolean(orgId),
  });
  const agents = useQuery({ queryKey: ["agents", "budget-scopes"], queryFn: () => api<{ agents: Agent[] }>("/api/v1/agents?page_size=100") });
  const projects = useQuery({ queryKey: ["projects", "budget-scopes"], queryFn: () => api<{ projects: Project[] }>("/api/v1/projects") });
  const tools = useQuery({ queryKey: ["tools", "budget-scopes"], queryFn: () => api<{ tools: Tool[] }>("/api/v1/tools?page_size=100") });

  const scopeOptions: { id: string; name: string }[] =
    scopeType === "agent"
      ? (agents.data?.agents ?? []).map((agent) => ({ id: agent.id, name: agent.name }))
      : scopeType === "project"
        ? (projects.data?.projects ?? []).map((project) => ({ id: project.id, name: project.name }))
        : scopeType === "tool"
          ? (tools.data?.tools ?? []).map((tool) => ({ id: tool.id, name: tool.name }))
          : orgId
            ? [{ id: orgId, name: "This organization" }]
            : [];

  const create = useMutation({
    mutationFn: () =>
      api<Budget>("/api/v1/budgets", {
        method: "POST",
        body: {
          scope_type: scopeType,
          scope_id: scopeId || scopeOptions[0]?.id,
          period,
          limit_cents: Math.round(Number(limit) * 100),
          per_request_limit_cents: Math.round(Number(perRequest) * 100),
          approval_threshold_cents: Math.round(Number(threshold) * 100),
        },
      }),
    onSuccess: () => {
      toast.success("Budget created");
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["budgets"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not create budget"),
  });

  const toggle = useMutation({
    mutationFn: ({ budget, suspend }: { budget: Budget; suspend: boolean }) =>
      api(`/api/v1/budgets/${budget.id}/${suspend ? "suspend" : "resume"}`, { method: "POST" }),
    onSuccess: (_data, variables) => {
      toast.success(variables.suspend ? "Budget suspended" : "Budget resumed");
      void queryClient.invalidateQueries({ queryKey: ["budgets"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Action failed"),
  });

  const emergencyStop = useMutation({
    mutationFn: () => api<{ suspended_budgets: number }>("/api/v1/budgets/emergency-stop", { method: "POST" }),
    onSuccess: (result) => {
      toast.success(`Emergency stop applied to ${result.suspended_budgets} budgets`);
      setConfirmStop(false);
      void queryClient.invalidateQueries({ queryKey: ["budgets"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Emergency stop failed"),
  });

  return (
    <>
      <PageHeader
        title="Budgets"
        description="Spending limits are enforced with transactional reservations in integer minor units. Concurrent requests cannot both consume the same balance."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmStop(true)}>
              <AlertOctagon className="h-3.5 w-3.5" /> Emergency stop
            </Button>
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> New budget
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] text-muted-foreground">Recorded usage (30d)</p>
            <p className="mt-1 text-xl font-semibold">{formatCents(usage.data?.total_cents ?? 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] text-muted-foreground">Active budgets</p>
            <p className="mt-1 text-xl font-semibold">
              {(budgets.data?.budgets ?? []).filter((budget) => !budget.suspended).length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] text-muted-foreground">Suspended budgets</p>
            <p className="mt-1 text-xl font-semibold">
              {(budgets.data?.budgets ?? []).filter((budget) => budget.suspended).length}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader className="pb-2"><CardTitle className="text-sm">Budgets</CardTitle></CardHeader>
        <CardContent className="p-0">
          {budgets.isLoading ? (
            <TableSkeleton rows={5} />
          ) : budgets.isError ? (
            <div className="p-4">
              <ErrorState message={budgets.error instanceof Error ? budgets.error.message : "Unknown error"} onRetry={() => void budgets.refetch()} />
            </div>
          ) : (budgets.data?.budgets.length ?? 0) === 0 ? (
            <EmptyState
              className="m-4"
              icon={<Wallet className="h-7 w-7" />}
              title="No budgets configured"
              description="Without a budget, spending policies can only rely on per-request rules. Add one to cap cumulative spend."
              action={<Button size="sm" onClick={() => setOpen(true)}><Plus className="h-3.5 w-3.5" /> New budget</Button>}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Scope</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead className="w-[220px]">Spent / limit</TableHead>
                  <TableHead className="text-right">Per request</TableHead>
                  <TableHead className="text-right">Approval above</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {budgets.data?.budgets.map((budget) => {
                  const pct = budget.limit_cents > 0 ? Math.min(100, Math.round((budget.spent_cents / budget.limit_cents) * 100)) : 0;
                  return (
                    <TableRow key={budget.id}>
                      <TableCell>
                        <p className="text-[11px] font-medium capitalize">{budget.scope_type}</p>
                        <p className="max-w-[180px] truncate font-mono text-[9.5px] text-muted-foreground">{budget.scope_id}</p>
                      </TableCell>
                      <TableCell className="text-[10.5px] capitalize">{budget.period}</TableCell>
                      <TableCell>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-mono">{formatCents(budget.spent_cents, budget.currency)}</span>
                          <span className="text-muted-foreground">{formatCents(budget.limit_cents, budget.currency)}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn("h-full rounded-full", pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-emerald-500")}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-[10.5px]">
                        {budget.per_request_limit_cents ? formatCents(budget.per_request_limit_cents, budget.currency) : "none"}
                      </TableCell>
                      <TableCell className="text-right font-mono text-[10.5px]">
                        {budget.approval_threshold_cents ? formatCents(budget.approval_threshold_cents, budget.currency) : "—"}
                      </TableCell>
                      <TableCell>
                        <Badge variant={budget.suspended ? "danger" : "success"} className="text-[9.5px]">
                          {budget.suspended ? "SUSPENDED" : "ACTIVE"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-[10.5px]"
                          onClick={() => toggle.mutate({ budget, suspend: !budget.suspended })}
                        >
                          {budget.suspended ? <><Play className="h-3 w-3" /> Resume</> : <><Pause className="h-3 w-3" /> Suspend</>}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {usage.data?.by_kind.length ? (
        <Card className="mt-4">
          <CardHeader className="pb-2"><CardTitle className="text-sm">Usage by kind (30 days)</CardTitle></CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {usage.data.by_kind.map((entry) => (
              <div key={entry.kind} className="rounded-lg border bg-background/50 p-3">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{entry.kind}</p>
                <p className="mt-1 text-sm font-semibold">{formatCents(entry.amount_cents)}</p>
                <p className="text-[9.5px] text-muted-foreground">{entry.count} records</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>New budget</DialogTitle>
            <DialogDescription>
              Amounts are entered in dollars and stored as integer cents. A per-request limit of 0 disables that check.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); create.mutate(); }} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="scope-type">Scope</Label>
                <select id="scope-type" value={scopeType} onChange={(event) => { setScopeType(event.target.value); setScopeId(""); }} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  <option value="agent">Agent</option>
                  <option value="project">Project</option>
                  <option value="tool">Tool</option>
                  <option value="org">Organization</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="scope-id">Target</Label>
                <select id="scope-id" value={scopeId || scopeOptions[0]?.id || ""} onChange={(event) => setScopeId(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  {scopeOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="period">Period</Label>
              <select id="period" value={period} onChange={(event) => setPeriod(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                <option value="daily">Daily</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="limit">Limit ($)</Label>
                <Input id="limit" type="number" min={0} step="0.01" value={limit} onChange={(event) => setLimit(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="per-request">Per request</Label>
                <Input id="per-request" type="number" min={0} step="0.01" value={perRequest} onChange={(event) => setPerRequest(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="threshold">Approval above</Label>
                <Input id="threshold" type="number" min={0} step="0.01" value={threshold} onChange={(event) => setThreshold(event.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={create.isPending}>Create budget</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmStop} onOpenChange={setConfirmStop}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Engage emergency spending stop?</DialogTitle>
            <DialogDescription>
              Every budget in this organization is suspended. New spending requests will be denied until each
              budget is resumed individually.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmStop(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => emergencyStop.mutate()} disabled={emergencyStop.isPending}>
              Suspend all budgets
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
