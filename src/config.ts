/**
 * Luna build configuration.
 *
 * Out of the box Luna runs in **demo mode**: sign-in, Gmail binding, incoming
 * verification codes and the inbox are simulated locally so every screen and
 * notification can be tried without any backend.
 *
 * To go live, create a Supabase project, fill in the two values below and
 * deploy the SQL + Edge Functions in `supabase/` (see README.md).
 */

/** Your Supabase project URL, e.g. "https://abcdefgh.supabase.co". Empty = demo mode. */
export const SUPABASE_URL = "";

/** Your Supabase anon (publishable) key. */
export const SUPABASE_ANON_KEY = "";

/** Custom URL scheme declared in nsh.json, used for OAuth callbacks. */
export const LUNA_SCHEME = "luna";

/** True when a Supabase project is configured; otherwise the app runs in demo mode. */
export const SUPABASE_CONFIGURED = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 20;

/** App metadata shown on the settings page. */
export const APP_VERSION = "1.0.0";
export const APP_BUILD = 1;
