"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Gauge,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Timer,
  Wallet,
} from "lucide-react";

import { DecisionBadge } from "@/components/app/decision-badge";
import { DecisionChart } from "@/components/app/decision-chart";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, formatDate, formatNumber, relativeTime } from "@/lib/utils";
import type { Agent, Approval, AuditEvent, GatewayStatus, Overview, TimeseriesPoint } from "@/lib/types";

export default function DashboardOverviewPage() {
  const { orgId, user } = useAuth();
  const queryClient = useQueryClient();
  const [days, setDays] = useState(30);

  const overview = useQuery({
    queryKey: ["overview", orgId, days],
    queryFn: () => api<Overview>(`/api/v1/analytics/overview?days=${days}`),
    enabled: Boolean(orgId),
  });
  const timeseries = useQuery({
    queryKey: ["timeseries", orgId],
    queryFn: () => api<{ series: TimeseriesPoint[] }>("/api/v1/analytics/timeseries?days=14"),
    enabled: Boolean(orgId),
  });
  const events = useQuery({
    queryKey: ["recent-events", orgId],
    queryFn: () => api<{ events: AuditEvent[] }>("/api/v1/analytics/recent-events?limit=8"),
    enabled: Boolean(orgId),
  });
  const approvals = useQuery({
    queryKey: ["approvals", "pending", orgId],
    queryFn: () => api<{ approvals: Approval[] }>("/api/v1/approvals?status=PENDING&page_size=5"),
    enabled: Boolean(orgId),
  });
  const gateway = useQuery({
    queryKey: ["gateway-status", orgId],
    queryFn: () => api<GatewayStatus>("/api/v1/gateway/status"),
    enabled: Boolean(orgId),
  });
  const agents = useQuery({
    queryKey: ["agents", "all-names", orgId],
    queryFn: () => api<{ agents: Agent[] }>("/api/v1/agents?page_size=100"),
    enabled: Boolean(orgId),
  });

  const agentNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const agent of agents.data?.agents ?? []) map[agent.id] = agent.name;
    return map;
  }, [agents.data]);

  function refreshAll() {
    void queryClient.invalidateQueries();
  }

  const data = overview.data;
  const error = overview.error;

  return (
    <>
      <PageHeader
        title={`Welcome back${user?.full_name ? `, ${user.full_name.split(" ")[0]}` : ""}`}
        description="Every number on this page is computed from persisted authorization, execution and usage records — no placeholder metrics."
        actions={
          <>
            <select
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              className="h-8 rounded-md border border-input bg-background px-2 text-[11px]"
              aria-label="Time window"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <Button variant="outline" size="sm" onClick={refreshAll}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
          </>
        }
      />

      {error ? (
        <ErrorState
          message={error instanceof Error ? error.message : "Unknown error"}
          onRetry={() => void overview.refetch()}
        />
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Authorization requests"
          value={data ? formatNumber(data.total_authorization_requests) : "—"}
          hint={`${days}-day window`}
          icon={<Activity className="h-3.5 w-3.5" />}
        />
        <StatCard
          label="Denied actions"
          value={data ? formatNumber(data.denied_actions) : "—"}
          hint={
            data && data.total_authorization_requests
              ? `${Math.round((data.denied_actions / data.total_authorization_requests) * 100)}% of requests`
              : "No requests yet"
          }
          icon={<ShieldAlert className="h-3.5 w-3.5" />}
          tone="danger"
        />
        <StatCard
          label="Pending approvals"
          value={data ? formatNumber(data.pending_approvals) : "—"}
          hint="Blocked until a human decides"
          icon={<ClipboardCheck className="h-3.5 w-3.5" />}
          tone="warning"
        />
        <StatCard
          label="Active agents"
          value={data ? `${data.active_agents}/${data.registered_agents}` : "—"}
          hint={`${data?.protected_tools ?? 0} protected tools`}
          icon={<Bot className="h-3.5 w-3.5" />}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle className="text-sm">Authorization decisions</CardTitle>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Daily counts by outcome, last 14 days</p>
            </div>
            <Badge variant="secondary" className="font-mono text-[10px]">
              observed
            </Badge>
          </CardHeader>
          <CardContent className="pt-2">
            {timeseries.isLoading ? (
              <div className="h-64 animate-pulse rounded-lg bg-muted" />
            ) : timeseries.data && timeseries.data.series.some((point) => point.total > 0) ? (
              <DecisionChart data={timeseries.data.series} />
            ) : (
              <EmptyState
                className="h-64 border-0 bg-transparent"
                icon={<Activity className="h-7 w-7" />}
                title="No decisions in this window"
                description="Route a tool call through the gateway or run the playground to generate real decisions."
                action={
                  <Button asChild size="sm" variant="outline">
                    <Link href="/dashboard/playground">Open playground</Link>
                  </Button>
                }
              />
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm">Gateway status</CardTitle>
              <span className="flex items-center gap-1.5 text-[10px] text-emerald-600 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {gateway.data?.enforcement ?? "default-deny"}
              </span>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">Kill switch</span>
                <Badge variant={gateway.data?.kill_switch ? "danger" : "success"}>
                  {gateway.data?.kill_switch ? "ENGAGED" : "off"}
                </Badge>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">Decisions recorded</span>
                <span className="font-mono">{formatNumber(gateway.data?.decisions_recorded ?? 0)}</span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">Protected tools</span>
                <span className="font-mono">{gateway.data?.protected_tools ?? 0}</span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">Active agents</span>
                <span className="font-mono">{gateway.data?.active_agents ?? 0}</span>
              </div>
              <Button asChild variant="outline" size="sm" className="mt-1 w-full">
                <Link href="/dashboard/settings">
                  Gateway controls <ArrowRight className="h-3 w-3" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Latency</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-1">
              {[
                { label: "Authorization", stats: data?.authorization_latency_ms },
                { label: "Execution", stats: data?.execution_latency_ms },
              ].map(({ label, stats }) => (
                <div key={label}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Timer className="h-3 w-3" /> {label}
                    </span>
                    <span className="font-mono">{stats?.count ?? 0} samples</span>
                  </div>
                  <div className="mt-1 grid grid-cols-3 gap-1 text-center">
                    {(["p50", "p95", "p99"] as const).map((key) => (
                      <div key={key} className="rounded-md bg-muted/50 px-1 py-1">
                        <p className="text-[9px] uppercase text-muted-foreground">{key}</p>
                        <p className="font-mono text-[10.5px]">{stats?.[key] ?? 0}ms</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <p className="text-[10px] leading-4 text-muted-foreground">
                Measured in this environment only. Not a published benchmark.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm">Recent decisions</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/audit">
                Full audit log <ArrowRight className="h-3 w-3" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {events.isLoading ? (
              <TableSkeleton rows={6} />
            ) : (events.data?.events.length ?? 0) === 0 ? (
              <EmptyState
                className="m-4"
                icon={<ShieldCheck className="h-7 w-7" />}
                title="No audit events yet"
                description="Decisions are recorded the first time an agent calls a protected tool."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>Agent</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Decision</TableHead>
                    <TableHead className="text-right">Latency</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.data?.events.map((event) => (
                    <TableRow key={event.id}>
                      <TableCell className="whitespace-nowrap text-[10.5px] text-muted-foreground">
                        {relativeTime(event.created_at)}
                      </TableCell>
                      <TableCell className="max-w-[140px] truncate text-[11px]">
                        {event.agent_id ? agentNames[event.agent_id] ?? event.agent_id.slice(0, 14) : "—"}
                      </TableCell>
                      <TableCell className="max-w-[180px] truncate font-mono text-[10.5px]">{event.action}</TableCell>
                      <TableCell><DecisionBadge decision={event.decision} /></TableCell>
                      <TableCell className="text-right font-mono text-[10.5px] text-muted-foreground">
                        {event.latency_ms}ms
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm">Awaiting approval</CardTitle>
              <Badge variant="warning">{approvals.data?.approvals.length ?? 0}</Badge>
            </CardHeader>
            <CardContent className="space-y-2 pt-1">
              {(approvals.data?.approvals.length ?? 0) === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-center text-[11px] text-muted-foreground">
                  Nothing is waiting on a human.
                </p>
              ) : (
                approvals.data?.approvals.map((approval) => (
                  <Link
                    key={approval.id}
                    href="/dashboard/approvals"
                    className="block rounded-lg border bg-background/50 p-2.5 transition-colors hover:border-primary/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-mono text-[10.5px]">{approval.tool_name}</p>
                      <span className="shrink-0 text-[9.5px] text-muted-foreground">
                        {relativeTime(approval.created_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">
                      {agentNames[approval.agent_id] ?? approval.agent_id} · {approval.reason}
                    </p>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <Link href="/dashboard/incidents" className="rounded-xl border bg-card p-3.5 hover:border-primary/40">
              <Siren className="h-4 w-4 text-amber-500" />
              <p className="mt-2 text-lg font-semibold">{data?.open_security_incidents ?? 0}</p>
              <p className="text-[10px] text-muted-foreground">Open incidents</p>
            </Link>
            <Link href="/dashboard/budgets" className="rounded-xl border bg-card p-3.5 hover:border-primary/40">
              <Wallet className="h-4 w-4 text-primary" />
              <p className="mt-2 text-lg font-semibold">
                ${((data?.usage_estimated_cents ?? 0) / 100).toFixed(2)}
              </p>
              <p className="text-[10px] text-muted-foreground">Recorded usage</p>
            </Link>
          </div>

          <div className="rounded-xl border bg-card p-3.5 text-[10.5px] leading-5 text-muted-foreground">
            <p className="flex items-center gap-1.5 font-medium text-foreground">
              <Gauge className="h-3.5 w-3.5 text-primary" /> Reading this page
            </p>
            <p className="mt-1">
              A DENY here means the gateway refused the action and did not invoke the tool.{" "}
              <CheckCircle2 className="inline h-3 w-3 text-emerald-500" /> ALLOW counts are not proof of correct
              business behavior, only that policy permitted the call.
            </p>
          </div>
        </div>
      </div>

      <p className="mt-4 text-[10px] text-muted-foreground">
        Data computed at {data ? formatDate(new Date().toISOString()) : "—"} · {data?.note}
      </p>
    </>
  );
}
