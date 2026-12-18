import type { Env } from "../env";
import { HttpError, randomId } from "../http";
import { decryptToken, encryptToken } from "../crypto";
import type { AccountRow, UserRow } from "../types";
import { ingestMessage, touchAccountSync } from "../inbound";

export interface GmailHeader {
  name: string;
  value: string;
}
export interface GmailPart {
  partId?: string;
  headers?: GmailHeader[];
  mimeType?: string;
  filename?: string;
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
}
export interface GmailMessage {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
}

export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

export function gmailRedirectUri(env: Env): string {
  return env.API_ORIGIN.replace(/\/$/, "") + "/api/oauth/google/callback";
}

export function buildGoogleAuthUrl(env: Env, state: string): string {
  if (!env.GOOGLE_CLIENT_ID) throw new HttpError(500, "服务端未配置 GOOGLE_CLIENT_ID");
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: gmailRedirectUri(env),
    response_type: "code",
    scope: GMAIL_SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString();
}

export async function gmailApi<T>(path: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/" + path, {
    ...init,
    headers: {
      Authorization: "Bearer " + accessToken,
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...((init.headers as Record<string, string> | undefined) ?? {}),
    },
  });
  const text = await response.text();
  if (!response.ok) throw new Error("Gmail API " + response.status + ": " + text.slice(0, 240));
  return (text ? JSON.parse(text) : {}) as T;
}

export function decodeBase64Url(data: string | undefined): string {
  if (!data) return "";
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const bytes = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function headerValue(headers: GmailHeader[] | undefined, name: string): string {
  return headers?.find((header) => header.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

export function messageBody(payload: GmailPart | undefined): { text: string; html: string | null } {
  let text = "";
  let html: string | null = null;
  const walk = (part: GmailPart | undefined) => {
    if (!part) return;
    if (part.parts?.length) {
      for (const child of part.parts) walk(child);
      return;
    }
    if (!part.body?.data) return;
    const decoded = decodeBase64Url(part.body.data);
    if (part.mimeType === "text/plain" && !text) text = decoded;
    if (part.mimeType === "text/html" && !html) html = decoded;
  };
  walk(payload);
  return { text, html };
}

/** Returns a usable Gmail access token, refreshing and persisting it when stale. */
export async function accessTokenFor(env: Env, account: AccountRow): Promise<string> {
  const now = Date.now();
  if (
    account.access_token_encrypted &&
    account.access_token_iv &&
    account.token_expires_at &&
    account.token_expires_at > now + 60_000
  ) {
    return decryptToken(env, account.access_token_encrypted, account.access_token_iv);
  }
  if (!account.refresh_token_encrypted || !account.refresh_token_iv) {
    throw new Error("邮箱授权已失效，请重新绑定");
  }
  const refreshToken = await decryptToken(env, account.refresh_token_encrypted, account.refresh_token_iv);
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });
  if (!response.ok) {
    await env.DB.prepare("UPDATE email_accounts SET status = 'error' WHERE id = ?").bind(account.id).run();
    throw new Error("Google 授权已过期（" + response.status + "），请重新绑定邮箱");
  }
  const data = (await response.json()) as { access_token: string; refresh_token?: string; expires_in: number };
  const access = await encryptToken(env, data.access_token);
  let refresh = null as { ciphertext: string; iv: string } | null;
  if (data.refresh_token) refresh = await encryptToken(env, data.refresh_token);
  const expiresAt = Date.now() + data.expires_in * 1000;
  await env.DB.prepare(
    "UPDATE email_accounts SET access_token_encrypted = ?, access_token_iv = ?, " +
      "refresh_token_encrypted = COALESCE(?, refresh_token_encrypted), " +
      "refresh_token_iv = COALESCE(?, refresh_token_iv), token_expires_at = ?, status = 'active' WHERE id = ?",
  )
    .bind(
      access.ciphertext,
      access.iv,
      refresh?.ciphertext ?? null,
      refresh?.iv ?? null,
      expiresAt,
      account.id,
    )
    .run();
  account.access_token_encrypted = access.ciphertext;
  account.access_token_iv = access.iv;
  account.token_expires_at = expiresAt;
  if (refresh) {
    account.refresh_token_encrypted = refresh.ciphertext;
    account.refresh_token_iv = refresh.iv;
  }
  return data.access_token;
}

export async function registerGoogleWatch(env: Env, account: AccountRow, accessToken: string): Promise<void> {
  if (!env.GMAIL_PUBSUB_TOPIC) return;
  const result = await gmailApi<{ expiration?: string; historyId?: string }>("users/me/watch", accessToken, {
    method: "POST",
    body: JSON.stringify({ topicName: env.GMAIL_PUBSUB_TOPIC, labelIds: ["INBOX"] }),
  });
  const expiration = result.expiration ? Number(result.expiration) : Date.now() + 7 * 86_400_000;
  await env.DB.prepare(
    "UPDATE email_accounts SET push_expires_at = ?, history_id = COALESCE(?, history_id) WHERE id = ?",
  )
    .bind(expiration, result.historyId ?? null, account.id)
    .run();
  account.push_expires_at = expiration;
  if (result.historyId) account.history_id = result.historyId;
}

/** Exchanges the OAuth code, encrypts and stores the Gmail tokens, and starts push notifications. */
export async function connectGoogleAccount(env: Env, userId: string, code: string): Promise<AccountRow> {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new HttpError(500, "服务端未配置 Google OAuth 凭据");
  }
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      code,
      grant_type: "authorization_code",
      redirect_uri: gmailRedirectUri(env),
    }).toString(),
  });
  if (!tokenResponse.ok) throw new Error("Google token exchange failed (" + tokenResponse.status + ")");
  const tokens = (await tokenResponse.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };
  if (!tokens.refresh_token) throw new Error("Google did not return a refresh token");

  const profile = await gmailApi<{ emailAddress?: string; historyId?: string }>(
    "users/me/profile",
    tokens.access_token,
  );
  const email = profile.emailAddress;
  if (!email) throw new Error("Could not read the Gmail address");

  const access = await encryptToken(env, tokens.access_token);
  const refresh = await encryptToken(env, tokens.refresh_token);
  const now = Date.now();
  const id = randomId();
  await env.DB.prepare(
    "INSERT INTO email_accounts " +
      "(id, user_id, provider, email, status, connected_at, last_synced_at, history_id, access_token_encrypted, access_token_iv, refresh_token_encrypted, refresh_token_iv, token_expires_at) " +
      "VALUES (?, ?, 'google', ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(user_id, email) DO UPDATE SET provider = 'google', status = 'active', " +
      "history_id = excluded.history_id, access_token_encrypted = excluded.access_token_encrypted, " +
      "access_token_iv = excluded.access_token_iv, refresh_token_encrypted = excluded.refresh_token_encrypted, " +
      "refresh_token_iv = excluded.refresh_token_iv, token_expires_at = excluded.token_expires_at, " +
      "last_synced_at = excluded.last_synced_at",
  )
    .bind(
      id,
      userId,
      email,
      now,
      now,
      profile.historyId ?? null,
      access.ciphertext,
      access.iv,
      refresh.ciphertext,
      refresh.iv,
      now + tokens.expires_in * 1000,
    )
    .run();

  const row = await env.DB.prepare("SELECT * FROM email_accounts WHERE user_id = ? AND email = ?")
    .bind(userId, email)
    .first<AccountRow>();
  if (!row) throw new Error("保存 Gmail 授权失败");

  try {
    await registerGoogleWatch(env, row, tokens.access_token);
  } catch (watchError) {
    console.warn("Gmail watch registration skipped", watchError);
  }
  return row;
}

