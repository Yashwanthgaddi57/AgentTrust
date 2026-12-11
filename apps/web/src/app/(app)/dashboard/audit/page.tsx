"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeCheck, Download, ScrollText, ShieldCheck, ShieldX } from "lucide-react";

import { DecisionBadge } from "@/components/app/decision-badge";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { API_BASE, api, getAccessToken, getOrgId } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import type { AuditEvent } from "@/lib/types";

interface Integrity {
  valid: boolean;
  checked: number;
  total: number;
  broken_at_event_id: string | null;
  reason?: string;
}

export default function AuditPage() {
  const [decision, setDecision] = useState("");
  const [eventType, setEventType] = useState("");
  const [days, setDays] = useState("30");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const [integrity, setIntegrity] = useState<Integrity | null>(null);

  const events = useQuery({
    queryKey: ["audit", decision, eventType, days, page],
    queryFn: () =>
      api<{ events: AuditEvent[]; total: number; page: number; page_size: number }>(
        `/api/v1/audit?page=${page}&page_size=50&days=${days}${decision ? `&decision=${decision}` : ""}${eventType ? `&event_type=${eventType}` : ""}`,
      ),
  });

  const verify = useMutation({
    mutationFn: () => api<Integrity>("/api/v1/audit/verify/integrity"),
    onSuccess: (result) => {
      setIntegrity(result);
      if (result.valid) toast.success(`Chain valid across ${result.checked} events`);
      else toast.error("Audit chain verification failed", { description: result.reason });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Verification failed"),
  });

  async function exportAudit(fmt: "json" | "csv") {
    const token = getAccessToken();
    const orgId = getOrgId();
    try {
      const response = await fetch(`${API_BASE}/api/v1/audit/export/download?fmt=${fmt}&days=${days}`, {
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(orgId ? { "x-organization-id": orgId } : {}),
        },
      });
      if (!response.ok) throw new Error(`Export failed with HTTP ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `agenttrust-audit-${days}d.${fmt}`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${fmt.toUpperCase()}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed");
    }
  }

  const totalPages = Math.max(1, Math.ceil((events.data?.total ?? 0) / 50));

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every decision, approval and execution is written to a hash-chained log. Verification recomputes the chain; it cannot prove integrity against an attacker who can rewrite every later hash."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => verify.mutate()} disabled={verify.isPending}>
              <ShieldCheck className="h-3.5 w-3.5" /> Verify chain
            </Button>
            <Button variant="outline" size="sm" onClick={() => void exportAudit("json")}>
              <Download className="h-3.5 w-3.5" /> JSON
            </Button>
            <Button variant="outline" size="sm" onClick={() => void exportAudit("csv")}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </>
        }
      />

      {integrity ? (
        <div
          className={`mb-3 flex items-start gap-2 rounded-lg border p-3 text-[11px] ${
            integrity.valid
              ? "border-emerald-500/25 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400"
              : "border-red-500/25 bg-red-500/5 text-red-600 dark:text-red-400"
          }`}
        >
          {integrity.valid ? <BadgeCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <ShieldX className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          <div>
            <p className="font-medium">
              {integrity.valid ? "Chain verified" : "Chain broken"}
            </p>
            <p className="mt-0.5 text-muted-foreground">
              {integrity.valid
                ? `${integrity.checked} of ${integrity.total} events recomputed successfully.`
                : `${integrity.reason} at event ${integrity.broken_at_event_id}.`}
            </p>
          </div>
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select value={days} onChange={(event) => { setDays(event.target.value); setPage(1); }} className="h-8 rounded-md border border-input bg-background px-2 text-[11px]" aria-label="Time window">
          <option value="1">Last 24 hours</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="365">Last year</option>
        </select>
        <select value={decision} onChange={(event) => { setDecision(event.target.value); setPage(1); }} className="h-8 rounded-md border border-input bg-background px-2 text-[11px]" aria-label="Decision filter">
          <option value="">All decisions</option>
          <option value="ALLOW">ALLOW</option>
          <option value="DENY">DENY</option>
          <option value="REQUIRE_APPROVAL">REQUIRE_APPROVAL</option>
        </select>
        <select value={eventType} onChange={(event) => { setEventType(event.target.value); setPage(1); }} className="h-8 rounded-md border border-input bg-background px-2 text-[11px]" aria-label="Event type filter">
          <option value="">All event types</option>
          <option value="authorization_decision">authorization_decision</option>
          <option value="approval_decision">approval_decision</option>
          <option value="execution">execution</option>
          <option value="credential_issued">credential_issued</option>
        </select>
        <span className="ml-auto text-[11px] text-muted-foreground">{events.data?.total ?? 0} events</span>
      </div>

      <Card>
        {events.isLoading ? (
          <TableSkeleton rows={8} />
        ) : events.isError ? (
          <div className="p-4">
            <ErrorState message={events.error instanceof Error ? events.error.message : "Unknown error"} onRetry={() => void events.refetch()} />
          </div>
        ) : (events.data?.events.length ?? 0) === 0 ? (
          <EmptyState
            className="border-0"
            icon={<ScrollText className="h-7 w-7" />}
            title="No audit events in this window"
            description="Events are written when the gateway records a decision. Try a longer window."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">Seq</TableHead>
                <TableHead>Time</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Decision</TableHead>
                <TableHead>Execution</TableHead>
                <TableHead>Hash</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {events.data?.events.map((event) => (
                <TableRow key={event.id} className="cursor-pointer" onClick={() => setSelected(event)}>
                  <TableCell className="font-mono text-[10px] text-muted-foreground">{event.sequence}</TableCell>
                  <TableCell className="whitespace-nowrap text-[10px] text-muted-foreground">{formatDate(event.created_at)}</TableCell>
                  <TableCell className="text-[10.5px]">{event.event_type}</TableCell>
                  <TableCell className="max-w-[200px] truncate font-mono text-[10px]">{event.action}</TableCell>
                  <TableCell><DecisionBadge decision={event.decision} /></TableCell>
                  <TableCell>
                    <Badge variant={event.execution_status === "FAILED" ? "danger" : event.execution_status ? "secondary" : "muted"} className="text-[9px]">
                      {event.execution_status || "none"}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-[9.5px] text-muted-foreground">{event.event_hash.slice(0, 10)}…</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {totalPages > 1 ? (
        <div className="mt-3 flex items-center justify-between">
          <p className="text-[11px] text-muted-foreground">Page {page} of {totalPages}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </div>
        </div>
      ) : null}

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Audit event #{selected?.sequence}</DialogTitle>
          </DialogHeader>
          <pre className="overflow-auto rounded-md bg-muted p-3 font-mono text-[10px] leading-5 scrollbar-thin">
            {selected ? JSON.stringify(selected, null, 2) : ""}
          </pre>
        </DialogContent>
      </Dialog>
    </>
  );
}
