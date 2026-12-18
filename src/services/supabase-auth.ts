import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../config";
import type { User } from "../types";
import { ApiError } from "./api";

/** The GoTrue user object as Supabase returns it. */
export interface SupabaseUser {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
}

/** A Supabase Auth session response (the subset Luna uses). */
export interface SupabaseSessionResponse {
  access_token: string;
  refresh_token: string;
  /** Unix seconds. */
  expires_at: number;
  user: SupabaseUser;
}

/** The live Luna session backed by Supabase Auth. */
export interface LiveSession {
  accessToken: string;
  refreshToken: string;
  /** Unix seconds. */
  expiresAt: number;
  user: User;
}

interface AuthRequestOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
}

async function authRequest<T>(path: string, options: AuthRequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    Accept: "application/json",
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  let response: Response;
  try {
    response = await fetch(`${SUPABASE_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError("无法连接 Supabase 登录服务，请检查网络后重试", 0);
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
      (typeof body.error_description === "string" && body.error_description) ||
      (typeof body.msg === "string" && body.msg) ||
      (typeof body.message === "string" && body.message) ||
      (typeof body.error === "string" && body.error) ||
      `登录请求失败（${response.status}）`;
    throw new ApiError(message, response.status);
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
// Supabase Auth (GoTrue)
// ---------------------------------------------------------------------------

/** The Supabase authorize URL for Google OAuth; it redirects back to redirectTo with a PKCE code. */
export function authorizeUrl(options: { provider: string; redirectTo: string; codeChallenge: string; state: string }): string {
  const params = new URLSearchParams({
    provider: options.provider,
    redirect_to: options.redirectTo,
    code_challenge: options.codeChallenge,
    code_challenge_method: "s256",
    state: options.state,
  });
  return `${SUPABASE_URL}/auth/v1/authorize?${params.toString()}`;
}

/** Exchanges the PKCE code from the OAuth callback for a Supabase session. */
export function exchangeCode(code: string, verifier: string): Promise<SupabaseSessionResponse> {
  return authRequest<SupabaseSessionResponse>("/auth/v1/token?grant_type=pkce", {
    method: "POST",
    body: { auth_code: code, code_verifier: verifier },
  });
}

/** Refreshes an expired access token. */
export function refreshSession(refreshToken: string): Promise<SupabaseSessionResponse> {
  return authRequest<SupabaseSessionResponse>("/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    body: { refresh_token: refreshToken },
  });
}

/** Revokes the current device session ("local") or every session of the user ("global"). */
export async function signOutRemote(token: string, scope: "local" | "global" = "local"): Promise<void> {
  await authRequest<unknown>(`/auth/v1/logout?scope=${scope}`, { method: "POST", body: {}, token });
}

/** Maps a GoTrue user (Google profile metadata) to Luna's user model. */
export function mapSupabaseUser(user: SupabaseUser): User {
  const meta = user.user_metadata ?? {};
  const pick = (key: string) => (typeof meta[key] === "string" ? (meta[key] as string) : "");
  const email = user.email ?? null;
  const local = email ? email.split("@")[0] : "";
  const login = pick("user_name") || pick("preferred_username") || pick("login") || local || "user";
  const name = pick("full_name") || pick("name") || local || login;
  const avatar = pick("avatar_url") || pick("picture") || null;
  return {
    id: user.id,
    name,
    login,
    email,
    avatarUrl: avatar,
  };
}

export function toLiveSession(raw: SupabaseSessionResponse): LiveSession {
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    expiresAt: raw.expires_at,
    user: mapSupabaseUser(raw.user),
  };
}
