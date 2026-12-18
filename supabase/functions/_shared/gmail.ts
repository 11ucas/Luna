import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { requiredEnv } from "./http.ts";
import { decryptToken, encryptToken } from "./crypto.ts";

export interface GmailHeader { name: string; value: string }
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
export interface MailAccountRow {
  id: string;
  user_id: string;
  email: string;
  status: "active" | "error" | "paused";
  history_id: string | null;
  access_token_encrypted: string | null;
  refresh_token_encrypted: string | null;
  token_iv: string | null;
  token_expires_at: string | null;
}

export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

export function gmailRedirectUri(): string {
  return `${requiredEnv("SUPABASE_URL")}/functions/v1/gmail-oauth/callback`;
}

export async function gmailApi<T>(path: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Gmail API ${response.status}: ${text.slice(0, 240)}`);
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

/** Returns a usable access token, refreshing and persisting it when stale. */
export async function accessTokenFor(admin: SupabaseClient, account: MailAccountRow): Promise<string> {
  if (
    account.access_token_encrypted &&
    account.token_iv &&
    account.token_expires_at &&
    Date.parse(account.token_expires_at) > Date.now() + 60_000
  ) {
    return decryptToken(account.access_token_encrypted, account.token_iv);
  }
  if (!account.refresh_token_encrypted || !account.token_iv) throw new Error("邮箱授权已失效，请重新绑定");

  const refreshToken = await decryptToken(account.refresh_token_encrypted, account.token_iv);
  const params = new URLSearchParams({
    client_id: requiredEnv("GOOGLE_CLIENT_ID"),
    client_secret: requiredEnv("GOOGLE_CLIENT_SECRET"),
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });
  if (!response.ok) {
    await admin.from("email_accounts").update({ status: "error" }).eq("id", account.id);
    throw new Error(`Google 授权已过期（${response.status}），请重新绑定邮箱`);
  }
  const data = await response.json() as { access_token: string; refresh_token?: string; expires_in: number };

  const encrypted = await encryptToken(data.access_token);
  const update: Record<string, unknown> = {
    access_token_encrypted: encrypted.ciphertext,
    token_iv: encrypted.iv,
    token_expires_at: new Date(Date.now() + data.expires_in * 1000).toISOString(),
    status: "active",
  };
  if (data.refresh_token) {
    const rotated = await encryptToken(data.refresh_token);
    update.refresh_token_encrypted = rotated.ciphertext;
    update.token_iv = rotated.iv;
  }
  const { error } = await admin.from("email_accounts").update(update).eq("id", account.id);
  if (error) throw new Error(error.message);
  return data.access_token;
}

/** Registers Gmail push notifications. Safe to ignore when Pub/Sub is not configured. */
export async function registerWatch(admin: SupabaseClient, userId: string, accessToken: string): Promise<void> {
  const topic = Deno.env.get("GMAIL_PUBSUB_TOPIC");
  if (!topic) return;
  const result = await gmailApi<{ expiration?: string; historyId?: string }>(`users/me/watch`, accessToken, {
    method: "POST",
    body: JSON.stringify({ topicName: topic, labelIds: ["INBOX"] }),
  });
  const { error } = await admin.from("gmail_subscriptions").upsert({
    user_id: userId,
    topic,
    expires_at: result.expiration ? new Date(Number(result.expiration)).toISOString() : null,
    history_id: result.historyId ?? null,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
}
