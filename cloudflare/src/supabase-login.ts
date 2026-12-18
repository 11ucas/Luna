import type { Env } from "./env";
import { HttpError } from "./http";
import { decryptToken, encryptToken } from "./crypto";

export const PENDING_LOGIN_TTL_MS = 10 * 60_000;

interface PendingRow {
  handle: string;
  verifier_encrypted: string;
  verifier_iv: string;
  session_encrypted: string | null;
  session_iv: string | null;
  status: "pending" | "ready" | "error";
  error: string | null;
  expires_at: number;
  created_at: number;
}

function validHandle(value: unknown): string {
  const handle = typeof value === "string" ? value : "";
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(handle)) throw new HttpError(400, "无效的登录状态");
  return handle;
}

function validVerifier(value: unknown): string {
  const verifier = typeof value === "string" ? value : "";
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) throw new HttpError(400, "无效的 PKCE 参数");
  return verifier;
}

/** App registers its PKCE verifier before sending the user to Supabase Auth. */
export async function startPendingLogin(env: Env, rawHandle: unknown, rawVerifier: unknown): Promise<void> {
  const handle = validHandle(rawHandle);
  const verifier = validVerifier(rawVerifier);
  const encrypted = await encryptToken(env, verifier);
  const now = Date.now();
  await env.DB.prepare(
    "INSERT OR REPLACE INTO auth_pending_sessions " +
      "(handle, verifier_encrypted, verifier_iv, session_encrypted, session_iv, status, error, expires_at, created_at) " +
      "VALUES (?, ?, ?, NULL, NULL, 'pending', NULL, ?, ?)",
  )
    .bind(handle, encrypted.ciphertext, encrypted.iv, now + PENDING_LOGIN_TTL_MS, now)
    .run();
}

async function markError(env: Env, handle: string, message: string): Promise<void> {
  await env.DB.prepare("UPDATE auth_pending_sessions SET status = 'error', error = ? WHERE handle = ?")
    .bind(message.slice(0, 400), handle)
    .run();
}

/**
 * Server-side Supabase OAuth callback: exchanges the authorization code
 * (with the stored PKCE verifier) for a Supabase session and keeps it
 * encrypted until the app polls for it.
 */
export async function completePendingLogin(
  env: Env,
  rawHandle: unknown,
  code: string,
  oauthError: string,
): Promise<{ ok: boolean; message: string }> {
  const handle = typeof rawHandle === "string" ? rawHandle : "";
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(handle)) return { ok: false, message: "登录会话无效，请回到 Luna 重新登录。" };
  const row = await env.DB.prepare("SELECT * FROM auth_pending_sessions WHERE handle = ?")
    .bind(handle)
    .first<PendingRow>();
  if (!row) return { ok: false, message: "登录会话不存在或已过期，请回到 Luna 重新登录。" };
  if (row.expires_at < Date.now()) {
    await env.DB.prepare("DELETE FROM auth_pending_sessions WHERE handle = ?").bind(handle).run();
    return { ok: false, message: "登录已超时，请回到 Luna 重新登录。" };
  }
  if (oauthError) {
    await markError(env, handle, oauthError);
    return { ok: false, message: "登录未完成：" + oauthError };
  }
  if (!code) {
    await markError(env, handle, "missing code");
    return { ok: false, message: "登录未完成：缺少授权码。" };
  }
  try {
    const verifier = await decryptToken(env, row.verifier_encrypted, row.verifier_iv);
    const response = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/token?grant_type=pkce", {
      method: "POST",
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
    });
    const text = await response.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = {};
    }
    if (!response.ok || typeof data.access_token !== "string" || typeof data.refresh_token !== "string") {
      const message =
        (typeof data.error_description === "string" && data.error_description) ||
        (typeof data.msg === "string" && data.msg) ||
        (typeof data.error === "string" && data.error) ||
        ("Supabase token exchange failed (" + response.status + ")");
      console.warn("supabase pending login token exchange failed", response.status, message);
      await markError(env, handle, message);
      return { ok: false, message: "登录校验失败，请回到 Luna 重试。" };
    }
    const encrypted = await encryptToken(env, JSON.stringify(data));
    await env.DB.prepare(
      "UPDATE auth_pending_sessions SET status = 'ready', error = NULL, session_encrypted = ?, session_iv = ? WHERE handle = ?",
    )
      .bind(encrypted.ciphertext, encrypted.iv, handle)
      .run();
    return { ok: true, message: "登录成功，请回到 Luna 应用。" };
  } catch (error) {
    console.error("supabase pending login exchange error", error);
    await markError(env, handle, "token exchange failed");
    return { ok: false, message: "登录校验失败，请回到 Luna 重试。" };
  }
}

export type PollResult =
  | { status: "pending" }
  | { status: "ready"; session: Record<string, unknown> }
  | { status: "error"; error: string };

/** App polls this until the browser callback has produced a Supabase session. */
export async function pollPendingLogin(env: Env, rawHandle: unknown): Promise<PollResult> {
  const handle = typeof rawHandle === "string" ? rawHandle : "";
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(handle)) throw new HttpError(400, "无效的登录状态");
  const row = await env.DB.prepare("SELECT * FROM auth_pending_sessions WHERE handle = ?")
    .bind(handle)
    .first<PendingRow>();
  if (!row) return { status: "error", error: "登录会话已失效，请重新登录" };
  if (row.expires_at < Date.now()) {
    await env.DB.prepare("DELETE FROM auth_pending_sessions WHERE handle = ?").bind(handle).run();
    return { status: "error", error: "登录已超时，请重新登录" };
  }
  if (row.status === "error") {
    await env.DB.prepare("DELETE FROM auth_pending_sessions WHERE handle = ?").bind(handle).run();
    return { status: "error", error: row.error || "登录未完成" };
  }
  if (row.status === "ready" && row.session_encrypted && row.session_iv) {
    try {
      const json = await decryptToken(env, row.session_encrypted, row.session_iv);
      const session = JSON.parse(json) as Record<string, unknown>;
      await env.DB.prepare("DELETE FROM auth_pending_sessions WHERE handle = ?").bind(handle).run();
      return { status: "ready", session };
    } catch (error) {
      console.error("decrypt pending session failed", error);
      await env.DB.prepare("DELETE FROM auth_pending_sessions WHERE handle = ?").bind(handle).run();
      return { status: "error", error: "登录数据处理失败，请重新登录" };
    }
  }
  return { status: "pending" };
}
