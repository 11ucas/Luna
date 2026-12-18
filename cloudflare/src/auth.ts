import type { Env } from "./env";
import { HttpError, bearerToken, randomId } from "./http";
import type { UserRow } from "./types";

interface SupabaseUser {
  id?: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
}

export interface AuthContext {
  user: UserRow;
  supabaseUserId: string;
}

function metaString(meta: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = meta[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

async function fetchSupabaseUser(env: Env, token: string): Promise<SupabaseUser | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new HttpError(500, "服务端未配置 SUPABASE_URL / SUPABASE_ANON_KEY");
  }
  let response: Response;
  try {
    response = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: "Bearer " + token,
        Accept: "application/json",
      },
    });
  } catch (error) {
    console.warn("supabase auth verify network error", error);
    throw new HttpError(502, "无法验证登录状态，请稍后再试");
  }
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) {
    const text = await response.text();
    console.warn("supabase auth verify failed", response.status, text.slice(0, 200));
    throw new HttpError(502, "无法验证登录状态，请稍后再试");
  }
  return (await response.json()) as SupabaseUser;
}

/**
 * Verifies a Supabase Auth access token with GoTrue, then finds or creates the
 * matching D1 profile row (keyed by Supabase user id, linked by email for
 * accounts created before the migration). Returns null for invalid/expired tokens.
 */
export async function authenticateToken(env: Env, token: string): Promise<AuthContext | null> {
  if (!token) return null;
  const supabaseUser = await fetchSupabaseUser(env, token);
  if (!supabaseUser) return null;
  const supabaseUserId = typeof supabaseUser.id === "string" ? supabaseUser.id : "";
  const email = typeof supabaseUser.email === "string" ? supabaseUser.email.trim().toLowerCase() : "";
  if (!supabaseUserId || !email) return null;

  const meta = supabaseUser.user_metadata ?? {};
  const name = metaString(meta, ["full_name", "name"]) || email.split("@")[0] || email;
  const login = email.split("@")[0] || email;
  const avatar = metaString(meta, ["avatar_url", "picture"]) || null;

  let user = await env.DB.prepare("SELECT * FROM users WHERE supabase_user_id = ?")
    .bind(supabaseUserId)
    .first<UserRow>();
  if (!user) {
    user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<UserRow>();
  }
  if (user) {
    await env.DB.prepare(
      "UPDATE users SET supabase_user_id = ?, avatar_url = COALESCE(avatar_url, ?), name = CASE WHEN name = '' THEN ? ELSE name END WHERE id = ?",
    )
      .bind(supabaseUserId, avatar, name, user.id)
      .run();
    user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first<UserRow>();
  } else {
    const id = randomId();
    await env.DB.prepare(
      "INSERT INTO users (id, email, name, login, avatar_url, created_at, supabase_user_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, email, name, login, avatar, Date.now(), supabaseUserId)
      .run();
    user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
  }
  if (!user) throw new HttpError(500, "保存账号失败");
  return { user, supabaseUserId };
}

export async function requireAuth(request: Request, env: Env): Promise<AuthContext> {
  const token = bearerToken(request);
  if (!token) throw new HttpError(401, "请先登录");
  const auth = await authenticateToken(env, token);
  if (!auth) throw new HttpError(401, "登录已过期，请重新登录");
  return auth;
}
