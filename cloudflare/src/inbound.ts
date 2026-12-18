import type { Env } from "./env";
import type { AccountRow, VerificationItemDto, VerificationRow } from "./types";
import { serializeItem } from "./types";
import { parseMessage } from "./parser";
import { notifyUser } from "./realtime";

export interface IncomingMessage {
  messageId: string;
  from: string;
  subject: string;
  text: string;
  html?: string | null;
  receivedAt?: number;
}

/**
 * Shared ingestion pipeline for every mailbox channel (Gmail sync, Cloudflare
 * forwarding, and future Outlook / IMAP adapters): parse, dedupe, persist and
 * push to all of the user's connected devices.
 */
export async function ingestMessage(
  env: Env,
  account: AccountRow,
  incoming: IncomingMessage,
): Promise<VerificationItemDto | null> {
  const parsed = parseMessage(incoming.from, incoming.subject, incoming.text, incoming.html ?? null);
  if (!parsed.kind) return null;

  const now = Date.now();
  const receivedAt = incoming.receivedAt ?? now;
  const id = crypto.randomUUID();
  const messageId = incoming.messageId.slice(0, 500);
  const result = await env.DB.prepare(
    "INSERT OR IGNORE INTO verification_items " +
      "(id, user_id, account_id, message_id, kind, sender_name, sender_address, code, link, subject, snippet, channel, account_email, received_at, read, created_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'email', ?, ?, 0, ?)",
  )
    .bind(
      id,
      account.user_id,
      account.id,
      messageId,
      parsed.kind,
      parsed.senderName,
      parsed.senderAddress,
      parsed.code,
      parsed.link,
      parsed.subject,
      parsed.snippet,
      account.email,
      receivedAt,
      now,
    )
    .run();
  if ((result.meta?.changes ?? 0) === 0) return null;

  const row = await env.DB.prepare("SELECT * FROM verification_items WHERE id = ?").bind(id).first<VerificationRow>();
  if (!row) return null;
  const item = serializeItem(row);
  await notifyUser(env, account.user_id, item);
  return item;
}

export async function touchAccountSync(env: Env, accountId: string): Promise<void> {
  await env.DB.prepare("UPDATE email_accounts SET last_synced_at = ? WHERE id = ?")
    .bind(Date.now(), accountId)
    .run();
}
