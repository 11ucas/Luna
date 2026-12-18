import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  accessTokenFor,
  gmailApi,
  headerValue,
  messageBody,
  type GmailMessage,
  type MailAccountRow,
} from "./gmail.ts";
import { parseMessage } from "./parser.ts";

interface HistoryResponse {
  history?: { messagesAdded?: { message?: { id?: string } }[] }[];
}

/** Pulls new Gmail messages for one account and writes parsed rows. */
export async function syncAccount(
  admin: SupabaseClient,
  account: MailAccountRow,
  existingToken?: string,
): Promise<number> {
  const accessToken = existingToken ?? await accessTokenFor(admin, account);
  const profile = await gmailApi<{ emailAddress?: string; historyId?: string }>("users/me/profile", accessToken);

  let ids: string[] = [];
  if (account.history_id) {
    try {
      const history = await gmailApi<HistoryResponse>(
        `users/me/history?startHistoryId=${encodeURIComponent(account.history_id)}&historyTypes=messageAdded&maxResults=50`,
        accessToken,
      );
      ids = (history.history ?? [])
        .flatMap((entry) => entry.messagesAdded ?? [])
        .map((added) => added.message?.id)
        .filter((id): id is string => !!id);
    } catch (error) {
      // An expired/invalid historyId is normal; fall back to a recent search.
      console.warn("history list failed, using message search", error);
    }
  }
  if (ids.length === 0) {
    const query = encodeURIComponent("newer_than:7d in:inbox");
    const list = await gmailApi<{ messages?: { id?: string }[] }>(
      `users/me/messages?maxResults=30&q=${query}`,
      accessToken,
    );
    ids = (list.messages ?? []).map((message) => message.id).filter((id): id is string => !!id);
  }

  let synced = 0;
  for (const id of ids.slice(0, 50)) {
    try {
      const message = await gmailApi<GmailMessage>(
        `users/me/messages/${encodeURIComponent(id)}?format=full`,
        accessToken,
      );
      const headers = message.payload?.headers ?? [];
      const from = headerValue(headers, "from");
      const subject = headerValue(headers, "subject");
      const { text, html } = messageBody(message.payload);
      const parsed = parseMessage(from, subject, text, html);
      if (!parsed.kind) continue;

      const receivedAt = message.internalDate
        ? new Date(Number(message.internalDate)).toISOString()
        : new Date().toISOString();
      const { error } = await admin.from("verification_items").upsert({
        user_id: account.user_id,
        account_id: account.id,
        message_id: id,
        kind: parsed.kind,
        sender_name: parsed.senderName,
        sender_address: parsed.senderAddress,
        code: parsed.code,
        link: parsed.link,
        subject: parsed.subject,
        snippet: parsed.snippet,
        channel: "email",
        account_email: account.email,
        received_at: receivedAt,
        read: false,
      }, { onConflict: "user_id,message_id", ignoreDuplicates: true });
      if (!error) synced += 1;
      else console.error("insert verification item failed", error.message);
    } catch (error) {
      console.error("message parse failed", id, error);
    }
  }

  const { error } = await admin.from("email_accounts").update({
    last_synced_at: new Date().toISOString(),
    history_id: profile.historyId ?? account.history_id,
    status: "active",
  }).eq("id", account.id);
  if (error) console.error("update account sync state failed", error.message);
  return synced;
}
