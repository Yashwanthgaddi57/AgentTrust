"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import {
  ApiError,
  api,
  clearSession,
  getAccessToken,
  getOrgId,
  setOrgId,
  setSession,
} from "@/lib/api";
import type { Organization, User } from "@/lib/types";

interface AuthState {
  user: User | null;
  organizations: Organization[];
  orgId: string | null;
  loading: boolean;
  error: string | null;
}

interface AuthContextValue extends AuthState {
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName: string) => Promise<void>;
  demoLogin: () => Promise<void>;
  logout: () => void;
  switchOrg: (orgId: string) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<AuthState>({
    user: null,
    organizations: [],
    orgId: null,
    loading: true,
    error: null,
  });

  const load = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setState((prev) => ({ ...prev, loading: false, user: null, organizations: [], orgId: null }));
      return;
    }
    try {
      const me = await api<{ user: User; memberships: { org_id: string; role: string }[] }>(
        "/api/v1/auth/me",
      );
      const orgs = await api<{ organizations: Organization[] }>("/api/v1/organizations");
      let orgId = getOrgId();
      if (!orgId || !orgs.organizations.some((org) => org.id === orgId)) {
        orgId = orgs.organizations[0]?.id ?? null;
        if (orgId) setOrgId(orgId);
      }
      setState({
        user: me.user,
        organizations: orgs.organizations,
        orgId,
        loading: false,
        error: null,
      });
    } catch (error) {
      clearSession();
      setState({
        user: null,
        organizations: [],
        orgId: null,
        loading: false,
        error: error instanceof ApiError ? error.message : "Could not load session.",
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const finishLogin = useCallback(
    async (payload: { access_token: string; refresh_token?: string }) => {
      setSession(payload.access_token, payload.refresh_token ?? null, null);
      const orgs = await api<{ organizations: Organization[] }>("/api/v1/organizations");
      const orgId = orgs.organizations[0]?.id ?? null;
      if (orgId) setOrgId(orgId);
      const me = await api<{ user: User }>("/api/v1/auth/me");
      setState({
        user: me.user,
        organizations: orgs.organizations,
        orgId,
        loading: false,
        error: null,
      });
    },
    [],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const payload = await api<{ access_token: string; refresh_token: string }>(
        "/api/v1/auth/login",
        { method: "POST", body: { email, password }, auth: false, orgScoped: false },
      );
      await finishLogin(payload);
      router.push("/dashboard");
    },
    [finishLogin, router],
  );

  const register = useCallback(
    async (email: string, password: string, fullName: string) => {
      const payload = await api<{ access_token: string; refresh_token: string }>(
        "/api/v1/auth/register",
        { method: "POST", body: { email, password, full_name: fullName }, auth: false, orgScoped: false },
      );
      await finishLogin(payload);
      router.push("/onboarding");
    },
    [finishLogin, router],
  );

  const demoLogin = useCallback(async () => {
    const payload = await api<{ access_token: string; refresh_token: string }>(
      "/api/v1/auth/demo-login",
      { method: "POST", auth: false, orgScoped: false },
    );
    await finishLogin(payload);
    router.push("/dashboard");
  }, [finishLogin, router]);

  const logout = useCallback(() => {
    clearSession();
    setState({ user: null, organizations: [], orgId: null, loading: false, error: null });
    router.push("/login");
  }, [router]);

  const switchOrg = useCallback(
    (orgId: string) => {
      setOrgId(orgId);
      setState((prev) => ({ ...prev, orgId }));
      router.refresh();
    },
    [router],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, login, register, demoLogin, logout, switchOrg, refresh: load }),
    [state, login, register, demoLogin, logout, switchOrg, load],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted border-t-primary" />
      </div>
    );
  }
  if (!user) return null;
  return <>{children}</>;
}
