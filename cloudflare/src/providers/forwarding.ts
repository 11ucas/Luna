import PostalMime from "postal-mime";
import type { Env, InboundEmailMessage } from "../env";
import { HttpError, randomId } from "../http";
import { sha256Hex, toHex } from "../crypto";
import type { AccountRow } from "../types";
import { ingestMessage, touchAccountSync } from "../inbound";

/**
 * Universal mailbox channel: each bound forwarding account owns a unique
 * address on our Cloudflare domain. Users enable auto-forwarding in QQ Mail,
 * 163 Mail, Outlook, iCloud or any other provider; Cloudflare Email Routing
 * delivers the raw message to this Worker.
 */
export async function createForwardingAccount(env: Env, userId: string): Promise<AccountRow> {
  if (!env.MAIL_DOMAIN) throw new HttpError(500, "服务端未配置 MAIL_DOMAIN");
  const local = "u_" + toHex(crypto.getRandomValues(new Uint8Array(10)));
  const email = local + "@" + env.MAIL_DOMAIN;
  const id = randomId();
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO email_accounts (id, user_id, provider, email, status, connected_at, last_synced_at) VALUES (?, ?, 'forwarding', ?, 'active', ?, ?)",
  )
    .bind(id, userId, email, now, now)
    .run();
  const row = await env.DB.prepare("SELECT * FROM email_accounts WHERE id = ?").bind(id).first<AccountRow>();
  if (!row) throw new HttpError(500, "创建转发地址失败");
  return row;
}

export async function handleInboundEmail(env: Env, message: InboundEmailMessage): Promise<void> {
  const recipient = (message.to ?? "").trim().toLowerCase();
  if (!recipient) return;
  const account = await env.DB.prepare(
    "SELECT * FROM email_accounts WHERE lower(email) = ? AND provider = 'forwarding' AND status = 'active' LIMIT 1",
  )
    .bind(recipient)
    .first<AccountRow>();
  if (!account) return;

  const raw = await new Response(message.raw).arrayBuffer();
  const parsed = await new PostalMime().parse(raw);
  const fromAddress = parsed.from?.address ?? message.from ?? "";
  const fromName = parsed.from?.name ?? "";
  const from = fromName ? fromName + " <" + fromAddress + ">" : fromAddress;
  const subject = parsed.subject ?? "";
  const text = parsed.text ?? "";
  const html = parsed.html ?? null;

  const rawMessageId = parsed.messageId || message.headers.get("message-id") || "";
  const messageId = rawMessageId
    ? "fwd:" + rawMessageId.slice(0, 400)
    : "fwd:" + (await sha256Hex(from + "|" + subject + "|" + text + "|" + (parsed.date ?? ""))).slice(0, 40);
  const parsedDate = parsed.date ? Date.parse(parsed.date) : Number.NaN;
  const receivedAt = Number.isFinite(parsedDate) ? parsedDate : Date.now();

  await ingestMessage(env, account, { messageId, from, subject, text, html, receivedAt });
  await touchAccountSync(env, account.id);
}
