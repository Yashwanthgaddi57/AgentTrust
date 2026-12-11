"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, ClipboardCopy, Power, ShieldAlert, Trash2, UserPlus, Users } from "lucide-react";

import { ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatCents, formatDate } from "@/lib/utils";
import type { GatewayStatus, Organization, Project } from "@/lib/types";

interface Member {
  id: string;
  user_id: string;
  role: string;
  status: string;
  joined_at: string;
  email: string | null;
  full_name: string | null;
}

interface Subscription {
  status: string;
  provider: string;
  trial_until: string | null;
  current_period_end: string | null;
  plan: {
    slug: string;
    name: string;
    price_monthly_cents: number;
    features: string[];
    limits: Record<string, number | null>;
  } | null;
}

const roles = ["OWNER", "ADMIN", "DEVELOPER", "ANALYST", "APPROVER", "VIEWER"];

export default function SettingsPage() {
  const { orgId, refresh } = useAuth();
  const queryClient = useQueryClient();
  const [orgName, setOrgName] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("DEVELOPER");
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [killConfirm, setKillConfirm] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [planSlug, setPlanSlug] = useState("");

  const org = useQuery({
    queryKey: ["current-org", orgId],
    queryFn: () => api<Organization>("/api/v1/organizations/current"),
    enabled: Boolean(orgId),
  });
  const members = useQuery({
    queryKey: ["members", orgId],
    queryFn: () => api<{ members: Member[] }>("/api/v1/members"),
    enabled: Boolean(orgId),
  });
  const projects = useQuery({
    queryKey: ["projects", orgId],
    queryFn: () => api<{ projects: Project[] }>("/api/v1/projects"),
    enabled: Boolean(orgId),
  });
  const subscription = useQuery({
    queryKey: ["subscription", orgId],
    queryFn: () => api<Subscription>("/api/v1/subscriptions/current"),
    enabled: Boolean(orgId),
  });
  const plans = useQuery({
    queryKey: ["plans"],
    queryFn: () => api<{ plans: { slug: string; name: string; price_monthly_cents: number }[] }>("/api/v1/subscriptions/plans"),
  });
  const gateway = useQuery({
    queryKey: ["gateway-status", orgId],
    queryFn: () => api<GatewayStatus>("/api/v1/gateway/status"),
    enabled: Boolean(orgId),
  });

  useEffect(() => {
    if (org.data?.name) setOrgName(org.data.name);
  }, [org.data]);

  useEffect(() => {
    if (subscription.data?.plan?.slug) setPlanSlug(subscription.data.plan.slug);
  }, [subscription.data]);

  const saveOrg = useMutation({
    mutationFn: () => api("/api/v1/organizations/current", { method: "PATCH", body: { name: orgName } }),
    onSuccess: () => {
      toast.success("Workspace updated");
      void queryClient.invalidateQueries({ queryKey: ["current-org"] });
      void refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not update workspace"),
  });

  const invite = useMutation({
    mutationFn: () =>
      api<{ invite_token: string }>("/api/v1/members/invite", {
        method: "POST",
        body: { email: inviteEmail, role: inviteRole },
      }),
    onSuccess: (data) => {
      setInviteToken(data.invite_token);
      void queryClient.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not invite member"),
  });

  const changeRole = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: string }) =>
      api(`/api/v1/members/${memberId}`, { method: "PATCH", body: { role } }),
    onSuccess: () => {
      toast.success("Role updated");
      void queryClient.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not update role"),
  });

  const removeMember = useMutation({
    mutationFn: (memberId: string) => api(`/api/v1/members/${memberId}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Member removed");
      void queryClient.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not remove member"),
  });

  const createProject = useMutation({
    mutationFn: () =>
      api<Project>("/api/v1/projects", {
        method: "POST",
        body: { name: projectName, description: projectDescription },
      }),
    onSuccess: () => {
      toast.success("Project created");
      setProjectOpen(false);
      setProjectName("");
      setProjectDescription("");
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not create project"),
  });

  const killSwitch = useMutation({
    mutationFn: (enabled: boolean) =>
      api("/api/v1/gateway/kill-switch", { method: "POST", body: { enabled } }),
    onSuccess: () => {
      toast.success("Gateway control updated");
      setKillConfirm(false);
      void queryClient.invalidateQueries({ queryKey: ["gateway-status"] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not update the gateway"),
  });

  const changePlan = useMutation({
    mutationFn: () =>
      api("/api/v1/subscriptions/change", { method: "POST", body: { plan_slug: planSlug } }),
    onSuccess: () => {
      toast.success("Plan changed", { description: "Sandbox billing only — no payment was processed." });
      void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not change plan"),
  });

  return (
    <>
      <PageHeader
        title="Settings"
        description="Workspace-level configuration. Agent credentials, policies and audit retention are scoped to this organization."
      />

      <Tabs defaultValue="general">
        <TabsList className="mb-4">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="projects">Projects</TabsTrigger>
          <TabsTrigger value="gateway">Gateway</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
        </TabsList>

        <TabsContent value="general">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm"><Building2 className="h-4 w-4" /> Organization</CardTitle>
              <CardDescription>Shown in the workspace switcher and on agent passports.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {org.isError ? (
                <ErrorState message={org.error instanceof Error ? org.error.message : "Could not load organization"} />
              ) : (
                <form onSubmit={(event) => { event.preventDefault(); saveOrg.mutate(); }} className="max-w-md space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="org-name">Workspace name</Label>
                    <Input id="org-name" value={orgName} onChange={(event) => setOrgName(event.target.value)} />
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-[11px]">
                    <div>
                      <p className="text-muted-foreground">Slug</p>
                      <p className="font-mono">{org.data?.slug ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Your role</p>
                      <p className="font-mono">{org.data?.role ?? "—"}</p>
                    </div>
                  </div>
                  <Button type="submit" size="sm" disabled={saveOrg.isPending || orgName === org.data?.name}>
                    Save changes
                  </Button>
                </form>
              )}
              <Separator />
              <div className="text-[11px] text-muted-foreground">
                <p className="font-medium text-foreground">Data isolation</p>
                <p className="mt-1">
                  Every query is scoped by the authenticated organization. Changing the workspace in the top bar
                  changes the scope of all dashboard queries.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="members">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm"><Users className="h-4 w-4" /> Members</CardTitle>
                <CardDescription>Roles determine who can manage policy, decide approvals and read audit data.</CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={() => { setInviteOpen(true); setInviteToken(null); setInviteEmail(""); }}>
                <UserPlus className="h-3.5 w-3.5" /> Invite
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {members.isLoading ? (
                <TableSkeleton rows={3} />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Member</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Joined</TableHead>
                      <TableHead className="w-8" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {members.data?.members.map((member) => (
                      <TableRow key={member.id}>
                        <TableCell>
                          <p className="text-[11px] font-medium">{member.full_name || member.email}</p>
                          <p className="text-[10px] text-muted-foreground">{member.email}</p>
                        </TableCell>
                        <TableCell>
                          <select
                            value={member.role}
                            onChange={(event) => changeRole.mutate({ memberId: member.id, role: event.target.value })}
                            className="h-7 rounded-md border border-input bg-background px-1.5 text-[10.5px]"
                            aria-label={`Role for ${member.email}`}
                          >
                            {roles.map((role) => <option key={role} value={role}>{role}</option>)}
                          </select>
                        </TableCell>
                        <TableCell className="text-[10.5px] text-muted-foreground">{formatDate(member.joined_at)}</TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground"
                            aria-label={`Remove ${member.email}`}
                            onClick={() => removeMember.mutate(member.id)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="projects">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-sm">Projects</CardTitle>
                <CardDescription>Agents and tools belong to a project with its own environments.</CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={() => setProjectOpen(true)}>New project</Button>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y">
                {projects.data?.projects.map((project) => (
                  <div key={project.id} className="flex items-center justify-between px-4 py-3">
                    <div>
                      <p className="text-[11px] font-medium">{project.name}</p>
                      <p className="text-[10px] text-muted-foreground">{project.description || "No description"}</p>
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground">{project.slug}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="gateway">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm"><Power className="h-4 w-4" /> Kill switch</CardTitle>
                <CardDescription>
                  When engaged, the gateway denies every action for this organization regardless of policy.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="text-[11px] font-medium">Deny all agent actions</p>
                    <p className="text-[10px] text-muted-foreground">
                      Current: {gateway.data?.kill_switch ? "ENGAGED" : "not engaged"}
                    </p>
                  </div>
                  <Switch
                    checked={Boolean(gateway.data?.kill_switch)}
                    onCheckedChange={(checked) => {
                      if (checked) setKillConfirm(true);
                      else killSwitch.mutate(false);
                    }}
                  />
                </div>
                <div className="rounded-md border border-amber-500/25 bg-amber-500/5 p-3 text-[10.5px] leading-5 text-muted-foreground">
                  <span className="flex items-center gap-1.5 font-medium text-foreground"><ShieldAlert className="h-3.5 w-3.5 text-amber-500" /> Fail closed</span>
                  The kill switch is auditable. It does not revoke credentials; it changes the decision outcome.
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-sm">Gateway state</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-[11px]">
                {[
                  ["Enforcement", gateway.data?.enforcement ?? "—"],
                  ["Active agents", String(gateway.data?.active_agents ?? 0)],
                  ["Protected tools", String(gateway.data?.protected_tools ?? 0)],
                  ["Decisions recorded", String(gateway.data?.decisions_recorded ?? 0)],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between border-b pb-2 last:border-0">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-mono">{value}</span>
                  </div>
                ))}
                <p className="pt-1 text-[10px] leading-4 text-muted-foreground">
                  The gateway process must be running for agent tool calls to resolve. If it is unreachable, calls
                  fail — they do not fall back to direct execution.
                </p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="billing">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Plan</CardTitle>
              <CardDescription>Billing is sandboxed: changing a plan records an event and processes no payment.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {subscription.isLoading ? (
                <TableSkeleton rows={2} />
              ) : subscription.isError ? (
                <ErrorState message={subscription.error instanceof Error ? subscription.error.message : "Could not load subscription"} />
              ) : (
                <>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-lg font-semibold">{subscription.data?.plan?.name ?? "No plan"}</p>
                      <div className="text-[11px] text-muted-foreground">
                        {subscription.data?.plan ? `${formatCents(subscription.data.plan.price_monthly_cents)} / month` : "—"} ·{" "}
                        <Badge variant="secondary" className="text-[9px]">{subscription.data?.provider ?? "sandbox"}</Badge>
                      </div>
                    </div>
                    <div className="flex items-end gap-2">
                      <select value={planSlug} onChange={(event) => setPlanSlug(event.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-[11px]" aria-label="Plan">
                        {(plans.data?.plans ?? []).map((plan) => (
                          <option key={plan.slug} value={plan.slug}>{plan.name}</option>
                        ))}
                      </select>
                      <Button size="sm" variant="outline" onClick={() => changePlan.mutate()} disabled={changePlan.isPending}>
                        Change plan
                      </Button>
                    </div>
                  </div>
                  <Separator />
                  <div className="grid gap-3 text-[11px] sm:grid-cols-2">
                    {Object.entries(subscription.data?.plan?.limits ?? {}).map(([key, value]) => (
                      <div key={key} className="flex items-center justify-between rounded-md border px-3 py-2">
                        <span className="capitalize text-muted-foreground">{key.replace(/_/g, " ")}</span>
                        <span className="font-mono">{value === null ? "unlimited" : value}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Enterprise plans require a custom agreement and cannot be selected here.
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Invite a member</DialogTitle>
            <DialogDescription>
              Email delivery is not configured. The invitation token is returned once so you can deliver it out of band.
            </DialogDescription>
          </DialogHeader>
          {inviteToken ? (
            <div className="space-y-3">
              <p className="text-[11px] text-muted-foreground">Share this token with {inviteEmail}. It expires in 7 days.</p>
              <div className="relative">
                <pre className="overflow-auto rounded-md bg-muted p-3 pr-10 font-mono text-[10px]">{inviteToken}</pre>
                <button
                  onClick={() => { void navigator.clipboard.writeText(inviteToken); toast.success("Invite token copied"); }}
                  className="absolute right-2 top-2 rounded border bg-background p-1.5 text-muted-foreground hover:text-foreground"
                  aria-label="Copy invite token"
                >
                  <ClipboardCopy className="h-3.5 w-3.5" />
                </button>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setInviteOpen(false)}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={(event) => { event.preventDefault(); invite.mutate(); }} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="invite-email">Email</Label>
                <Input id="invite-email" type="email" required value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invite-role">Role</Label>
                <select id="invite-role" value={inviteRole} onChange={(event) => setInviteRole(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  {roles.filter((role) => role !== "OWNER").map((role) => <option key={role} value={role}>{role}</option>)}
                </select>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={invite.isPending}>Create invitation</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={projectOpen} onOpenChange={setProjectOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>Development, staging and production environments are created automatically.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); createProject.mutate(); }} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="project-name">Name</Label>
              <Input id="project-name" required value={projectName} onChange={(event) => setProjectName(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-desc">Description</Label>
              <Input id="project-desc" value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProjectOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createProject.isPending}>Create project</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={killConfirm} onOpenChange={setKillConfirm}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Deny every agent action?</DialogTitle>
            <DialogDescription>
              This engages the organization-wide kill switch. All gateway requests will be denied until it is
              turned off. In-flight executions are not interrupted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setKillConfirm(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => killSwitch.mutate(true)} disabled={killSwitch.isPending}>
              Engage kill switch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
