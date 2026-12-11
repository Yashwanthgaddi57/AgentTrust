"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ClipboardCheck, ClipboardCopy, Clock, ShieldQuestion, X } from "lucide-react";

import { EmptyState, ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, formatDate, relativeTime } from "@/lib/utils";
import type { Agent, Approval } from "@/lib/types";

const filters = ["PENDING", "APPROVED", "REJECTED", "ALL"] as const;

export default function ApprovalsPage() {
  const { orgId } = useAuth();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<(typeof filters)[number]>("PENDING");
  const [selected, setSelected] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [token, setToken] = useState<string | null>(null);

  const approvals = useQuery({
    queryKey: ["approvals", orgId, filter],
    queryFn: () =>
      api<{ approvals: Approval[] }>(
        `/api/v1/approvals?page_size=100${filter === "ALL" ? "" : `&status=${filter}`}`,
      ),
    enabled: Boolean(orgId),
  });
  const agents = useQuery({
    queryKey: ["agents", "approval-names"],
    queryFn: () => api<{ agents: Agent[] }>("/api/v1/agents?page_size=100"),
  });
  const detail = useQuery({
    queryKey: ["approval", selected],
    queryFn: () => api<Approval>(`/api/v1/approvals/${selected}`),
    enabled: Boolean(selected),
  });

  const agentNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const agent of agents.data?.agents ?? []) map[agent.id] = agent.name;
    return map;
  }, [agents.data]);

  const decide = useMutation({
    mutationFn: (action: "approve" | "reject") =>
      api<{ approval: Approval; decision: string; approval_token: string | null }>(
        `/api/v1/approvals/${selected}/${action}`,
        { method: "POST", body: { reason } },
      ),
    onSuccess: (result) => {
      setToken(result.approval_token);
      toast.success(`Request ${result.decision.toLowerCase()}`);
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
      void queryClient.invalidateQueries({ queryKey: ["approval", selected] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      void queryClient.invalidateQueries({ queryKey: ["sidebar"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Decision failed"),
  });

  function openApproval(id: string) {
    setSelected(id);
    setReason("");
    setToken(null);
  }

  return (
    <>
      <PageHeader
        title="Approvals"
        description="A REQUIRE_APPROVAL decision never executes. Approval issues a single-use token bound to the exact request digest; changing any argument invalidates it."
      />

      <div className="mb-3 flex flex-wrap gap-1.5">
        {filters.map((value) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            className={cn(
              "rounded-full border px-3 py-1 text-[11px] transition-colors",
              filter === value ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {value.toLowerCase()}
          </button>
        ))}
        <span className="ml-auto self-center text-[11px] text-muted-foreground">
          {approvals.data?.approvals.length ?? 0} request{(approvals.data?.approvals.length ?? 0) === 1 ? "" : "s"}
        </span>
      </div>

      <Card>
        {approvals.isLoading ? (
          <TableSkeleton rows={5} />
        ) : approvals.isError ? (
          <div className="p-4">
            <ErrorState message={approvals.error instanceof Error ? approvals.error.message : "Unknown error"} onRetry={() => void approvals.refetch()} />
          </div>
        ) : (approvals.data?.approvals.length ?? 0) === 0 ? (
          <EmptyState
            className="border-0"
            icon={<ClipboardCheck className="h-7 w-7" />}
            title={filter === "PENDING" ? "Nothing awaiting approval" : `No ${filter.toLowerCase()} requests`}
            description="High-risk actions that exceed a policy threshold appear here instead of executing."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tool</TableHead>
                <TableHead>Agent</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Requested</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {approvals.data?.approvals.map((approval) => (
                <TableRow key={approval.id} className="cursor-pointer" onClick={() => openApproval(approval.id)}>
                  <TableCell>
                    <p className="font-mono text-[11px]">{approval.tool_name}</p>
                    <p className="text-[10px] text-muted-foreground">{approval.action}</p>
                  </TableCell>
                  <TableCell className="max-w-[160px] truncate text-[11px]">
                    {agentNames[approval.agent_id] ?? approval.agent_id.slice(0, 12)}
                  </TableCell>
                  <TableCell className="max-w-[240px]">
                    <p className="truncate text-[10.5px] text-muted-foreground">{approval.reason}</p>
                    <p className="font-mono text-[9.5px] text-muted-foreground">{approval.parameters_digest.slice(0, 16)}…</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-[10.5px] text-muted-foreground">
                    {relativeTime(approval.created_at)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-[10.5px] text-muted-foreground">
                    {formatDate(approval.expires_at)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={approval.status === "PENDING" ? "warning" : approval.status === "APPROVED" ? "success" : approval.status === "REJECTED" ? "danger" : "secondary"}
                      className="text-[9.5px]"
                    >
                      {approval.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null);
            setToken(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldQuestion className="h-4 w-4 text-amber-500" /> Approval request
            </DialogTitle>
            <DialogDescription>
              Request digest, arguments and policy provenance are immutable. Approving does not execute the tool.
            </DialogDescription>
          </DialogHeader>

          {detail.isLoading ? (
            <TableSkeleton rows={4} />
          ) : detail.data ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-[11px]">
                {[
                  ["Tool", detail.data.tool_name],
                  ["Agent", agentNames[detail.data.agent_id] ?? detail.data.agent_id],
                  ["Action", detail.data.action],
                  ["Resource", detail.data.resource || "—"],
                  ["Requests", `${detail.data.approvals_received}/${detail.data.required_approvals}`],
                  ["Expires", formatDate(detail.data.expires_at)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <p className="text-[9.5px] uppercase tracking-wide text-muted-foreground">{label}</p>
                    <p className="truncate font-mono">{value}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-md border bg-muted/30 p-3">
                <p className="text-[9.5px] uppercase tracking-wide text-muted-foreground">Reason</p>
                <p className="mt-1 text-[11px] leading-5">{detail.data.reason}</p>
                <p className="mt-2 break-all font-mono text-[9.5px] text-muted-foreground">
                  digest: {detail.data.parameters_digest}
                </p>
              </div>

              <div>
                <p className="text-[9.5px] uppercase tracking-wide text-muted-foreground">Redacted arguments</p>
                <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-muted p-3 font-mono text-[10px] leading-5 scrollbar-thin">
                  {JSON.stringify(detail.data.parameters_redacted, null, 2)}
                </pre>
              </div>

              <div className="flex items-center gap-2 text-[10.5px] text-muted-foreground">
                <Badge variant={detail.data.status === "PENDING" ? "warning" : detail.data.status === "APPROVED" ? "success" : "danger"}>
                  {detail.data.status}
                </Badge>
                {detail.data.consumed_at ? (
                  <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> token consumed</span>
                ) : null}
              </div>

              {token ? (
                <div className="space-y-2 rounded-md border border-emerald-500/25 bg-emerald-500/5 p-3">
                  <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    Approved — single-use token issued
                  </p>
                  <div className="relative">
                    <pre className="max-h-24 overflow-auto rounded bg-background/70 p-2 pr-9 font-mono text-[9.5px] scrollbar-thin">{token}</pre>
                    <button
                      onClick={() => {
                        void navigator.clipboard.writeText(token);
                        toast.success("Approval token copied");
                      }}
                      className="absolute right-1.5 top-1.5 rounded border bg-background p-1 text-muted-foreground hover:text-foreground"
                      aria-label="Copy approval token"
                    >
                      <ClipboardCopy className="h-3 w-3" />
                    </button>
                  </div>
                  <p className="text-[10px] leading-4 text-muted-foreground">
                    Pass this token to the gateway with the identical request. It cannot be reused, and the tool has
                    not been executed yet.
                  </p>
                </div>
              ) : detail.data.status === "PENDING" ? (
                <div className="space-y-2">
                  <Textarea
                    rows={2}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Decision note (optional, recorded in the audit log)"
                  />
                  <div className="flex gap-2">
                    <Button
                      className="flex-1"
                      onClick={() => decide.mutate("approve")}
                      disabled={decide.isPending}
                    >
                      <Check className="h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1 border-red-500/30 text-red-500 hover:text-red-500"
                      onClick={() => decide.mutate("reject")}
                      disabled={decide.isPending}
                    >
                      <X className="h-3.5 w-3.5" /> Reject
                    </Button>
                  </div>
                  <p className="text-[9.5px] text-muted-foreground">
                    Separation of duties is enforced: you cannot decide a request you created.
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => { setSelected(null); setToken(null); }}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
