import { API_BASE_URL } from "../config";
import type { EmailAccount, User, VerificationItem } from "../types";
import type { SupabaseSessionResponse } from "./supabase-auth";

/** An error response from the Luna Cloudflare API. */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError("无法连接 Luna 服务，请检查网络后重试", 0);
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const body = (data ?? {}) as Record<string, unknown>;
    const message =
      (typeof body.error === "string" && body.error) ||
      (typeof body.message === "string" && body.message) ||
      `请求失败（${response.status}）`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

function toUser(raw: User): User {
  return {
    id: raw.id,
    name: raw.name,
    login: raw.login,
    email: raw.email ?? null,
    avatarUrl: raw.avatarUrl ?? null,
  };
}

/** Registers a PKCE verifier for the server-side Supabase Auth callback. */
export function startSupabaseLogin(handle: string, verifier: string): Promise<void> {
  return request<{ ok: true }>("/api/auth/session/start", {
    method: "POST",
    body: { handle, verifier },
  }).then(() => undefined);
}

export type PollLoginResult =
  | { status: "pending" }
  | { status: "ready"; session: SupabaseSessionResponse }
  | { status: "error"; error: string };

/** Polls the Worker for the Supabase session produced by the browser callback. */
export function pollSupabaseLogin(handle: string): Promise<PollLoginResult> {
  return request<PollLoginResult>(`/api/auth/session/poll?handle=${encodeURIComponent(handle)}`);
}

export function fetchMe(token: string): Promise<User> {
  return request<{ user: User }>("/api/me", { token }).then((result) => toUser(result.user));
}

export function logoutRemote(token: string): Promise<void> {
  return request<{ ok: true }>("/api/auth/logout", { method: "POST", body: {}, token }).then(() => undefined);
}

export function logoutAllRemote(token: string): Promise<void> {
  return request<{ ok: true }>("/api/auth/logout-all", { method: "POST", body: {}, token }).then(() => undefined);
}

export async function fetchEmailAccounts(token: string): Promise<EmailAccount[]> {
  const result = await request<{ accounts: EmailAccount[] }>("/api/accounts", { token });
  return result.accounts;
}

export async function fetchVerificationItems(token: string): Promise<VerificationItem[]> {
  const result = await request<{ items: VerificationItem[] }>("/api/items", { token });
  return result.items;
}

export function markItemRead(token: string, id: string): Promise<void> {
  return request<{ ok: true }>(`/api/items/${encodeURIComponent(id)}/read`, {
    method: "PATCH",
    body: {},
    token,
  }).then(() => undefined);
}

export function deleteEmailAccount(token: string, id: string): Promise<void> {
  return request<{ ok: true }>(`/api/accounts/${encodeURIComponent(id)}`, {
    method: "DELETE",
    token,
  }).then(() => undefined);
}

/** Creates a new Cloudflare forwarding address bound to the account. */
export async function createForwardingAccount(token: string): Promise<EmailAccount> {
  const result = await request<{ account: EmailAccount }>("/api/accounts/forwarding", {
    method: "POST",
    body: {},
    token,
  });
  return result.account;
}

/** Asks the Worker for a Google consent URL for the signed-in user. */
export function googleOAuthStart(token: string, redirectTo: string): Promise<{ url: string }> {
  return request<{ url: string }>("/api/accounts/google/start", {
    method: "POST",
    body: { redirectTo },
    token,
  });
}

/** Pulls new Gmail messages right now for all active Google accounts. */
export function syncAccountsNow(token: string): Promise<{ synced: number }> {
  return request<{ synced: number }>("/api/accounts/sync", {
    method: "POST",
    body: {},
    token,
  });
}
