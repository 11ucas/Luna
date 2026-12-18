export type MailProvider = "google" | "forwarding" | "outlook" | "imap";

export interface UserDto {
  id: string;
  name: string;
  login: string;
  email: string | null;
  avatarUrl: string | null;
}

export interface EmailAccountDto {
  id: string;
  provider: MailProvider;
  email: string;
  status: "active" | "error" | "paused";
  lastSyncedAt: number | null;
  connectedAt: number;
}

export interface VerificationItemDto {
  id: string;
  kind: "code" | "link";
  senderName: string;
  senderAddress: string;
  code: string | null;
  link: string | null;
  subject: string;
  snippet: string;
  channel: "email" | "sms";
  accountEmail: string | null;
  receivedAt: number;
  read: boolean;
}

export interface UserRow {
  id: string;
  email: string;
  name: string;
  login: string;
  avatar_url: string | null;
  created_at: number;
  google_sub?: string | null;
  supabase_user_id?: string | null;
}

export interface LoginOAuthStateRow {
  state: string;
  redirect_to: string;
  expires_at: number;
  created_at: number;
}

export interface AccountRow {
  id: string;
  user_id: string;
  provider: MailProvider;
  email: string;
  status: "active" | "error" | "paused";
  connected_at: number;
  last_synced_at: number | null;
  history_id: string | null;
  access_token_encrypted: string | null;
  access_token_iv: string | null;
  refresh_token_encrypted: string | null;
  refresh_token_iv: string | null;
  token_expires_at: number | null;
  push_expires_at: number | null;
}

export interface VerificationRow {
  id: string;
  user_id: string;
  account_id: string | null;
  message_id: string;
  kind: "code" | "link";
  sender_name: string;
  sender_address: string;
  code: string | null;
  link: string | null;
  subject: string;
  snippet: string;
  channel: "email" | "sms";
  account_email: string | null;
  received_at: number;
  read: number;
  created_at: number;
}

export interface OAuthStateRow {
  state: string;
  user_id: string;
  provider: string;
  redirect_to: string;
  expires_at: number;
  created_at: number;
}

export function serializeUser(row: UserRow): UserDto {
  return {
    id: row.id,
    name: row.name,
    login: row.login,
    email: row.email ?? null,
    avatarUrl: row.avatar_url ?? null,
  };
}

export function serializeAccount(row: AccountRow): EmailAccountDto {
  return {
    id: row.id,
    provider: row.provider,
    email: row.email,
    status: row.status,
    lastSyncedAt: row.last_synced_at ?? null,
    connectedAt: row.connected_at,
  };
}

export function serializeItem(row: VerificationRow): VerificationItemDto {
  return {
    id: row.id,
    kind: row.kind,
    senderName: row.sender_name,
    senderAddress: row.sender_address,
    code: row.code,
    link: row.link,
    subject: row.subject,
    snippet: row.snippet,
    channel: row.channel,
    accountEmail: row.account_email,
    receivedAt: row.received_at,
    read: row.read === 1 || (row.read as unknown) === true,
  };
}
