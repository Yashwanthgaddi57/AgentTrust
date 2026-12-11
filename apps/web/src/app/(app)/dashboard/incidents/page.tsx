"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Siren } from "lucide-react";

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
import { formatDate } from "@/lib/utils";
import type { Incident } from "@/lib/types";

export default function IncidentsPage() {
  const { orgId } = useAuth();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("OPEN");
  const [selected, setSelected] = useState<Incident | null>(null);
  const [note, setNote] = useState("");

  const incidents = useQuery({
    queryKey: ["incidents", orgId, status],
    queryFn: () => api<{ incidents: Incident[] }>(`/api/v1/incidents?limit=100${status ? `&status=${status}` : ""}`),
    enabled: Boolean(orgId),
  });

  const resolve = useMutation({
    mutationFn: () => api(`/api/v1/incidents/${selected?.id}/resolve`, { method: "POST", body: { note } }),
    onSuccess: () => {
      toast.success("Incident resolved");
      setSelected(null);
      setNote("");
      void queryClient.invalidateQueries({ queryKey: ["incidents"] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not resolve incident"),
  });

  return (
    <>
      <PageHeader
        title="Security incidents"
        description="Incidents are created when a deterministic control blocks a high-risk action. Resolving one records the note and the acting user in its details."
      />

      <div className="mb-3 flex items-center gap-2">
        <select value={status} onChange={(event) => setStatus(event.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-[11px]" aria-label="Status filter">
          <option value="OPEN">Open</option>
          <option value="RESOLVED">Resolved</option>
          <option value="">All</option>
        </select>
        <span className="ml-auto text-[11px] text-muted-foreground">{incidents.data?.incidents.length ?? 0} incidents</span>
      </div>

      <Card>
        {incidents.isLoading ? (
          <TableSkeleton rows={4} />
        ) : incidents.isError ? (
          <div className="p-4">
            <ErrorState message={incidents.error instanceof Error ? incidents.error.message : "Unknown error"} onRetry={() => void incidents.refetch()} />
          </div>
        ) : (incidents.data?.incidents.length ?? 0) === 0 ? (
          <EmptyState
            className="border-0"
            icon={<Siren className="h-7 w-7" />}
            title="No incidents"
            description="A clean incident list means no high-risk control fired. It does not mean no attacks were attempted."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Incident</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Detected</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {incidents.data?.incidents.map((incident) => (
                <TableRow key={incident.id}>
                  <TableCell className="max-w-[320px]">
                    <p className="truncate text-[11px] font-medium">{incident.title}</p>
                    <p className="truncate font-mono text-[9.5px] text-muted-foreground">{incident.agent_id ?? "—"}</p>
                  </TableCell>
                  <TableCell className="text-[10.5px]">{incident.incident_type}</TableCell>
                  <TableCell>
                    <Badge variant={incident.severity === "CRITICAL" || incident.severity === "HIGH" ? "danger" : "warning"} className="text-[9.5px]">
                      {incident.severity}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-[10px] text-muted-foreground">{formatDate(incident.created_at)}</TableCell>
                  <TableCell>
                    <Badge variant={incident.status === "OPEN" ? "warning" : "success"} className="text-[9.5px]">{incident.status}</Badge>
                  </TableCell>
                  <TableCell>
                    {incident.status === "OPEN" ? (
                      <Button variant="outline" size="sm" className="h-7 text-[10.5px]" onClick={() => setSelected(incident)}>
                        Resolve
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Resolve incident</DialogTitle>
            <DialogDescription>{selected?.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="resolution" className="text-xs font-medium">Resolution note</label>
            <Textarea id="resolution" rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What happened and what changed?" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button>
            <Button onClick={() => resolve.mutate()} disabled={resolve.isPending}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Mark resolved
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
