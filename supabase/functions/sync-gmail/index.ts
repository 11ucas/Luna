import { adminClient, json, requireUser, withOptions } from "../_shared/http.ts";
import { syncAccount } from "../_shared/sync.ts";
import { accessTokenFor, registerWatch, type MailAccountRow } from "../_shared/gmail.ts";

Deno.serve((req) => withOptions(req, async () => {
  const user = await requireUser(req);
  const admin = adminClient();
  const { data, error } = await admin
    .from("email_accounts")
    .select("*")
    .eq("user_id", user.id)
    .eq("status", "active");
  if (error) throw new Error(error.message);

  let synced = 0;
  let watchToken: string | null = null;
  const rows = (data ?? []) as MailAccountRow[];
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    try {
      const token = await accessTokenFor(admin, row);
      if (index === 0) watchToken = token;
      synced += await syncAccount(admin, row, token);
    } catch (caught) {
      console.error("sync account failed", row.id, caught);
    }
  }

  // Gmail watches expire after about a week; renew on any manual/background sync.
  if (watchToken) {
    const { data: subscription } = await admin
      .from("gmail_subscriptions")
      .select("expires_at")
      .eq("user_id", user.id)
      .maybeSingle();
    if (!subscription?.expires_at || Date.parse(subscription.expires_at) < Date.now() + 12 * 3_600_000) {
      try {
        await registerWatch(admin, user.id, watchToken);
      } catch (caught) {
        console.warn("Gmail watch renewal skipped", caught);
      }
    }
  }

  return json({ synced });
}));
