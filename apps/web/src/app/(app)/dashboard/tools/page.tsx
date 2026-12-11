"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MoreHorizontal, Plus, Search, ShieldOff, Wrench, Zap } from "lucide-react";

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
import type { Project, Tool } from "@/lib/types";

const riskVariant = (risk: string) =>
  risk === "CRITICAL" || risk === "HIGH" ? "danger" : risk === "MEDIUM" ? "warning" : "secondary";

const defaultSchema = `{
  "type": "object",
  "properties": {},
  "additionalProperties": true
}`;

export default function ToolsPage() {
  const { orgId } = useAuth();
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("");
  const [toolType, setToolType] = useState("MOCK");
  const [handler, setHandler] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [destinations, setDestinations] = useState("");
  const [action, setAction] = useState("invoke");
  const [risk, setRisk] = useState("MEDIUM");
  const [dataClass, setDataClass] = useState("internal");
  const [schema, setSchema] = useState(defaultSchema);
  const [scopes, setScopes] = useState("gateway:execute");
  const [schemaError, setSchemaError] = useState<string | null>(null);

  const tools = useQuery({
    queryKey: ["tools", orgId, q],
    queryFn: () => api<{ tools: Tool[]; total: number }>(`/api/v1/tools?page_size=100${q ? `&q=${encodeURIComponent(q)}` : ""}`),
    enabled: Boolean(orgId),
  });
  const projects = useQuery({
    queryKey: ["projects", orgId],
    queryFn: () => api<{ projects: Project[] }>("/api/v1/projects"),
    enabled: Boolean(orgId),
  });

  const effectiveProject = projectId || projects.data?.projects[0]?.id || "";

  const createTool = useMutation({
    mutationFn: () => {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(schema);
      } catch {
        throw new Error("Input schema is not valid JSON.");
      }
      return api<Tool>("/api/v1/tools", {
        method: "POST",
        body: {
          name,
          description,
          project_id: effectiveProject,
          tool_type: toolType,
          action,
          handler: toolType === "MOCK" ? handler || name : "",
          endpoint: toolType === "HTTP" ? endpoint : "",
          allowed_destinations: toolType === "HTTP" ? destinations.split(",").map((v) => v.trim()).filter(Boolean) : [],
          input_schema: parsed,
          risk_classification: risk,
          data_classification: dataClass,
          required_scopes: scopes.split(",").map((v) => v.trim()).filter(Boolean),
        },
      });
    },
    onSuccess: () => {
      toast.success("Tool registered", { description: "Assign it to an agent before it can be called." });
      setCreateOpen(false);
      setName("");
      setDescription("");
      setSchema(defaultSchema);
      setSchemaError(null);
      void queryClient.invalidateQueries({ queryKey: ["tools"] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Could not register tool";
      setSchemaError(message);
      toast.error(message);
    },
  });

  const testTool = useMutation({
    mutationFn: (tool: Tool) => api<{ ok: boolean; detail: string }>(`/api/v1/tools/${tool.id}/test`, { method: "POST" }),
    onSuccess: (result) => {
      if (result.ok) toast.success("Tool check passed", { description: result.detail });
      else toast.error("Tool check failed", { description: result.detail });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Check failed"),
  });

  const disableTool = useMutation({
    mutationFn: (tool: Tool) => api(`/api/v1/tools/${tool.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Tool disabled", { description: "New requests will be denied." });
      void queryClient.invalidateQueries({ queryKey: ["tools"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not disable tool"),
  });

  return (
    <>
      <PageHeader
        title="Protected tools"
        description="A tool is a capability the gateway may execute on an agent's behalf. Registration alone grants nothing: the tool must also be assigned to the agent."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Register tool
          </Button>
        }
      />

      <div className="mb-3 flex items-center gap-2">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search tools…" className="h-8 pl-8 text-xs" />
        </div>
        <span className="ml-auto text-[11px] text-muted-foreground">{tools.data?.total ?? 0} tools</span>
      </div>

      <Card>
        {tools.isLoading ? (
          <TableSkeleton rows={6} />
        ) : tools.isError ? (
          <div className="p-4">
            <ErrorState message={tools.error instanceof Error ? tools.error.message : "Unknown error"} onRetry={() => void tools.refetch()} />
          </div>
        ) : (tools.data?.tools.length ?? 0) === 0 ? (
          <EmptyState
            className="border-0"
            icon={<Wrench className="h-7 w-7" />}
            title={q ? "No tools match this search" : "No tools registered"}
            description="Register a synthetic or allowlisted HTTP tool. Arbitrary URLs and shell commands are rejected by design."
            action={<Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="h-3.5 w-3.5" /> Register tool</Button>}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tool</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Risk</TableHead>
                <TableHead>Data</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {tools.data?.tools.map((tool) => (
                <TableRow key={tool.id}>
                  <TableCell>
                    <p className="font-mono text-[11px]">{tool.name}</p>
                    <p className="max-w-[260px] truncate text-[10px] text-muted-foreground">{tool.description || "No description"}</p>
                  </TableCell>
                  <TableCell><Badge variant="secondary" className="text-[9.5px]">{tool.tool_type}</Badge></TableCell>
                  <TableCell className="font-mono text-[10.5px]">{tool.action}</TableCell>
                  <TableCell><Badge variant={riskVariant(tool.risk_classification)} className="text-[9.5px]">{tool.risk_classification}</Badge></TableCell>
                  <TableCell className="text-[10.5px] text-muted-foreground">{tool.data_classification}</TableCell>
                  <TableCell>
                    <Badge variant={tool.status === "ACTIVE" ? "success" : "danger"} className="text-[9.5px]">{tool.status}</Badge>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Actions for ${tool.name}`}>
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem className="gap-2 text-xs" onSelect={() => testTool.mutate(tool)}>
                          <Zap className="h-3.5 w-3.5" /> Run check
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="gap-2 text-xs text-red-500 focus:text-red-500"
                          disabled={tool.status !== "ACTIVE"}
                          onSelect={() => disableTool.mutate(tool)}
                        >
                          <ShieldOff className="h-3.5 w-3.5" /> Disable tool
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <p className="mt-3 text-[10px] leading-5 text-muted-foreground">
        Synthetic tools execute in-process simulators. HTTP tools require an allowlisted destination and are
        checked for SSRF at execution time. Disabling a tool denies new calls immediately.
      </p>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Register a protected tool</DialogTitle>
            <DialogDescription>
              Only registered, assigned tools can be executed. Arguments are validated against the input schema
              before policy evaluation.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setSchemaError(null);
              createTool.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tool-name">Name (snake_case)</Label>
                <Input id="tool-name" required pattern="[a-z][a-z0-9_]{1,63}" value={name} onChange={(event) => setName(event.target.value)} placeholder="create_purchase_order" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tool-project">Project</Label>
                <select id="tool-project" value={effectiveProject} onChange={(event) => setProjectId(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  {(projects.data?.projects ?? []).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tool-description">Description</Label>
              <Textarea id="tool-description" rows={2} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What does this tool do? What could go wrong?" />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="tool-type">Type</Label>
                <select id="tool-type" value={toolType} onChange={(event) => setToolType(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  <option value="MOCK">MOCK (simulated)</option>
                  <option value="HTTP">HTTP (allowlisted)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tool-action">Action</Label>
                <select id="tool-action" value={action} onChange={(event) => setAction(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  {["read", "write", "delete", "send", "deploy", "invoke", "export"].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tool-risk">Risk</Label>
                <select id="tool-risk" value={risk} onChange={(event) => setRisk(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </div>
            </div>

            {toolType === "MOCK" ? (
              <div className="space-y-1.5">
                <Label htmlFor="tool-handler">Mock handler</Label>
                <Input id="tool-handler" value={handler} onChange={(event) => setHandler(event.target.value)} placeholder="Defaults to the tool name" />
                <p className="text-[10px] text-muted-foreground">
                  Available simulators include read_product_catalogue, create_purchase_order, send_simulated_email,
                  modify_simulated_infrastructure, export_synthetic_records, read_synthetic_customers and generate_report.
                </p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="tool-endpoint">Endpoint</Label>
                  <Input id="tool-endpoint" value={endpoint} onChange={(event) => setEndpoint(event.target.value)} placeholder="https://api.internal.example/purchase" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tool-destinations">Allowed destinations (comma separated)</Label>
                  <Input id="tool-destinations" value={destinations} onChange={(event) => setDestinations(event.target.value)} placeholder="api.internal.example" />
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tool-data">Data classification</Label>
                <select id="tool-data" value={dataClass} onChange={(event) => setDataClass(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  {["public", "internal", "confidential", "restricted"].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tool-scopes">Required scopes</Label>
                <Input id="tool-scopes" value={scopes} onChange={(event) => setScopes(event.target.value)} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tool-schema">Input schema (JSON)</Label>
              <Textarea
                id="tool-schema"
                rows={7}
                value={schema}
                onChange={(event) => setSchema(event.target.value)}
                className="font-mono text-[11px]"
              />
              {schemaError ? <p className="text-[10.5px] text-red-500">{schemaError}</p> : null}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createTool.isPending}>
                {createTool.isPending ? "Registering…" : "Register tool"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
