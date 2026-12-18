/** The kind of verification an item carries. */
export type VerificationKind = "code" | "link";

/** Where the verification was delivered. */
export type VerificationChannel = "email" | "sms";

/** One verification code or verification link parsed from a message. */
export interface VerificationItem {
  id: string;
  kind: VerificationKind;
  /** Parsed sender display name, e.g. "GitHub". */
  senderName: string;
  /** The address the message came from, e.g. "noreply@github.com". */
  senderAddress: string;
  /** The one-time code, when `kind` is "code". */
  code: string | null;
  /** The verification link, when `kind` is "link". */
  link: string | null;
  /** Subject line of the message. */
  subject: string;
  /** Short preview of the message body. */
  snippet: string;
  channel: VerificationChannel;
  /** The bound mailbox that received it, when known. */
  accountEmail: string | null;
  /** When the message arrived, in epoch milliseconds. */
  receivedAt: number;
  /** Whether the user already copied or opened it. */
  read: boolean;
}

/** A mailbox bound to Luna. Phase one supports Google (Gmail). */
export interface EmailAccount {
  id: string;
  provider: "google";
  email: string;
  /** "active": syncing; "error": needs re-authorization; "paused": user paused it. */
  status: "active" | "error" | "paused";
  lastSyncedAt: number | null;
  connectedAt: number;
}

/** The signed-in Luna user (from GitHub OAuth). */
export interface User {
  id: string;
  /** Display name. */
  name: string;
  /** GitHub login handle. */
  login: string;
  email: string | null;
  avatarUrl: string | null;
}

/** A row of `verification_items` as Supabase returns it. */
export interface VerificationRow {
  id: string;
  kind: VerificationKind;
  sender_name: string;
  sender_address: string;
  code: string | null;
  link: string | null;
  subject: string;
  snippet: string;
  channel: VerificationChannel;
  account_email: string | null;
  received_at: string;
  read: boolean;
}

/** A row of `email_accounts` as Supabase returns it. */
export interface EmailAccountRow {
  id: string;
  provider: "google";
  email: string;
  status: "active" | "error" | "paused";
  last_synced_at: string | null;
  connected_at: string;
}
