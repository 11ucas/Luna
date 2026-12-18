import type { Env, InboundEmailMessage } from "./env";
import {
  HttpError,
  bearerToken,
  errorResponse,
  randomId,
  readJson,
  redirect,
  respond,
  safeRedirect,
  validateRedirect,
  corsHeaders,
} from "./http";
import { base64UrlDecodeString, randomToken } from "./crypto";
import { authenticateToken, requireAuth } from "./auth";
import {
  serializeAccount,
  serializeItem,
  serializeUser,
  type AccountRow,
  type OAuthStateRow,
  type VerificationRow,
} from "./types";
import { buildGoogleAuthUrl, connectGoogleAccount, renewGoogleWatch } from "./providers/google";
import { createForwardingAccount, handleInboundEmail } from "./providers/forwarding";
import { completePendingLogin, pollPendingLogin, startPendingLogin } from "./supabase-login";
import { syncAccount } from "./providers/index";
import { UserHub } from "./realtime";

export { UserHub };

const LUNA_SCHEME = "luna";

function legacyEmailRedirect(env: Env): string {
  return LUNA_SCHEME + "://email/callback";
}

function htmlPage(ok: boolean, title: string, message: string): Response {
  const color = ok ? "#16a34a" : "#dc2626";
  const html =
    "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\" />" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />" +
    "<title>" + title + "</title><style>" +
    "body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f6f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#111827}" +
    ".card{max-width:420px;margin:24px;padding:32px;border-radius:16px;background:#fff;border:1px solid #e5e7eb;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.06)}" +
    "h1{font-size:20px;margin:0 0 12px}p{font-size:14px;line-height:1.6;color:#4b5563;margin:0}" +
    ".dot{width:44px;height:44px;border-radius:50%;background:" + color + ";margin:0 auto 18px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:24px}" +
    "</style></head><body><div class=\"card\"><div class=\"dot\">" + (ok ? "✓" : "!") + "</div><h1>" + title + "</h1><p>" + message + "</p></div></body></html>";
  return new Response(html, {
    status: ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function handleGoogleCallback(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const params = url.searchParams;
  const state = params.get("state") ?? "";
  const saved = state
    ? await env.DB.prepare("SELECT * FROM oauth_states WHERE state = ?").bind(state).first<OAuthStateRow>()
    : null;
  if (saved) await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();

  if (!saved) return htmlPage(false, "Gmail 绑定未完成", "授权会话不存在或已过期，请回到 Luna 重新发起绑定。");
  const oauthError = params.get("error");
  if (oauthError) return htmlPage(false, "Gmail 绑定未完成", "Google 授权被取消或失败：" + oauthError);
  const code = params.get("code");
  if (!code) return htmlPage(false, "Gmail 绑定未完成", "缺少授权码，请回到 Luna 重试。");
  if (saved.expires_at < Date.now()) return htmlPage(false, "Gmail 绑定未完成", "授权已超时，请回到 Luna 重试。");
  try {
    const account = await connectGoogleAccount(env, saved.user_id, code);
    ctx.waitUntil(
      syncAccount(env, account).catch((error) => console.warn("initial gmail sync failed", account.id, error)),
    );
    return htmlPage(true, "Gmail 绑定成功", "请回到 Luna 应用，邮箱会自动出现。");
  } catch (error) {
    console.error("google oauth callback failed", error);
    return htmlPage(false, "Gmail 绑定未完成", error instanceof Error ? error.message : "绑定失败");
  }
}

async function runPubsubSync(env: Env, notification: { emailAddress?: string; historyId?: string }): Promise<void> {
  if (!notification.emailAddress) return;
  const rows = await env.DB.prepare(
    "SELECT * FROM email_accounts WHERE email = ? AND provider = 'google' AND status = 'active' LIMIT 20",
  )
    .bind(notification.emailAddress)
    .all<AccountRow>();
  for (const account of rows.results) {
    try {
      await syncAccount(env, account);
    } catch (error) {
      console.error("pubsub sync failed", account.id, error);
    }
  }
}

async function runMaintenance(env: Env): Promise<void> {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM verification_items WHERE received_at < ?").bind(now - 30 * 86_400_000),
    env.DB.prepare("DELETE FROM login_codes WHERE created_at < ? OR expires_at < ?").bind(
      now - 86_400_000,
      now - 86_400_000,
    ),
    env.DB.prepare("DELETE FROM oauth_states WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM auth_pending_sessions WHERE expires_at < ?").bind(now - 3_600_000),
  ]);

  const rows = await env.DB.prepare(
    "SELECT * FROM email_accounts WHERE provider = 'google' AND status = 'active' LIMIT 100",
  ).all<AccountRow>();
  for (const account of rows.results) {
    try {
      const pushFresh = !!account.push_expires_at && account.push_expires_at > now + 24 * 3_600_000;
      if (env.GMAIL_PUBSUB_TOPIC && !pushFresh) {
        await renewGoogleWatch(env, account);
      }
      if (!env.GMAIL_PUBSUB_TOPIC || !pushFresh) {
        await syncAccount(env, account);
      }
    } catch (error) {
      console.warn("scheduled account maintenance failed", account.id, error);
    }
  }
}

async function handleRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  if (path === "/api/health" && method === "GET") {
    return respond(request, { ok: true, name: "luna-api", time: Date.now() });
  }

  // Supabase Auth OAuth login: app registers PKCE verifier, browser returns to the
  // Worker callback, and the app polls for the resulting Supabase session.
  if (path === "/api/auth/session/start" && method === "POST") {
    const body = await readJson<{ handle?: string; verifier?: string }>(request);
    await startPendingLogin(env, body.handle, body.verifier);
    return respond(request, { ok: true });
  }

  if (path === "/api/auth/session/poll" && method === "GET") {
    const result = await pollPendingLogin(env, url.searchParams.get("handle"));
    return respond(request, result);
  }

  if (path === "/api/auth/supabase/callback" && method === "GET") {
    const result = await completePendingLogin(
      env,
      url.searchParams.get("h"),
      url.searchParams.get("code") ?? "",
      url.searchParams.get("error_description") || url.searchParams.get("error") || "",
    );
    return htmlPage(result.ok, result.ok ? "Luna 登录成功" : "Luna 登录未完成", result.message);
  }

  if (path === "/api/me" && method === "GET") {
    const auth = await requireAuth(request, env);
    return respond(request, { user: serializeUser(auth.user) });
  }

  // -------------------------------------------------------------------------
  // Mailboxes
  // -------------------------------------------------------------------------

  if (path === "/api/accounts" && method === "GET") {
    const auth = await requireAuth(request, env);
    const rows = await env.DB.prepare("SELECT * FROM email_accounts WHERE user_id = ? ORDER BY connected_at ASC")
      .bind(auth.user.id)
      .all<AccountRow>();
    return respond(request, { accounts: rows.results.map(serializeAccount) });
  }

  if (path === "/api/accounts/google/start" && method === "POST") {
    const auth = await requireAuth(request, env);
    const body = await readJson<{ redirectTo?: string }>(request);
    const redirectTo = validateRedirect(env, body.redirectTo ?? legacyEmailRedirect(env));
    const state = randomToken(24);
    const now = Date.now();
    await env.DB.prepare(
      "INSERT INTO oauth_states (state, user_id, provider, redirect_to, expires_at, created_at) VALUES (?, ?, 'google', ?, ?, ?)",
    )
      .bind(state, auth.user.id, redirectTo, now + 10 * 60_000, now)
      .run();
    return respond(request, { url: buildGoogleAuthUrl(env, state) });
  }

  if (path === "/api/oauth/google/callback" && method === "GET") {
    return handleGoogleCallback(request, env, ctx);
  }

  if (path === "/api/accounts/forwarding" && method === "POST") {
    const auth = await requireAuth(request, env);
    const account = await createForwardingAccount(env, auth.user.id);
    return respond(request, { account: serializeAccount(account) }, 201);
  }

  if (path === "/api/accounts/sync" && method === "POST") {
    const auth = await requireAuth(request, env);
    const rows = await env.DB.prepare(
      "SELECT * FROM email_accounts WHERE user_id = ? AND status = 'active' AND provider = 'google'",
    )
      .bind(auth.user.id)
      .all<AccountRow>();
    let synced = 0;
    for (const account of rows.results) {
      try {
        synced += await syncAccount(env, account);
      } catch (error) {
        console.warn("manual sync failed", account.id, error);
      }
    }
    return respond(request, { synced });
  }

  let match = path.match(/^\/api\/accounts\/([^/]+)$/);
  if (match && method === "DELETE") {
    const auth = await requireAuth(request, env);
    const id = decodeURIComponent(match[1]);
    const row = await env.DB.prepare("SELECT * FROM email_accounts WHERE id = ? AND user_id = ?")
      .bind(id, auth.user.id)
      .first<AccountRow>();
    if (!row) throw new HttpError(404, "邮箱不存在");
    await env.DB.batch([
      env.DB.prepare("DELETE FROM verification_items WHERE account_id = ? AND user_id = ?").bind(id, auth.user.id),
      env.DB.prepare("DELETE FROM email_accounts WHERE id = ? AND user_id = ?").bind(id, auth.user.id),
    ]);
    return respond(request, { ok: true });
  }

  // -------------------------------------------------------------------------
  // Verification items
  // -------------------------------------------------------------------------

  if (path === "/api/items" && method === "GET") {
    const auth = await requireAuth(request, env);
    const rows = await env.DB.prepare(
      "SELECT * FROM verification_items WHERE user_id = ? ORDER BY received_at DESC LIMIT 80",
    )
      .bind(auth.user.id)
      .all<VerificationRow>();
    return respond(request, { items: rows.results.map(serializeItem) });
  }

  match = path.match(/^\/api\/items\/([^/]+)\/read$/);
  if (match && method === "PATCH") {
    const auth = await requireAuth(request, env);
    const id = decodeURIComponent(match[1]);
    await env.DB.prepare("UPDATE verification_items SET read = 1 WHERE id = ? AND user_id = ?")
      .bind(id, auth.user.id)
      .run();
    return respond(request, { ok: true });
  }

  // -------------------------------------------------------------------------
  // Realtime: per-user Durable Object WebSocket hub
  // -------------------------------------------------------------------------

  if (path === "/api/realtime" && method === "GET") {
    const token = url.searchParams.get("token") ?? "";
    const auth = await authenticateToken(env, token);
    if (!auth) throw new HttpError(401, "登录已过期，请重新登录");
    if ((request.headers.get("Upgrade") ?? "").toLowerCase() !== "websocket") {
      throw new HttpError(426, "需要 WebSocket 连接");
    }
    const stub = env.USER_HUB.get(env.USER_HUB.idFromName(auth.user.id));
    return stub.fetch(request);
  }

  // -------------------------------------------------------------------------
  // Gmail Pub/Sub push hook (called by Google, authenticated by shared secret)
  // -------------------------------------------------------------------------

  if (path === "/api/hooks/gmail-pubsub" && method === "POST") {
    const secret = env.GMAIL_PUBSUB_SECRET;
    if (!secret || url.searchParams.get("token") !== secret) {
      throw new HttpError(401, "unauthorized");
    }
    const body = await readJson<{ message?: { data?: string } }>(request);
    let notification: { emailAddress?: string; historyId?: string } = {};
    try {
      if (body.message?.data) notification = JSON.parse(base64UrlDecodeString(body.message.data));
    } catch {
      return respond(request, { ok: true });
    }
    ctx.waitUntil(runPubsubSync(env, notification));
    return respond(request, { ok: true });
  }

  throw new HttpError(404, "接口不存在");
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await handleRequest(request, env, ctx);
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(request, error.status, error.message);
      console.error("unhandled error", error);
      return errorResponse(request, 500, "服务器内部错误，请稍后再试");
    }
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runMaintenance(env).catch((error) => console.error("scheduled maintenance failed", error)));
  },

  async email(message: InboundEmailMessage, env: Env, _ctx: ExecutionContext): Promise<void> {
    try {
      await handleInboundEmail(env, message);
    } catch (error) {
      console.error("inbound email failed", error);
    }
  },
} satisfies ExportedHandler<Env>;