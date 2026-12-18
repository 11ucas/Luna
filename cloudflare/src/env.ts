export interface InboundEmailMessage {
  from: string;
  to: string;
  headers: Headers;
  raw: ReadableStream;
}

export interface Env {
  DB: D1Database;
  USER_HUB: DurableObjectNamespace;
  EMAIL?: SendEmail;

  API_ORIGIN: string;
  MAIL_DOMAIN: string;
  MAIL_FROM: string;
  ALLOWED_WEB_ORIGINS?: string;
  SESSION_TTL_DAYS?: string;
  ENVIRONMENT?: string;
  DEV_OTP_MODE?: string;

  TOKEN_ENCRYPTION_KEY: string;
  OTP_SECRET: string;

  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;

  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  GMAIL_PUBSUB_TOPIC?: string;
  GMAIL_PUBSUB_SECRET?: string;
}
