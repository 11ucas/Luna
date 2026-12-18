import { adminClient, json, requireUser, withOptions } from "../_shared/http.ts";
import { accessTokenFor, registerWatch, type MailAccountRow } from "../_shared/gmail.ts";

/** Re-registers Gmail push notifications (they expire roughly weekly). */
Deno.serve((req) => withOptions(req, async () => {
  const user = await requireUser(req);
  const admin = adminClient();
  const { data, error } = await admin
    .from("email_accounts")
    .select("*")
    .eq("user_id", user.id)
    .eq("status", "active")
    .limit(1);
  if (error) throw new Error(error.message);
  const account = (data ?? [])[0] as MailAccountRow | undefined;
  if (!account) return json({ ok: false, reason: "no active mailbox" });

  const accessToken = await accessTokenFor(admin, account);
  await registerWatch(admin, user.id, accessToken);
  return json({ ok: true });
}));
