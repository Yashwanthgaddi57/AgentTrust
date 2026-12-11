"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Loader2, TriangleAlert } from "lucide-react";

import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RequireAuth, useAuth } from "@/lib/auth";
import { api, setOrgId } from "@/lib/api";
import type { Organization, Project } from "@/lib/types";

function OnboardingForm() {
  const { user, refresh } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await api<{ organization: Organization; default_project: Project }>(
        "/api/v1/organizations",
        { method: "POST", body: { name }, orgScoped: false },
      );
      setOrgId(result.organization.id);
      await refresh();
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the workspace");
      setPending(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col">
      <div className="pointer-events-none absolute inset-0 grid-background opacity-60" />
      <header className="relative container flex h-14 items-center">
        <Brand />
      </header>
      <main className="relative flex flex-1 items-center justify-center px-4 py-10">
        <Card className="w-full max-w-md">
          <CardHeader>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Building2 className="h-4 w-4" />
            </div>
            <CardTitle className="mt-2 text-lg">Create your workspace</CardTitle>
            <CardDescription>
              Welcome{user?.full_name ? `, ${user.full_name.split(" ")[0]}` : ""}. A workspace scopes your agents,
              tools, policies and audit records.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="org-name">Workspace name</Label>
                <Input
                  id="org-name"
                  required
                  maxLength={200}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Acme AI Platform"
                />
                <p className="text-[11px] text-muted-foreground">
                  A default project with development, staging and production environments is created automatically.
                </p>
              </div>
              {error ? (
                <p className="flex items-start gap-1.5 rounded-md border border-red-500/25 bg-red-500/5 p-2.5 text-[11px] text-red-600 dark:text-red-400">
                  <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
                </p>
              ) : null}
              <Button type="submit" className="w-full" disabled={pending || name.trim().length === 0}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Create workspace
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <RequireAuth>
      <OnboardingForm />
    </RequireAuth>
  );
}
