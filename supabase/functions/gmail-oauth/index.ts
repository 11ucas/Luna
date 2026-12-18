import { adminClient, json, readJson, redirect, requiredEnv, requireUser, withOptions } from "../_shared/http.ts";
import { encryptToken } from "../_shared/crypto.ts";
import { GMAIL_SCOPES, gmailApi, gmailRedirectUri, registerWatch } from "../_shared/gmail.ts";

function safeRedirect(value: string): string {
  const parsed = new URL(value);
  if (parsed.protocol === "luna:") return value;
  if (parsed.origin === new URL(requiredEnv("SUPABASE_URL")).origin) return value;
  throw new Error("Invalid redirect URL");
}

async function start(req: Request): Promise<Response> {
  const user = await requireUser(req);
  const body = await readJson<{ redirectTo?: string }>(req);
  const redirectTo = safeRedirect(body.redirectTo ?? "luna://email/callback");
  const state = crypto.randomUUID().replace(/-/g, "");
  const admin = adminClient();
  const { error } = await admin.from("oauth_states").insert({
    user_id: user.id,
    state,
    redirect_to: redirectTo,
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  });
  if (error) throw new Error(error.message);

  const params = new URLSearchParams({
    client_id: requiredEnv("GOOGLE_CLIENT_ID"),
    redirect_uri: gmailRedirectUri(),
    response_type: "code",
    scope: GMAIL_SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
}

async function callback(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const params = url.searchParams;
  const fail = (message: string) => {
    const state = params.get("state") ?? "";
    const admin = adminClient();
    void admin.from("oauth_states").delete().eq("state", state).then(() => undefined);
    // Without a stored state we cannot know where to send the user back.
    const fallback = new URL(requiredEnv("SUPABASE_URL"));
    fallback.searchParams.set("status", "error");
    fallback.searchParams.set("error", message);
    return redirect(fallback.toString());
  };

  const error = params.get("error");
  if (error) return fail(error);
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state) return fail("missing code or state");

  const admin = adminClient();
  const { data: saved, error: lookupError } = await admin
    .from("oauth_states")
    .select("user_id, redirect_to, expires_at")
    .eq("state", state)
    .maybeSingle();
  if (lookupError || !saved) return fail("invalid state");
  if (Date.parse(saved.expires_at) < Date.now()) {
    await admin.from("oauth_states").delete().eq("state", state);
    return fail("state expired");
  }
  await admin.from("oauth_states").delete().eq("state", state);

  let redirectTo = "luna://email/callback";
  try {
    redirectTo = safeRedirect(saved.redirect_to);
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: requiredEnv("GOOGLE_CLIENT_ID"),
        client_secret: requiredEnv("GOOGLE_CLIENT_SECRET"),
        code,
        grant_type: "authorization_code",
        redirect_uri: gmailRedirectUri(),
      }).toString(),
    });
    if (!tokenResponse.ok) throw new Error(`Google token exchange failed (${tokenResponse.status})`);
    const tokens = await tokenResponse.json() as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    };
    if (!tokens.refresh_token) throw new Error("Google did not return a refresh token");

    const profile = await gmailApi<{ emailAddress?: string; historyId?: string }>(
      "users/me/profile",
      tokens.access_token,
    );
    const email = profile.emailAddress;
    if (!email) throw new Error("Could not read the Gmail address");

    const access = await encryptToken(tokens.access_token);
    const refresh = await encryptToken(tokens.refresh_token);
    const { error: upsertError } = await admin.from("email_accounts").upsert({
      user_id: saved.user_id,
      provider: "google",
      email,
      status: "active",
      history_id: profile.historyId ?? null,
      access_token_encrypted: access.ciphertext,
      refresh_token_encrypted: refresh.ciphertext,
      token_iv: access.iv,
      token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      last_synced_at: new Date().toISOString(),
    }, { onConflict: "user_id,email" });
    if (upsertError) throw new Error(upsertError.message);

    // Best effort: push notifications need a configured Pub/Sub topic.
    try {
      await registerWatch(admin, saved.user_id, tokens.access_token);
    } catch (watchError) {
      console.warn("Gmail watch registration skipped", watchError);
    }
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "binding failed";
    const back = new URL(redirectTo);
    back.searchParams.set("status", "error");
    back.searchParams.set("error", message);
    return redirect(back.toString());
  }

  const back = new URL(redirectTo);
  back.searchParams.set("status", "ok");
  return redirect(back.toString());
}

Deno.serve((req) => withOptions(req, () => {
  const path = new URL(req.url).pathname;
  if (path.endsWith("/callback") || new URL(req.url).searchParams.get("action") === "callback") {
    return callback(req);
  }
  return start(req);
}));
