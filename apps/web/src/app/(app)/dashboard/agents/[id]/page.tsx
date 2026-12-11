"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  BadgeCheck,
  Bot,
  Check,
  ClipboardCopy,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldOff,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";

import { EmptyState, ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { cn, formatDate, relativeTime } from "@/lib/utils";
import type { Agent, Tool } from "@/lib/types";

interface Credential {
  id: string;
  jti: string;
  scopes: string[];
  issued_at: string;
  expires_at: string;
  revoked_at: string | null;
}

interface AgentDetail extends Agent {
  effective_policy: { versions: string[]; rule_count: number; deny_by_default: boolean };
}

export default function AgentDetailPage() {
  const { id: agentId } = useParams<{ id: string }>()!;
  const queryClient = useQueryClient();
  const [issueOpen, setIssueOpen] = useState(false);
  const [ttl, setTtl] = useState(3600);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [certificate, setCertificate] = useState<
    { id: string; signature: string; document: Record<string, unknown> } | null
  >(null);
  const [revokeOpen, setRevokeOpen] = useState(false);

  const agent = useQuery({
    queryKey: ["agent", agentId],
    queryFn: () => api<AgentDetail>(`/api/v1/agents/${agentId}`),
    enabled: Boolean(agentId),
  });
  const tools = useQuery({
    queryKey: ["tools", "all"],
    queryFn: () => api<{ tools: Tool[] }>("/api/v1/tools?page_size=100"),
  });
  const credentials = useQuery({
    queryKey: ["credentials", agentId],
    queryFn: () => api<{ credentials: Credential[] }>(`/api/v1/agents/${agentId}/credentials`),
    enabled: Boolean(agentId),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["agent", agentId] });
    void queryClient.invalidateQueries({ queryKey: ["credentials", agentId] });
  };

  const issue = useMutation({
    mutationFn: () =>
      api<{ token: string; expires_at: string }>(`/api/v1/agents/${agentId}/credentials`, {
        method: "POST",
        body: { ttl_seconds: ttl },
      }),
    onSuccess: (data) => {
      setIssuedToken(data.token);
      invalidate();
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not issue credential"),
  });

  const rotate = useMutation({
    mutationFn: () =>
      api<{ token: string; expires_at: string }>(`/api/v1/agents/${agentId}/credentials/rotate`, {
        method: "POST",
        body: { ttl_seconds: ttl },
      }),
    onSuccess: (data) => {
      setIssuedToken(data.token);
      setIssueOpen(true);
      invalidate();
      toast.success("Credential rotated", {
        description: "Previous credentials were revoked immediately.",
      });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Rotation failed"),
  });

  const revokeCredential = useMutation({
    mutationFn: (credentialId: string) =>
      api(`/api/v1/agents/${agentId}/credentials/${credentialId}/revoke`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Credential revoked");
      invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Revocation failed"),
  });

  const setStatus = useMutation({
    mutationFn: (action: "suspend" | "activate" | "revoke") =>
      api(`/api/v1/agents/${agentId}/${action}`, { method: "POST" }),
    onSuccess: (_data, action) => {
      toast.success(
        action === "revoke" ? "Agent revoked" : action === "suspend" ? "Agent suspended" : "Agent activated"
      );
      setRevokeOpen(false);
      invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Action failed"),
  });

  const assignTool = useMutation({
    mutationFn: (toolId: string) =>
      api(`/api/v1/agents/${agentId}/tools`, { method: "POST", body: { tool_id: toolId } }),
    onSuccess: () => {
      toast.success("Tool assigned");
      invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not assign tool"),
  });

  const unassignTool = useMutation({
    mutationFn: (toolId: string) =>
      api(`/api/v1/agents/${agentId}/tools/${toolId}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Tool unassigned");
      invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not unassign tool"),
  });

  const issueCertificate = useMutation({
    mutationFn: () =>
      api<{ id: string; signature: string; document: Record<string, unknown> }>(
        `/api/v1/agents/${agentId}/certificate`,
        { method: "POST" }
      ),
    onSuccess: (data) => setCertificate(data),
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not issue passport"),
  });

  const data = agent.data;
  const assignedToolIds = new Set(
    (tools.data?.tools ?? []).filter((tool) => data?.allowed_tools.includes(tool.name)).map(
      (tool) => tool.id
    )
  );

  if (agent.isError) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard/agents"><ArrowLeft className="h-3.5 w-3.5" /> Agents</Link>
        </Button>
        <ErrorState
          message={agent.error instanceof Error ? agent.error.message : "Agent not found"}
          onRetry={() => void agent.refetch()}
        />
      </div>
    );
  }

  return (
    <>

      <div className="mb-4">
        <Button asChild variant="ghost" size="sm" className="-ml-1 text-muted-foreground">
          <Link href="/dashboard/agents"><ArrowLeft className="h-3.5 w-3.5" /> All agents</Link>
        </Button>
      </div>

      <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">
                {data?.name ?? "Loading…"}
              </h1>
              {data ? (
                <Badge variant={data.status === "ACTIVE" ? "success" : data.status === "SUSPENDED" ? "warning" : "danger"}>
                  {data.status}
                </Badge>
              ) : null}
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {data?.description || "No description"} · {data?.framework} · v{data?.version}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setIssueOpen(true)} disabled={data?.status !== "ACTIVE"}>
            <KeyRound className="h-3.5 w-3.5" /> Issue credential
          </Button>
          <Button variant="outline" size="sm" onClick={() => rotate.mutate()} disabled={data?.status !== "ACTIVE"}>
            <RefreshCw className="h-3.5 w-3.5" /> Rotate
          </Button>
          {data?.status === "ACTIVE" ? (
            <Button variant="outline" size="sm" onClick={() => setStatus.mutate("suspend")}>
              <ShieldOff className="h-3.5 w-3.5" /> Suspend
            </Button>
          ) : data?.status === "SUSPENDED" ? (
            <Button variant="outline" size="sm" onClick={() => setStatus.mutate("activate")}>
              <ShieldCheck className="h-3.5 w-3.5" /> Activate
            </Button>
          ) : null}
          {data?.status !== "REVOKED" ? (
            <Button variant="destructive" size="sm" onClick={() => setRevokeOpen(true)}>
              Revoke
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Identity</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-x-6 gap-y-3 text-[11px] sm:grid-cols-2">
            {
              [
                ["Agent ID", data?.id],
                ["Project", data?.project_id],
                ["Environment", data?.environment],
                ["Risk classification", data?.risk_classification],
                ["Created", data ? formatDate(data.created_at) : "—"],
                ["Last active", data?.last_active_at ? relativeTime(data.last_active_at) : "never"],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex flex-col gap-0.5">
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</span>
                  <span className="truncate font-mono text-[11px] capitalize">{value ?? "—"}</span>
                </div>
              ))
            }
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Effective policy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Default deny</span>
              <Badge variant={data?.effective_policy.deny_by_default ? "success" : "danger"}>
                {data?.effective_policy.deny_by_default ? "enforced" : "off"}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Rules evaluated</span>
              <span className="font-mono">{data?.effective_policy.rule_count ?? 0}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Versions</span>
              <p className="mt-1 font-mono text-[10px] leading-5">
                {data?.effective_policy.versions.length
                  ? data.effective_policy.versions.join(", ")
                  : "No published policy assigned — every request is denied."}
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="mt-1 w-full">
              <Link href="/dashboard/policies">Manage policies</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm">Tool assignments</CardTitle>
            <Badge variant="secondary">{data?.allowed_tools.length ?? 0} allowed</Badge>
          </CardHeader>
          <CardContent className="p-0">
            {tools.isLoading ? (
              <TableSkeleton rows={4} />
            ) : (tools.data?.tools.length ?? 0) === 0 ? (
              <EmptyState className="m-4" icon={<Bot className="h-6 w-6" />} title="No tools registered" description="Create a tool first, then assign it here." action={<Button asChild size="sm" variant="outline"><Link href="/dashboard/tools">Go to tools</Link></Button>} />
            ) : (
              <div className="divide-y">
                {tools.data?.tools.map((tool) => {
                  const assigned = assignedToolIds.has(tool.id);
                  return (
                    <div key={tool.id} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-[11px]">{tool.name}</p>
                        <p className="truncate text-[10px] text-muted-foreground">
                          {tool.action} · {tool.risk_classification} · {tool.tool_type}
                        </p>
                      </div>
                      <Badge variant={tool.risk_classification === "HIGH" || tool.risk_classification === "CRITICAL" ? "danger" : "secondary"} className="text-[9px]">
                        {tool.risk_classification}
                      </Badge>
                      {assigned ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-[10.5px] text-muted-foreground"
                          onClick={() => unassignTool.mutate(tool.id)}
                          disabled={unassignTool.isPending}
                        >
                          <X className="h-3 w-3" /> Remove
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[10.5px]"
                          onClick={() => assignTool.mutate(tool.id)}
                          disabled={assignTool.isPending}
                        >
                          <Plus className="h-3 w-3" /> Assign
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm">Credentials</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => issueCertificate.mutate()} disabled={issueCertificate.isPending}>
              <BadgeCheck className="h-3.5 w-3.5" /> Passport
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {credentials.isLoading ? (
              <TableSkeleton rows={3} />
            ) : (credentials.data?.credentials.length ?? 0) === 0 ? (
              <EmptyState className="m-4" icon={<KeyRound className="h-6 w-6" />} title="No credentials" description="Issue a short-lived credential for the agent runtime." action={<Button size="sm" variant="outline" onClick={() => setIssueOpen(true)}>Issue credential</Button>} />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fingerprint / ID</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-8" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {credentials.data?.credentials.map((credential) => (
                    <TableRow key={credential.id}>
                      <TableCell>
                        <span className="block font-mono text-[10px]">{credential.jti.slice(0, 18)}…</span>
                        <span className={cn(
                          "block text-[9.5px]",
                          credential.revoked_at ? "text-red-500" : "text-muted-foreground"
                        )}>
                          {credential.scopes.join(", ")}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-[10.5px] text-muted-foreground">
                        {formatDate(credential.expires_at)}
                      </TableCell>
                      <TableCell>
                        {!credential.revoked_at ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground"
                            aria-label="Revoke credential"
                            onClick={() => revokeCredential.mutate(credential.id)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={issueOpen} onOpenChange={(open) => {
        setIssueOpen(open);
        if (!open) setIssuedToken(null);
      }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Issue agent credential</DialogTitle>
            <DialogDescription>
              The raw token is shown once. It is stored only as a fingerprint and cannot be recovered.
            </DialogDescription>
          </DialogHeader>
          {issuedToken ? (
            <div className="space-y-3">
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-[11px] text-amber-600 dark:text-amber-400">
                Copy this token now. It will not be shown again.
              </div>
              <div className="relative">
                <pre className="max-h-40 overflow-auto rounded-md bg-muted p-3 pr-10 font-mono text-[10px] leading-5 scrollbar-thin">
                  {issuedToken}</pre
                >
                <button
                  onClick={() => {
                    void navigator.clipboard.writeText(issuedToken);
                    toast.success("Token copied");
                  }}
                  className="absolute right-2 top-2 rounded border bg-background p-1.5 text-muted-foreground hover:text-foreground"
                  aria-label="Copy token"
                >
                  <ClipboardCopy className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="text-[10.5px] leading-5 text-muted-foreground">
                Set it as <code className="font-mono">AGENTTRUST_API_KEY</code> in the agent runtime. It only authorizes
                calls to the gateway — never a downstream API.
              </p>
              <DialogFooter>
                <Button variant="outline" onClick={() => {
                  setIssueOpen(false);
                  setIssuedToken(null);
                }}>
                  Done
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="ttl" className="text-xs font-medium">Lifetime</label>
                <select
                  id="ttl"
                  value={ttl}
                  onChange={(event) => setTtl(Number(event.target.value))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value={300}>5 minutes</option>
                  <option value={900}>15 minutes</option>
                  <option value={3600}>1 hour (default)</option>
                  <option value={21600}>6 hours</option>
                  <option value={86400}>24 hours</option>
                </select>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIssueOpen(false)}>Cancel</Button>
                <Button onClick={() => issue.mutate()} disabled={issue.isPending}>
                  {issue.isPending ? "Issuing…" : "Issue credential"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(certificate)} onOpenChange={(open) => !open && setCertificate(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Agent passport</DialogTitle>
            <DialogDescription>
              Signed internal identity document. It is not a legal or government identity.
            </DialogDescription>
          </DialogHeader>
          <pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 font-mono text-[10px] leading-5 scrollbar-thin">
            {certificate ? JSON.stringify({ ...certificate.document, signature: certificate.signature }, null, 2) : ""}
          </pre>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCertificate(null)}>
              <Check className="h-3.5 w-3.5" /> Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={revokeOpen} onOpenChange={setRevokeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Revoke {data?.name}?</DialogTitle>
            <DialogDescription>
              All credentials are revoked immediately and the agent cannot be re-activated. This is audited and
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => setStatus.mutate("revoke")} disabled={setStatus.isPending}>
              Revoke permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
