"use client";

import { useState, useEffect } from "react";
import { Loader2, Check, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSearchParams, useRouter } from "next/navigation";
import { API_BASE } from "@/lib/api";

export const dynamic = "error";

export default function AcceptInvitationPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);

  const { acceptInvitation } = require("@/lib/api");

  useEffect(() => {
    if (!token) {
      setError("Missing invitation token");
    }
  }, [token]);

  const onSubmit = async () => {
    if (!token) return;
    setPending(true);
    try {
      const { ok, orgId, role } = await acceptInvitation(token);
      if (ok) {
        setSuccess(true);
        setTimeout(() => router.push(`/dashboard?org=${orgId}`), 2000);
      } else {
        setError("Invalid or already-used invitation token");
        setPending(false);
      }
    } catch (err: any) {
      setError(err.message ?? "Failed to accept invitation");
      setPending(false);
    }
  };

  return (
    <div className="w-full max-w-md p-8">
      <Card>
        <CardHeader>
          <CardTitle>Accept invitation</CardTitle>
          <CardDescription>
            Join the workspace{" "}
            {!token ? "(no token)" : "– accepting invitation"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error ? (
            <p className="flex items-start gap-1.5 rounded-md border border-red-500/25 bg-red-500/5 p-2.5 text-[11px] text-red-600 dark:text-red-400">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
            </p>
          ) : null}
          {success ? (
            <p className="flex items-start gap-1.5 rounded-md border border-green-500/25 bg-green-500/5 p-2.5 text-[11px] text-green-600 dark:text-green-400">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Successfully joined the workspace.
            </p>
          ) : null}
          {pending ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Accepting…
            </p>
          ) : null}
          {!(error || success || pending) && token ? (
            <form onSubmit={onSubmit} className="space-y-4">
              <p className="text-[10.5px] text-muted-foreground">
                This invitation was issued to{" "}
                <span className="font-medium" id="invitee-email"></span>{" "}.
              </p>
              <Button type="submit" disabled={pending} className="w-full">
                Accept invitation
              </Button>
            </form>
          ) : (
            <p className="text-center text-red-600">
              Invitation link expired.{" "}
              <a href="/login" className="underline hover:text-primary">Sign in</a>
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