interface HistoryResponse {
  history?: { messagesAdded?: { message?: { id?: string } }[] }[];
}

/** Pulls new Gmail messages for one account and writes parsed items through the shared pipeline. */
export async function syncGoogleAccount(env: Env, account: AccountRow): Promise<number> {
  const accessToken = await accessTokenFor(env, account);
  const profile = await gmailApi<{ emailAddress?: string; historyId?: string }>("users/me/profile", accessToken);

  let ids: string[] = [];
  if (account.history_id) {
    try {
      const history = await gmailApi<HistoryResponse>(
        "users/me/history?startHistoryId=" + encodeURIComponent(account.history_id) + "&historyTypes=messageAdded&maxResults=50",
        accessToken,
      );
      ids = (history.history ?? [])
        .flatMap((entry) => entry.messagesAdded ?? [])
        .map((added) => added.message?.id)
        .filter((id): id is string => !!id);
    } catch (error) {
      // An expired or invalid historyId is normal; fall back to a recent search.
      console.warn("history list failed, using message search", error);
    }
  }
  if (ids.length === 0) {
    const query = encodeURIComponent("newer_than:7d in:inbox");
    const list = await gmailApi<{ messages?: { id?: string }[] }>(
      "users/me/messages?maxResults=30&q=" + query,
      accessToken,
    );
    ids = (list.messages ?? []).map((message) => message.id).filter((id): id is string => !!id);
  }

  let synced = 0;
  for (const id of Array.from(new Set(ids)).slice(0, 50)) {
    try {
      const message = await gmailApi<GmailMessage>(
        "users/me/messages/" + encodeURIComponent(id) + "?format=full",
        accessToken,
      );
      const headers = message.payload?.headers ?? [];
      const from = headerValue(headers, "from");
      const subject = headerValue(headers, "subject");
      const { text, html } = messageBody(message.payload);
      const receivedAt = message.internalDate ? Number(message.internalDate) : Date.now();
      const inserted = await ingestMessage(env, account, {
        messageId: message.id || id,
        from,
        subject,
        text,
        html,
        receivedAt: Number.isFinite(receivedAt) ? receivedAt : Date.now(),
      });
      if (inserted) synced += 1;
    } catch (error) {
      console.error("message sync failed", id, error);
    }
  }

  await env.DB.prepare(
    "UPDATE email_accounts SET last_synced_at = ?, history_id = COALESCE(?, history_id), status = 'active' WHERE id = ?",
  )
    .bind(Date.now(), profile.historyId ?? null, account.id)
    .run();
  if (profile.historyId) account.history_id = profile.historyId;
  await touchAccountSync(env, account.id);
  return synced;
}

export async function renewGoogleWatch(env: Env, account: AccountRow): Promise<void> {
  if (!env.GMAIL_PUBSUB_TOPIC) return;
  const accessToken = await accessTokenFor(env, account);
  await registerGoogleWatch(env, account, accessToken);
}