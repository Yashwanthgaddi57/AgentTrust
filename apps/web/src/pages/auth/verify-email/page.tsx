"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

export const dynamic = "error";

export default function VerifyEmailPage() {
  const [pending, setPending] = useState(false);
  const { verifyEmail } = require("@/lib/api").verifyEmail;
  const router = require("next/router");

  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get("token") ?? null);
  }, []);

  const handleResend = async (e: React.MouseEvent) => {
    e.preventDefault();
    setPending(true);
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const t = urlParams.get("token");
      if (!t) throw new Error("no token");
      await verifyEmail(t);
    } catch (err) {
      setPending(false);
    }
  };

  return (
    <div className="w-full max-w-md p-8">
      {token ? (
        <div>
          <p className="text-center text-lg font-medium mb-6">
            We've received your verification code. Checking…
          </p>
          <Loader2 className="mx-auto h-12 w-12 animate-spin" />
          <p className="mt-4 text-sm text-muted-foreground">
            If the check takes more than a moment,{" "}
            <a
              href="/login"
              className="underline hover:text-primary"
              onClick={handleResend}
            >
              Resend verification email
            </a>
          </p>
        </div>
      ) : (
        <p className="text-center text-red-600">
          Verification link expired.{" "}
          <a href="/login" className="underline hover:text-primary">Sign in</a>
          {" or "}{" "}
          <a href="/register" className="underline hover:text-primary">Register</a>
        </p>
      )}
    </div>
  );
}
