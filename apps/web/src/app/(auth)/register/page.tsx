"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Loader2, TriangleAlert, UserPlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";

const requirements = [
  { label: "At least 12 characters", test: (value: string) => value.length >= 12 },
  { label: "Upper and lower case", test: (value: string) => /[a-z]/.test(value) && /[A-Z]/.test(value) },
  { label: "A number", test: (value: string) => /\d/.test(value) },
  { label: "A symbol", test: (value: string) => /[^A-Za-z0-9]/.test(value) },
];

export default function RegisterPage() {
  const { register } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const valid = requirements.every((requirement) => requirement.test(password)) && password === confirm;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!valid) {
      setError("Check the password requirements and confirmation.");
      return;
    }
    setPending(true);
    try {
      await register(email, password, fullName);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
      setPending(false);
    }
  }

  return (
    <div className="w-full max-w-sm">
      <Card>
        <CardHeader className="space-y-1">
          <CardTitle className="text-lg">Create your account</CardTitle>
          <CardDescription>Set up a workspace, register an agent and enforce your first policy.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">Full name</Label>
              <Input id="name" required autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ada Lovelace" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Work email</Label>
              <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ada@company.com" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <ul className="mt-2 grid grid-cols-2 gap-1">
                {requirements.map((requirement) => {
                  const met = requirement.test(password);
                  return (
                    <li
                      key={requirement.label}
                      className={`flex items-center gap-1.5 text-[10.5px] ${met ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}
                    >
                      <Check className={`h-3 w-3 ${met ? "opacity-100" : "opacity-30"}`} />
                      {requirement.label}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm">Confirm password</Label>
              <Input id="confirm" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              {confirm && confirm !== password ? (
                <p className="text-[10.5px] text-red-500">Passwords do not match.</p>
              ) : null}
            </div>
            {error ? (
              <p className="flex items-start gap-1.5 rounded-md border border-red-500/25 bg-red-500/5 p-2.5 text-[11px] text-red-600 dark:text-red-400">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
              </p>
            ) : null}
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Create account
            </Button>
            <p className="text-center text-[10.5px] leading-5 text-muted-foreground">
              By creating an account you agree to the{" "}
              <Link href="/terms" className="text-primary hover:underline">Terms</Link> and{" "}
              <Link href="/privacy" className="text-primary hover:underline">Privacy Policy</Link>.
            </p>
            <p className="text-center text-[11px] text-muted-foreground">
              Already have an account?{" "}
              <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
