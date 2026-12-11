"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Activity, Building2, Database, ServerCog, ShieldAlert, Users } from "lucide-react";

import { EmptyState, ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/utils";

interface AdminOrg {
  id: string;
  name: string;
  slug: string;
  status: string;
  is_demo: boolean;
  agents: number;
  created_at: string;
}

interface AdminMetrics {
  organizations: number;
  users: number;
  agents: number;
  active_subscriptions: number;
  failed_jobs_30d: number;
}

interface AdminJob {
  id: string;
  job_type: string;
  status: string;
  attempts: number;
  last_error: string;
  created_at: string;
}

export default function AdminPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = Boolean(user?.is_super_admin);
  const [suspendTarget, setSuspendTarget] = useState<AdminOrg | null>(null);

  const metrics = useQuery({
    queryKey: ["admin", "metrics"],
    queryFn: () => api<AdminMetrics>("/api/v1/admin/metrics"),
    enabled: isAdmin,
  });
  const health = useQuery({
    queryKey: ["admin", "health"],
    queryFn: () => api<{ database: string; redis: string; checked_at: string }>("/api/v1/admin/health"),
    enabled: isAdmin,
    refetchInterval: 60_000,
  });
  const organizations = useQuery({
    queryKey: ["admin", "organizations"],
    queryFn: () => api<{ organizations: AdminOrg[] }>("/api/v1/admin/organizations"),
    enabled: isAdmin,
  });
  const users = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api<{ users: { id: string; email: string; full_name: string; is_active: boolean; is_super_admin: boolean; created_at: string }[] }>("/api/v1/admin/users"),
    enabled: isAdmin,
  });
  const jobs = useQuery({
    queryKey: ["admin", "jobs"],
    queryFn: () => api<{ jobs: AdminJob[] }>("/api/v1/admin/jobs?limit=20"),
    enabled: isAdmin,
  });

  const setOrgStatus = useMutation({
    mutationFn: ({ org, suspend }: { org: AdminOrg; suspend: boolean }) =>
      api(`/api/v1/admin/organizations/${org.id}/${suspend ? "suspend" : "activate"}`, {
        method: "POST",
        body: suspend ? { reason: "Suspended from platform admin" } : {},
      }),
    onSuccess: () => {
      toast.success("Organization status updated");
      setSuspendTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Action failed"),
  });

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Platform admin" description="Restricted area." />
        <EmptyState
          icon={<ShieldAlert className="h-7 w-7" />}
          title="Super administrator access required"
          description="This page is available only to platform super administrators. Your account does not have that flag."
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Platform admin"
        description="Cross-organization operational view. These endpoints are authorized by a super-admin flag, not by organization membership."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Organizations" value={metrics.data?.organizations ?? "—"} icon={<Building2 className="h-3.5 w-3.5" />} />
        <StatCard label="Users" value={metrics.data?.users ?? "—"} icon={<Users className="h-3.5 w-3.5" />} />
        <StatCard label="Agents" value={metrics.data?.agents ?? "—"} icon={<Activity className="h-3.5 w-3.5" />} />
        <StatCard label="Active subscriptions" value={metrics.data?.active_subscriptions ?? "—"} />
        <StatCard
          label="Failed jobs (30d)"
          value={metrics.data?.failed_jobs_30d ?? "—"}
          tone={metrics.data?.failed_jobs_30d ? "danger" : "success"}
          icon={<ServerCog className="h-3.5 w-3.5" />}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Organizations</CardTitle></CardHeader>
          <CardContent className="p-0">
            {organizations.isLoading ? (
              <TableSkeleton rows={4} />
            ) : organizations.isError ? (
              <div className="p-4"><ErrorState message={organizations.error instanceof Error ? organizations.error.message : "Unknown error"} /></div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Organization</TableHead>
                    <TableHead className="text-right">Agents</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="w-24" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {organizations.data?.organizations.map((org) => (
                    <TableRow key={org.id}>
                      <TableCell>
                        <p className="text-[11px] font-medium">{org.name}</p>
                        <p className="font-mono text-[9.5px] text-muted-foreground">{org.slug}</p>
                      </TableCell>
                      <TableCell className="text-right font-mono text-[11px]">{org.agents}</TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Badge variant={org.status === "ACTIVE" ? "success" : "danger"} className="text-[9px]">{org.status}</Badge>
                          {org.is_demo ? <Badge variant="secondary" className="text-[9px]">demo</Badge> : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-[10px] text-muted-foreground">{formatDate(org.created_at)}</TableCell>
                      <TableCell>
                        {org.status === "ACTIVE" ? (
                          <Button variant="ghost" size="sm" className="h-7 text-[10px] text-red-500" onClick={() => setSuspendTarget(org)}>
                            Suspend
                          </Button>
                        ) : (
                          <Button variant="ghost" size="sm" className="h-7 text-[10px]" onClick={() => setOrgStatus.mutate({ org, suspend: false })}>
                            Activate
                          </Button>
                        )}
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
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-sm"><Database className="h-3.5 w-3.5" /> Dependencies</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">PostgreSQL</span>
                <Badge variant={health.data?.database === "ok" ? "success" : "danger"}>{health.data?.database ?? "—"}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Redis</span>
                <Badge variant={health.data?.redis === "ok" ? "success" : "warning"}>{health.data?.redis ?? "—"}</Badge>
              </div>
              <p className="pt-1 text-[9.5px] text-muted-foreground">Checked {formatDate(health.data?.checked_at ?? null)}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Background jobs</CardTitle></CardHeader>
            <CardContent className="p-0">
              {(jobs.data?.jobs.length ?? 0) === 0 ? (
                <p className="p-4 text-[10.5px] text-muted-foreground">No background jobs recorded.</p>
              ) : (
                <div className="divide-y">
                  {jobs.data?.jobs.slice(0, 6).map((job) => (
                    <div key={job.id} className="flex items-center justify-between px-4 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[10px]">{job.job_type}</p>
                        <p className="truncate text-[9px] text-muted-foreground">{job.last_error || `${job.attempts} attempts`}</p>
                      </div>
                      <Badge variant={job.status === "FAILED" ? "danger" : job.status === "RUNNING" ? "warning" : "success"} className="shrink-0 text-[9px]">
                        {job.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader className="pb-2"><CardTitle className="text-sm">Users</CardTitle></CardHeader>
        <CardContent className="p-0">
          {users.isLoading ? (
            <TableSkeleton rows={4} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead>Super admin</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.data?.users.map((account) => (
                  <TableRow key={account.id}>
                    <TableCell>
                      <p className="text-[11px]">{account.full_name || "—"}</p>
                      <p className="text-[10px] text-muted-foreground">{account.email}</p>
                    </TableCell>
                    <TableCell><Badge variant={account.is_active ? "success" : "danger"} className="text-[9px]">{account.is_active ? "yes" : "no"}</Badge></TableCell>
                    <TableCell>{account.is_super_admin ? <Badge className="text-[9px]">super admin</Badge> : <span className="text-[10px] text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-[10px] text-muted-foreground">{formatDate(account.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(suspendTarget)} onOpenChange={(open) => !open && setSuspendTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Suspend {suspendTarget?.name}?</DialogTitle>
            <DialogDescription>
              The organization status changes to SUSPENDED. Its members and agents are not deleted; access checks
              and gateway behavior for suspended organizations should be reviewed before relying on this.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendTarget(null)}>Cancel</Button>
            <Button variant="destructive" onClick={() => suspendTarget && setOrgStatus.mutate({ org: suspendTarget, suspend: true })}>
              Suspend organization
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
