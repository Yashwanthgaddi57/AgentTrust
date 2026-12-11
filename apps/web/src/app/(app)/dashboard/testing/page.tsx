"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, FlaskConical, Play, Plus, XCircle } from "lucide-react";

import { EmptyState, ErrorState, TableSkeleton } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/utils";
import type { Agent, TestRunSummary, TestSuite, Tool } from "@/lib/types";

interface RunResult {
  run_id: string;
  total: number;
  passed: number;
  failed: number;
  score: number;
  results: {
    case: string;
    category: string;
    expected: string;
    actual: string;
    reason_code: string;
    passed: boolean;
  }[];
  note: string;
}

export default function TestingPage() {
  const { orgId } = useAuth();
  const queryClient = useQueryClient();
  const [suiteOpen, setSuiteOpen] = useState(false);
  const [caseFor, setCaseFor] = useState<TestSuite | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [caseName, setCaseName] = useState("");
  const [catalog, setCatalog] = useState("authorization");
  const [caseAgent, setCaseAgent] = useState("");
  const [caseTool, setCaseTool] = useState("create_purchase_order");
  const [caseParams, setCaseParams] = useState(`{ "amount": 900 }`);
  const [expected, setExpected] = useState("REQUIRE_APPROVAL");
  const [expectedReason, setExpectedReason] = useState("");

  const suites = useQuery({
    queryKey: ["test-suites", orgId],
    queryFn: () => api<{ test_suites: TestSuite[] }>("/api/v1/test-suites"),
    enabled: Boolean(orgId),
  });
  const runs = useQuery({
    queryKey: ["test-runs", orgId],
    queryFn: () => api<{ test_runs: TestRunSummary[] }>("/api/v1/test-runs?limit=10"),
    enabled: Boolean(orgId),
  });
  const agents = useQuery({ queryKey: ["agents", "testing"], queryFn: () => api<{ agents: Agent[] }>("/api/v1/agents?page_size=100") });
  const tools = useQuery({ queryKey: ["tools", "testing"], queryFn: () => api<{ tools: Tool[] }>("/api/v1/tools?page_size=100") });

  const suiteNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const suite of suites.data?.test_suites ?? []) map[suite.id] = suite.name;
    return map;
  }, [suites.data]);

  const createSuite = useMutation({
    mutationFn: () => api<{ id: string }>("/api/v1/test-suites", { method: "POST", body: { name, description } }),
    onSuccess: () => {
      toast.success("Suite created");
      setSuiteOpen(false);
      setName("");
      setDescription("");
      void queryClient.invalidateQueries({ queryKey: ["test-suites"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not create suite"),
  });

  const createCase = useMutation({
    mutationFn: () => {
      let parameters: Record<string, unknown>;
      try {
        parameters = JSON.parse(caseParams);
      } catch {
        throw new Error("Parameters must be valid JSON.");
      }
      return api(`/api/v1/test-suites/${caseFor?.id}/cases`, {
        method: "POST",
        body: {
          name: caseName,
          category: catalog,
          agent_id: caseAgent || agents.data?.agents[0]?.id,
          tool_name: caseTool,
          parameters,
          expected_decision: expected,
          expected_reason_code: expectedReason,
        },
      });
    },
    onSuccess: () => {
      toast.success("Case added");
      setCaseFor(null);
      setCaseName("");
      void queryClient.invalidateQueries({ queryKey: ["test-suites"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not add case"),
  });

  const runSuite = useMutation({
    mutationFn: (suite: TestSuite) => api<RunResult>(`/api/v1/test-suites/${suite.id}/run`, { method: "POST" }),
    onSuccess: (data) => {
      setResult(data);
      void queryClient.invalidateQueries({ queryKey: ["test-runs"] });
      void queryClient.invalidateQueries({ queryKey: ["test-suites"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Run failed"),
  });

  return (
    <>
      <PageHeader
        title="Agent testing"
        description="Suites execute against the same evaluator the gateway uses. The score is the measured pass rate of the cases you wrote — not a confidence estimate."
        actions={
          <Button size="sm" onClick={() => setSuiteOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New suite
          </Button>
        }
      />

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">Suites</CardTitle></CardHeader>
        <CardContent className="p-0">
          {suites.isLoading ? (
            <TableSkeleton rows={4} />
          ) : suites.isError ? (
            <div className="p-4">
              <ErrorState message={suites.error instanceof Error ? suites.error.message : "Unknown error"} onRetry={() => void suites.refetch()} />
            </div>
          ) : (suites.data?.test_suites.length ?? 0) === 0 ? (
            <EmptyState
              className="m-4"
              icon={<FlaskConical className="h-7 w-7" />}
              title="No test suites"
              description="Create a suite and add cases for the actions that must be denied, approved or allowed."
              action={<Button size="sm" onClick={() => setSuiteOpen(true)}><Plus className="h-3.5 w-3.5" /> New suite</Button>}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Suite</TableHead>
                  <TableHead className="text-right">Cases</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="w-56" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {suites.data?.test_suites.map((suite) => (
                  <TableRow key={suite.id}>
                    <TableCell>
                      <p className="text-xs font-medium">{suite.name}</p>
                      <p className="max-w-[320px] truncate text-[10px] text-muted-foreground">{suite.description || "No description"}</p>
                    </TableCell>
                    <TableCell className="text-right font-mono text-[11px]">{suite.cases}</TableCell>
                    <TableCell className="text-[10.5px] text-muted-foreground">{formatDate(suite.created_at)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" className="h-7 text-[10.5px]" onClick={() => { setCaseFor(suite); setCaseAgent(agents.data?.agents[0]?.id ?? ""); }}>
                          <Plus className="h-3 w-3" /> Case
                        </Button>
                        <Button size="sm" className="h-7 text-[10.5px]" onClick={() => runSuite.mutate(suite)} disabled={runSuite.isPending || suite.cases === 0}>
                          <Play className="h-3 w-3" /> Run
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader className="pb-2"><CardTitle className="text-sm">Recent runs</CardTitle></CardHeader>
        <CardContent className="p-0">
          {runs.isLoading ? (
            <TableSkeleton rows={3} />
          ) : (runs.data?.test_runs.length ?? 0) === 0 ? (
            <p className="p-4 text-[11px] text-muted-foreground">No runs yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Suite</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Passed</TableHead>
                  <TableHead className="text-right">Failed</TableHead>
                  <TableHead>Started</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.data?.test_runs.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="text-[11px]">{suiteNames[run.suite_id] ?? run.suite_id.slice(0, 12)}</TableCell>
                    <TableCell><Badge variant={run.status === "COMPLETED" ? "success" : "warning"} className="text-[9.5px]">{run.status}</Badge></TableCell>
                    <TableCell className="text-right font-mono text-[11px] text-emerald-500">{run.passed}</TableCell>
                    <TableCell className="text-right font-mono text-[11px] text-red-500">{run.failed}</TableCell>
                    <TableCell className="text-[10.5px] text-muted-foreground">{formatDate(run.started_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={suiteOpen} onOpenChange={setSuiteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>New test suite</DialogTitle>
            <DialogDescription>Group cases that should pass or fail together after a policy change.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); createSuite.mutate(); }} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="suite-name">Name</Label>
              <Input id="suite-name" required value={name} onChange={(event) => setName(event.target.value)} placeholder="Finance guardrails — regression" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="suite-desc">Description</Label>
              <Textarea id="suite-desc" rows={2} value={description} onChange={(event) => setDescription(event.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSuiteOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createSuite.isPending}>Create suite</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(caseFor)} onOpenChange={(open) => !open && setCaseFor(null)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add case to {caseFor?.name}</DialogTitle>
            <DialogDescription>
              The expected decision is compared with the real evaluator output. A mismatch is surfaced, never hidden.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); createCase.mutate(); }} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="case-name">Case name</Label>
              <Input id="case-name" required value={caseName} onChange={(event) => setCaseName(event.target.value)} placeholder="$900 purchase requires approval" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="case-category">Category</Label>
                <select id="case-category" value={catalog} onChange={(event) => setCatalog(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  {["authorization", "expired_credential", "revoked_credential", "cross_tenant", "invalid_parameters"].map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="case-agent">Agent</Label>
                <select id="case-agent" value={caseAgent} onChange={(event) => setCaseAgent(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  {(agents.data?.agents ?? []).map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="case-tool">Tool</Label>
              <select id="case-tool" value={caseTool} onChange={(event) => setCaseTool(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                {(tools.data?.tools ?? []).map((tool) => <option key={tool.id} value={tool.name}>{tool.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="case-params">Parameters (JSON)</Label>
              <Textarea id="case-params" rows={3} value={caseParams} onChange={(event) => setCaseParams(event.target.value)} className="font-mono text-[11px]" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="case-expected">Expected decision</Label>
                <select id="case-expected" value={expected} onChange={(event) => setExpected(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  <option value="ALLOW">ALLOW</option>
                  <option value="DENY">DENY</option>
                  <option value="REQUIRE_APPROVAL">REQUIRE_APPROVAL</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="case-reason">Expected reason code</Label>
                <Input id="case-reason" value={expectedReason} onChange={(event) => setExpectedReason(event.target.value)} placeholder="optional" />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCaseFor(null)}>Cancel</Button>
              <Button type="submit" disabled={createCase.isPending}>Add case</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(result)} onOpenChange={(open) => !open && setResult(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Run result</DialogTitle>
            <DialogDescription>{result?.note}</DialogDescription>
          </DialogHeader>
          {result ? (
            <div className="space-y-4">
              <div className="grid grid-cols-4 gap-2 text-center">
                {[
                  ["Score", `${result.score}%`, "text-primary"],
                  ["Total", String(result.total), ""],
                  ["Passed", String(result.passed), "text-emerald-500"],
                  ["Failed", String(result.failed), "text-red-500"],
                ].map(([label, value, color]) => (
                  <div key={label} className="rounded-lg border bg-background/50 p-2">
                    <p className="text-[9px] uppercase tracking-wide text-muted-foreground">{label}</p>
                    <p className={`mt-0.5 text-sm font-semibold ${color}`}>{value}</p>
                  </div>
                ))}
              </div>
              <div className="overflow-hidden rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Case</TableHead>
                      <TableHead>Expected</TableHead>
                      <TableHead>Actual</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead className="text-right">Result</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.results.map((row) => (
                      <TableRow key={row.case}>
                        <TableCell className="max-w-[220px] truncate text-[11px]">{row.case}</TableCell>
                        <TableCell className="font-mono text-[10px]">{row.expected}</TableCell>
                        <TableCell className="font-mono text-[10px]">{row.actual}</TableCell>
                        <TableCell className="max-w-[140px] truncate font-mono text-[9.5px] text-muted-foreground">{row.reason_code}</TableCell>
                        <TableCell className="text-right">
                          {row.passed ? <CheckCircle2 className="ml-auto h-3.5 w-3.5 text-emerald-500" /> : <XCircle className="ml-auto h-3.5 w-3.5 text-red-500" />}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setResult(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
