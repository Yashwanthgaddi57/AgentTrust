export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const GATEWAY_BASE =
  process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://localhost:8080";

const ACCESS_KEY = "agenttrust.access_token";
const REFRESH_KEY = "agenttrust.refresh_token";
const ORG_KEY = "agenttrust.org_id";

export class ApiError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown>;

  constructor(message: string, status: number, code = "HTTP_ERROR", details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(REFRESH_KEY);
}

export function getOrgId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ORG_KEY);
}

export function setSession(accessToken: string, refreshToken?: string | null, orgId?: string | null) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) window.localStorage.setItem(REFRESH_KEY, refreshToken);
  if (orgId) window.localStorage.setItem(ORG_KEY, orgId);
}

export function setOrgId(orgId: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ORG_KEY, orgId);
}

export function clearSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(ORG_KEY);
}

type ApiOptions = {
  method?: string;
  body?: unknown;
  auth?: boolean;
  orgScoped?: boolean;
  headers?: Record<string, string>;
};

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json", ...(options.headers ?? {}) };
  const token = getAccessToken();
  if (options.auth !== false) {
    if (!token) throw new ApiError("Not authenticated", 401, "NOT_AUTHENTICATED");
    headers.authorization = `Bearer ${token}`;
  }
  if (options.orgScoped !== false) {
    const orgId = getOrgId();
    if (orgId) headers["x-organization-id"] = orgId;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
    });
  } catch (error) {
    throw new ApiError(
      "The AgentTrust API is unreachable. Is the control plane running?",
      0,
      "NETWORK_ERROR",
      { cause: String(error) },
    );
  }

  if (response.status === 401 && options.auth !== false) {
    clearSession();
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      window.location.href = "/login";
    }
  }

  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { message: text.slice(0, 500) };
  }
  if (!response.ok) {
    const data = (payload ?? {}) as Record<string, unknown>;
    throw new ApiError(
      String(data.message ?? `Request failed with HTTP ${response.status}`),
      response.status,
      String(data.code ?? "HTTP_ERROR"),
      (data.details as Record<string, unknown>) ?? {},
    );
  }
  return payload as T;
}

/** Auth-helpers that don't require a full session */

export async function verifyEmail(token: string): Promise<{ ok: boolean }> {
  const r = await fetch(`${API_BASE}/auth/verify-email?token=${token}`, { method: "GET", cache: "no-store" });
  const data = await r.json();
  if (!r.ok) throw new Error(data.message ?? "verify-email failed");
  return { ok: data.ok };
}

export async function resetPassword(token: string, newPassword: string): Promise<{ ok: boolean }> {
  const r = await fetch(`${API_BASE}/auth/reset-password`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, newPassword }),
    cache: "no-store",
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.message ?? "reset-password failed");
  return { ok: data.ok };
}

export async function acceptInvitation(token: string): Promise<{ ok: boolean, orgId: string, role: string }> {
  const r = await fetch(`${API_BASE}/organizations/invitations/accept`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
    cache: "no-store",
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.message ?? "accept-invitation failed");
  return { ok: data.ok, orgId: data.org_id, role: data.role };
}
