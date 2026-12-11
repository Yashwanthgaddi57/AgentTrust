"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Plus, ShieldHalf, ShieldX } from "lucide-react";

import { EmptyState, ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { JsonEditor } from "@/components/app/json-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/utils";
import type { Policy } from "@/lib/types";

const starter = `[
  {
    "id": "allow-read-tools",
    "effect": "ALLOW",
    "priority": 10,
    "description": "Read-only tool calls are permitted.",
    "conditions": [
      { "field": "tool.action", "op": "eq", "value": "read" }
    ]
  },
  {
    "id": "deny-everything-else",
    "effect": "DENY",
    "priority": 1,
    "reason_code": "DEFAULT_DENY",
    "conditions": []
  }
]`;

export default function PoliciesPage() {
  const { orgId } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [rules, setRules] = useState(starter);
  const [error, setError] = useState<string | null>(null);

  const policies = useQuery({
    queryKey: ["policies", orgId],
    queryFn: () => api<{ policies: Policy[] }>("/api/v1/policies"),
    enabled: Boolean(orgId),
  });

  const create = useMutation({
    mutationFn: () => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rules);
      } catch {
        throw new Error("Rules must be valid JSON.");
      }
      if (!Array.isArray(parsed)) throw new Error("Rules must be a JSON array.");
      return api<Policy>("/api/v1/policies", {
        method: "POST",
        body: { name, description, rules: parsed },
      });
    },
    onSuccess: () => {
      toast.success("Policy created", { description: "Publish a version before assigning it to an agent." });
      setOpen(false);
      setName("");
      setDescription("");
      setRules(starter);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["policies"] });
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : "Could not create policy";
      setError(message);
    },
  });

  return (
    <>
      <PageHeader
        title="Policies"
        description="Deterministic JSON rules. Deny overrides allow, an unmatched request is denied, and every decision records the exact policy version that produced it."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New policy
          </Button>
        }
      />

      <Card>
        {policies.isLoading ? (
          <TableSkeleton rows={5} />
        ) : policies.isError ? (
          <div className="p-4">
            <ErrorState message={policies.error instanceof Error ? policies.error.message : "Unknown error"} onRetry={() => void policies.refetch()} />
          </div>
        ) : (policies.data?.policies.length ?? 0) === 0 ? (
          <EmptyState
            className="border-0"
            icon={<ShieldX className="h-7 w-7" />}
            title="No policies yet"
            description="Until a published policy is assigned to an agent, every request from that agent is denied. That is the intended default."
            action={<Button size="sm" onClick={() => setOpen(true)}><Plus className="h-3.5 w-3.5" /> Create policy</Button>}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Policy</TableHead>
                <TableHead>Version</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Rules</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {policies.data?.policies.map((policy) => (
                <TableRow key={policy.id}>
                  <TableCell>
                    <Link href={`/dashboard/policies/${policy.id}`} className="group block">
                      <span className="flex items-center gap-1.5 text-xs font-medium group-hover:text-primary">
                        <ShieldHalf className="h-3.5 w-3.5 text-muted-foreground" />
                        {policy.name}
                      </span>
                      <span className="block max-w-[280px] truncate text-[10px] text-muted-foreground">
                        {policy.description || "No description"}
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono text-[10.5px]">
                    {policy.latest_version?.version ?? "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={policy.status === "PUBLISHED" ? "success" : "secondary"} className="text-[9px]">
                        {policy.status}
                      </Badge>
                      {policy.latest_version?.is_published ? (
                        <Badge variant="default" className="text-[9px]">published</Badge>
                      ) : (
                        <Badge variant="warning" className="text-[9px]">draft</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-mono text-[11px]">
                    {policy.latest_version?.rules?.length ?? 0}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-[10.5px] text-muted-foreground">
                    {formatDate(policy.updated_at)}
                  </TableCell>
                  <TableCell>
                    <Button asChild variant="ghost" size="icon" className="h-7 w-7">
                      <Link href={`/dashboard/policies/${policy.id}`} aria-label={`Open ${policy.name}`}>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <p className="mt-3 text-[10px] leading-5 text-muted-foreground">
        A rule needs a stable <code className="font-mono">id</code> and an <code className="font-mono">effect</code>{" "}
        (ALLOW, DENY or REQUIRE_APPROVAL). An empty <code className="font-mono">conditions</code> array matches
        every request for that agent — useful for a final deny, dangerous for an allow.
      </p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New policy</DialogTitle>
            <DialogDescription>
              Saved as a draft. Publish the version, then assign it to agents from the policy page.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setError(null);
              create.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="policy-name">Name</Label>
                <Input id="policy-name" required value={name} onChange={(event) => setName(event.target.value)} placeholder="Finance Guardrails" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="policy-description">Description</Label>
                <Input id="policy-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Approval above $500, deny production writes" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Rules</Label>
              <JsonEditor value={rules} onChange={setRules} height={300} />
              <p className="text-[10px] text-muted-foreground">
                Fields support dot paths such as <code className="font-mono">tool.name</code>,{" "}
                <code className="font-mono">params.amount</code>, <code className="font-mono">environment.type</code>{" "}
                and <code className="font-mono">agent.risk</code>.
              </p>
            </div>
            {error ? (
              <p className="rounded-md border border-red-500/25 bg-red-500/5 p-2.5 text-[11px] text-red-600 dark:text-red-400">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Creating…" : "Create draft"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
