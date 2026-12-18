import { adminClient, json, readJson, requiredEnv, withOptions } from "../_shared/http.ts";
import { decodeBase64Url, type MailAccountRow } from "../_shared/gmail.ts";
import { syncAccount } from "../_shared/sync.ts";

/**
 * Gmail Pub/Sub push endpoint. The subscription must append
 * `?token=<GMAIL_PUBSUB_SECRET>` to the push URL; `verify_jwt` is false for
 * this function because Google sends an OIDC token, not a Supabase one.
 */
Deno.serve((req) => withOptions(req, async () => {
  const url = new URL(req.url);
  if (url.searchParams.get("token") !== requiredEnv("GMAIL_PUBSUB_SECRET")) {
    return json({ error: "unauthorized" }, 401);
  }

  const payload = await readJson<{ message?: { data?: string } }>(req);
  let notification: { emailAddress?: string; historyId?: string } = {};
  try {
    notification = JSON.parse(decodeBase64Url(payload.message?.data));
  } catch {
    return json({ ok: true });
  }
  if (!notification.emailAddress) return json({ ok: true });

  const admin = adminClient();
  // Keep the OLD historyId: syncAccount uses it as the exclusive start cursor.
  const { data: accounts, error } = await admin
    .from("email_accounts")
    .select("*")
    .eq("email", notification.emailAddress)
    .eq("status", "active")
    .limit(20);
  if (error) throw new Error(error.message);

  for (const account of (accounts ?? []) as MailAccountRow[]) {
    try {
      await syncAccount(admin, account);
    } catch (caught) {
      console.error("pubsub sync failed", account.id, caught);
    }
  }
  return json({ ok: true });
}));
