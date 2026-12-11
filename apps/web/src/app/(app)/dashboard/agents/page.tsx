"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bot, ChevronLeft, ChevronRight, MoreHorizontal, Plus, Search, ShieldOff, ShieldCheck } from "lucide-react";

import { EmptyState, ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, relativeTime } from "@/lib/utils";
import type { Agent, Policy, Project, Tool } from "@/lib/types";

const statusVariant = (status: string) =>
  status === "ACTIVE" ? "success" : status === "SUSPENDED" ? "warning" : "danger";

export default function AgentsPage() {
  const { orgId } = useAuth();
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<Agent | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("");
  const [environment, setEnvironment] = useState("development");
  const [framework, setFramework] = useState("generic");
  const [risk, setRisk] = useState("MEDIUM");
  const [selectedTools, setSelectedTools] = useState<string[]>([]);

  const agents = useQuery({
    queryKey: ["agents", orgId, q, status, page],
    queryFn: () =>
      api<{ agents: Agent[]; total: number; page: number; page_size: number }>(
        `/api/v1/agents?page=${page}&page_size=20${q ? `&q=${encodeURIComponent(q)}` : ""}${status ? `&status=${status}` : ""}`,
      ),
    enabled: Boolean(orgId),
  });
  const projects = useQuery({
    queryKey: ["projects", orgId],
    queryFn: () => api<{ projects: Project[] }>("/api/v1/projects"),
    enabled: Boolean(orgId),
  });
  const tools = useQuery({
    queryKey: ["tools", "all", orgId],
    queryFn: () => api<{ tools: Tool[] }>("/api/v1/tools?page_size=100"),
    enabled: Boolean(orgId),
  });
  const policies = useQuery({
    queryKey: ["policies", "all", orgId],
    queryFn: () => api<{ policies: Policy[] }>("/api/v1/policies"),
    enabled: Boolean(orgId),
  });

  const defaultProject = projects.data?.projects[0]?.id ?? "";
  const effectiveProject = projectId || defaultProject;
  const totalPages = Math.max(1, Math.ceil((agents.data?.total ?? 0) / 20));

  const createAgent = useMutation({
    mutationFn: () =>
      api<Agent>("/api/v1/agents", {
        method: "POST",
        body: {
          name,
          description,
          project_id: effectiveProject,
          environment,
          framework,
          risk_classification: risk,
          allowed_tools: selectedTools,
        },
      }),
    onSuccess: () => {
      toast.success("Agent registered", { description: "Issue a credential before it can call the gateway." });
      setCreateOpen(false);
      setName("");
      setDescription("");
      setSelectedTools([]);
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not register agent"),
  });

  const setAgentStatus = useMutation({
    mutationFn: ({ agent, action }: { agent: Agent; action: "suspend" | "activate" | "revoke" }) =>
      api(`/api/v1/agents/${agent.id}/${action}`, { method: "POST" }),
    onSuccess: (_data, variables) => {
      toast.success(`Agent ${variables.action === "revoke" ? "revoked" : variables.action === "suspend" ? "suspended" : "activated"}`);
      setRevokeTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Action failed"),
  });

  const selectedToolNames = useMemo(
    () => new Set(selectedTools),
    [selectedTools],
  );

  function toggleTool(toolName: string) {
    setSelectedTools((current) =>
      current.includes(toolName) ? current.filter((value) => value !== toolName) : [...current, toolName],
    );
  }

  return (
    <>
      <PageHeader
        title="Agents"
        description="Each agent is an identity with an owner, an environment and an explicit set of protected tools. No tool is available unless it is assigned here."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Register agent
          </Button>
        }
      />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setPage(1);
            }}
            placeholder="Search by agent name…"
            className="h-8 pl-8 text-xs"
          />
        </div>
        <select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          className="h-8 rounded-md border border-input bg-background px-2 text-[11px]"
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="REVOKED">Revoked</option>
        </select>
        <span className="text-[11px] text-muted-foreground sm:ml-auto">
          {agents.data?.total ?? 0} agent{(agents.data?.total ?? 0) === 1 ? "" : "s"}
        </span>
      </div>

      <Card>
        {agents.isLoading ? (
          <TableSkeleton rows={6} />
        ) : agents.isError ? (
          <div className="p-4">
            <ErrorState
              message={agents.error instanceof Error ? agents.error.message : "Unknown error"}
              onRetry={() => void agents.refetch()}
            />
          </div>
        ) : (agents.data?.agents.length ?? 0) === 0 ? (
          <EmptyState
            className="border-0"
            icon={<Bot className="h-7 w-7" />}
            title={q || status ? "No agents match these filters" : "No agents yet"}
            description="Register an agent, assign tools, then issue a short-lived credential the agent can present to the gateway."
            action={
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Register agent
              </Button>
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Agent</TableHead>
                <TableHead>Environment</TableHead>
                <TableHead>Risk</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Tools</TableHead>
                <TableHead>Last active</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {agents.data?.agents.map((agent) => (
                <TableRow key={agent.id}>
                  <TableCell>
                    <Link href={`/dashboard/agents/${agent.id}`} className="group block">
                      <span className="text-xs font-medium group-hover:text-primary">{agent.name}</span>
                      <span className="block text-[10px] text-muted-foreground">
                        {agent.framework} · v{agent.version}
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="text-[11px] capitalize">{agent.environment}</TableCell>
                  <TableCell>
                    <Badge
                      variant={agent.risk_classification === "CRITICAL" || agent.risk_classification === "HIGH" ? "danger" : "secondary"}
                      className="text-[9.5px]"
                    >
                      {agent.risk_classification}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant(agent.status)} className="text-[9.5px]">{agent.status}</Badge>
                  </TableCell>
                  <TableCell className="text-right font-mono text-[11px]">{agent.allowed_tools.length}</TableCell>
                  <TableCell className="whitespace-nowrap text-[10.5px] text-muted-foreground">
                    {agent.last_active_at ? relativeTime(agent.last_active_at) : "never"}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Actions for ${agent.name}`}>
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link href={`/dashboard/agents/${agent.id}`} className="text-xs">Open agent</Link>
                        </DropdownMenuItem>
                        {agent.status === "ACTIVE" ? (
                          <DropdownMenuItem
                            className="gap-2 text-xs"
                            onSelect={() => setAgentStatus.mutate({ agent, action: "suspend" })}
                          >
                            <ShieldOff className="h-3.5 w-3.5" /> Suspend
                          </DropdownMenuItem>
                        ) : agent.status === "SUSPENDED" ? (
                          <DropdownMenuItem
                            className="gap-2 text-xs"
                            onSelect={() => setAgentStatus.mutate({ agent, action: "activate" })}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" /> Activate
                          </DropdownMenuItem>
                        ) : null}
                        {agent.status !== "REVOKED" ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="gap-2 text-xs text-red-500 focus:text-red-500"
                              onSelect={() => setRevokeTarget(agent)}
                            >
                              <ShieldOff className="h-3.5 w-3.5" /> Revoke permanently
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {totalPages > 1 ? (
        <div className="mt-3 flex items-center justify-between">
          <p className="text-[11px] text-muted-foreground">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
              <ChevronLeft className="h-3.5 w-3.5" /> Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Register an agent</DialogTitle>
            <DialogDescription>
              The agent receives an identity, not downstream credentials. Assign only the tools it needs.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!effectiveProject) {
                toast.error("Create a project before registering an agent.");
                return;
              }
              createAgent.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="agent-name">Name</Label>
                <Input id="agent-name" required value={name} onChange={(event) => setName(event.target.value)} placeholder="Finance Agent" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="agent-project">Project</Label>
                <select
                  id="agent-project"
                  value={effectiveProject}
                  onChange={(event) => setProjectId(event.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  {(projects.data?.projects ?? []).map((project) => (
                    <option key={project.id} value={project.id}>{project.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="agent-description">Description</Label>
              <Textarea
                id="agent-description"
                rows={2}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What does this agent do, and for whom?"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="agent-env">Environment</Label>
                <select
                  id="agent-env"
                  value={environment}
                  onChange={(event) => setEnvironment(event.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="development">development</option>
                  <option value="staging">staging</option>
                  <option value="production">production</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="agent-framework">Framework</Label>
                <select
                  id="agent-framework"
                  value={framework}
                  onChange={(event) => setFramework(event.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  {["generic", "openai", "langgraph", "mcp", "python", "typescript"].map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="agent-risk">Risk</Label>
                <select
                  id="agent-risk"
                  value={risk}
                  onChange={(event) => setRisk(event.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Allowed tools</Label>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border p-2 scrollbar-thin">
                {(tools.data?.tools ?? []).length === 0 ? (
                  <p className="p-2 text-[11px] text-muted-foreground">No tools registered yet.</p>
                ) : (
                  tools.data?.tools.map((tool) => (
                    <label
                      key={tool.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[11px] hover:bg-accent",
                        selectedToolNames.has(tool.name) && "bg-primary/5",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={selectedToolNames.has(tool.name)}
                        onChange={() => toggleTool(tool.name)}
                        className="accent-[hsl(var(--primary))]"
                      />
                      <span className="flex-1 font-mono">{tool.name}</span>
                      <span className="text-[9px] text-muted-foreground">{tool.risk_classification}</span>
                    </label>
                  ))
                )}
              </div>
              <p className="text-[10px] text-muted-foreground">
                {selectedTools.length} selected. Policies are assigned separately.
                {policies.data?.policies.length ? " Unassigned tools are denied by default." : ""}
              </p>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createAgent.isPending}>
                {createAgent.isPending ? "Registering…" : "Register agent"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(revokeTarget)} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Revoke {revokeTarget?.name}?</DialogTitle>
            <DialogDescription>
              Every active credential for this agent is revoked immediately and the agent cannot be re-activated.
              The decision history stays in the audit log.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={setAgentStatus.isPending}
              onClick={() => revokeTarget && setAgentStatus.mutate({ agent: revokeTarget, action: "revoke" })}
            >
              Revoke agent
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
