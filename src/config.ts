/**
 * Luna build configuration.
 *
 * Live mode talks to the Luna Cloudflare Worker at API_BASE_URL (Workers + D1
 * + Durable Objects). `host.params.demo = true` or a build without a
 * configured API URL runs the local demo mode used by tests and previews.
 */

/** Luna Cloudflare API origin. */
export const API_BASE_URL = "https://luna.mysonar.app";

/** True when a live API origin is configured. */
export const API_CONFIGURED = /^https:\/\/[a-z0-9.-]+$/i.test(API_BASE_URL);

/** Supabase project used for Authentication (Google OAuth login / registration). */
export const SUPABASE_URL = "https://ucczflzlfrmozqfgehej.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_7flNqKzYmJE5o9bDlLue1w_mVsnEeON";

/** Custom URL scheme declared in nsh.json, used for OAuth callbacks. */
export const LUNA_SCHEME = "luna";

/** App metadata shown on the settings page. */
export const APP_VERSION = "1.0.0";
export const APP_BUILD = 1;
