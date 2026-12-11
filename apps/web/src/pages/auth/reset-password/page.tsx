"use client";

import { useState, useEffect } from "react";
import { Loader2, Check, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { useRouter, useSearchParams } from "next/navigation";
import { API_BASE } from "@/lib/api";

const passwordSchema = z
  .string()
  .min(12, "Password must be at least 12 characters")
  .regex(/[a-z]/, "Password must contain a lowercase letter")
  .regex(/[A-Z]/, "Password must contain an uppercase letter")
  .regex(/\d/, "Password must contain a number")
  .regex(/[^A-Za-z0-9]/, "Password must contain a symbol");

export const dynamic = "error";

export default function ResetPasswordPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);

  const form = useForm({
    mode: "onSubmit",
    defaultValues: { newPassword: "" },
  });

  const onSubmit = async (data: { newPassword: string }) => {
    setPending(true);
    try {
      const r = await fetch(`${API_BASE}/auth/reset-password`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, newPassword: data.newPassword }),
        cache: "no-store",
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message ?? "reset-password failed");
      setSuccess(true);
      setTimeout(() => router.push("/login"), 3000);
    } catch (err: any) {
      setError(err.message ?? "Password reset failed");
      setPending(false);
    }
  };

  return (
    <div className="w-full max-w-md p-8">
      <Card>
        <CardHeader>
          <CardTitle>Reset your password</CardTitle>
          <CardDescription>
            Set a new password for your AgentTrust account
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
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Password reset complete. Redirecting to login…
            </p>
          ) : null}
          {pending ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Resetting…
            </p>
          ) : null}
          {!(error || success || pending) && token ? (
            <form {...form} onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <Label htmlFor="newPassword">New password</Label>
              <Input
                id="newPassword"
                type="password"
                required
                autoComplete="new-password"
                {...form.register("newPassword")}
              />
              <p className="text-[10.5px] text-muted-foreground">
                At least 12 characters, upper and lower case, a number and a symbol
              </p>
              <Button type="submit" disabled={pending} className="w-full">
                Set new password
              </Button>
            </form>
          ) : (
            <p className="text-center text-red-600">
              Password reset link expired.{" "}
              <a href="/login" className="underline hover:text-primary">Sign in</a>
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
