import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../config";
import type { EmailAccount, EmailAccountRow, User, VerificationItem, VerificationRow } from "../types";

const REST = () => `${SUPABASE_URL}/rest/v1`;
const AUTH = () => `${SUPABASE_URL}/auth/v1`;
const FUNCTIONS = () => `${SUPABASE_URL}/functions/v1`;

/** The GoTrue user object as Supabase returns it. */
export interface SupabaseUser {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
}

/** A Supabase Auth session (the subset Luna uses). */
export interface SupabaseSession {
  access_token: string;
  refresh_token: string;
  /** Unix seconds. */
  expires_at: number;
  user: SupabaseUser;
}

/** An error response from Supabase (PostgREST, GoTrue or an Edge Function). */
export class ApiError extends Error {
  status: number;
  code: string | null;
  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function request<T>(url: string, init: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    Accept: "application/json",
  };
  if (init.body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, { ...init, headers });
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
      (typeof body.error_description === "string" && body.error_description) ||
      (typeof body.msg === "string" && body.msg) ||
      (typeof body.message === "string" && body.message) ||
      (typeof body.error === "string" && body.error) ||
      `请求失败（${response.status}）`;
    const code = (typeof body.error_code === "string" && body.error_code) || (typeof body.code === "string" && body.code) || null;
    throw new ApiError(message, response.status, code);
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// PKCE helpers
// ---------------------------------------------------------------------------

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** A random PKCE code verifier (43–128 unreserved characters). */
export function createCodeVerifier(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const bytes = new Uint8Array(64);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

/** S256 code challenge for a verifier. */
export async function createCodeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

/** A random opaque state value that ties an OAuth callback to this sign-in attempt. */
export function createState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

/** The Supabase authorize URL for an OAuth provider; it redirects to the provider and then back to `redirectTo`. */
export function authorizeUrl(options: { provider: string; redirectTo: string; codeChallenge: string; state: string }): string {
  const params = new URLSearchParams({
    provider: options.provider,
    redirect_to: options.redirectTo,
    code_challenge: options.codeChallenge,
    code_challenge_method: "s256",
    state: options.state,
  });
  return `${AUTH()}/authorize?${params.toString()}`;
}

/** Exchanges the `code` of the OAuth callback for a session (PKCE). */
export function exchangeCode(code: string, verifier: string): Promise<SupabaseSession> {
  return request<SupabaseSession>(`${AUTH()}/token?grant_type=pkce`, {
    method: "POST",
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
}

/** Refreshes an expired session. */
export function refreshSession(refreshToken: string): Promise<SupabaseSession> {
  return request<SupabaseSession>(`${AUTH()}/token?grant_type=refresh_token`, {
    method: "POST",
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

/** Revokes the session on the server. */
export function signOutRemote(accessToken: string): Promise<void> {
  return request<void>(`${AUTH()}/logout`, { method: "POST" }, accessToken);
}

/** Maps a GoTrue user (GitHub OAuth) to Luna's user model. */
export function mapUser(user: SupabaseUser): User {
  const meta = user.user_metadata ?? {};
  const pick = (key: string) => (typeof meta[key] === "string" ? (meta[key] as string) : "");
  const login = pick("user_name") || pick("preferred_username") || pick("login") || "github";
  const name = pick("full_name") || pick("name") || login;
  const avatar = pick("avatar_url");
  return {
    id: user.id,
    name,
    login,
    email: user.email ?? (pick("email") || null),
    avatarUrl: avatar || null,
  };
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

/** Maps a `verification_items` row to an inbox item. */
export function mapVerificationRow(row: VerificationRow): VerificationItem {
  return {
    id: row.id,
    kind: row.kind,
    senderName: row.sender_name,
    senderAddress: row.sender_address,
    code: row.code,
    link: row.link,
    subject: row.subject,
    snippet: row.snippet,
    channel: row.channel,
    accountEmail: row.account_email,
    receivedAt: Date.parse(row.received_at) || Date.now(),
    read: row.read,
  };
}

/** Maps an `email_accounts` row to a linked account. */
export function mapAccountRow(row: EmailAccountRow): EmailAccount {
  return {
    id: row.id,
    provider: row.provider,
    email: row.email,
    status: row.status,
    lastSyncedAt: row.last_synced_at ? Date.parse(row.last_synced_at) || null : null,
    connectedAt: Date.parse(row.connected_at) || Date.now(),
  };
}

/** The newest verification items of the signed-in user. */
export async function fetchVerificationItems(token: string, userId: string): Promise<VerificationItem[]> {
  const query = new URLSearchParams({
    select: "*",
    user_id: `eq.${userId}`,
    order: "received_at.desc",
    limit: "80",
  });
  const rows = await request<VerificationRow[]>(`${REST()}/verification_items?${query.toString()}`, { method: "GET" }, token);
  return rows.map(mapVerificationRow);
}

/** The mailboxes bound to the signed-in user. */
export async function fetchEmailAccounts(token: string, userId: string): Promise<EmailAccount[]> {
  const query = new URLSearchParams({
    select: "id,provider,email,status,last_synced_at,connected_at",
    user_id: `eq.${userId}`,
    order: "connected_at.asc",
  });
  const rows = await request<EmailAccountRow[]>(`${REST()}/email_accounts?${query.toString()}`, { method: "GET" }, token);
  return rows.map(mapAccountRow);
}

/** Marks an item as read. */
export function markItemRead(token: string, id: string): Promise<void> {
  return request<void>(`${REST()}/verification_items?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ read: true }) }, token);
}

/** Removes a bound mailbox (and its items, through `on delete cascade`). */
export function deleteEmailAccount(token: string, id: string): Promise<void> {
  return request<void>(`${REST()}/email_accounts?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" }, token);
}

// ---------------------------------------------------------------------------
// Edge Functions
// ---------------------------------------------------------------------------

/** Asks `gmail-oauth` for the Google consent URL of the signed-in user. */
export function gmailOAuthStart(token: string, redirectTo: string): Promise<{ url: string }> {
  return request<{ url: string }>(`${FUNCTIONS()}/gmail-oauth/start`, { method: "POST", body: JSON.stringify({ redirectTo }) }, token);
}

/** Asks `sync-gmail` to pull new verification messages right now. */
export function syncGmailNow(token: string): Promise<{ synced: number }> {
  return request<{ synced: number }>(`${FUNCTIONS()}/sync-gmail`, { method: "POST", body: JSON.stringify({}) }, token);
}
