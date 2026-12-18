import type { Env } from "../env";
import type { AccountRow } from "../types";
import { syncGoogleAccount } from "./google";

/**
 * Provider adapter registry. Google is pull-based (Gmail API + watch/Pub/Sub);
 * forwarding is push-based (Cloudflare Email Routing -> email handler); future
 * Outlook (Microsoft Graph) and IMAP (QQ/163 app passwords) adapters plug in
 * here without changing the schema or client contract.
 */
export async function syncAccount(env: Env, account: AccountRow): Promise<number> {
  switch (account.provider) {
    case "google":
      return syncGoogleAccount(env, account);
    case "forwarding":
      // Push channel: nothing to pull.
      return 0;
    default:
      // outlook / imap adapters are reserved for a later milestone.
      return 0;
  }
}
