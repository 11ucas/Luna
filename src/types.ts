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

/** Mailbox channels Luna can bind. Outlook and IMAP are reserved adapters. */
export type MailProvider = "google" | "forwarding" | "outlook" | "imap";

/** A mailbox bound to Luna. */
export interface EmailAccount {
  id: string;
  provider: MailProvider;
  email: string;
  /** "active": syncing; "error": needs re-authorization; "paused": user paused it. */
  status: "active" | "error" | "paused";
  lastSyncedAt: number | null;
  connectedAt: number;
}

/** The signed-in Luna user (email verification-code account). */
export interface User {
  id: string;
  /** Display name. */
  name: string;
  /** Login handle (email local part). */
  login: string;
  email: string | null;
  avatarUrl: string | null;
}
