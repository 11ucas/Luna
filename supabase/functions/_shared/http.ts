import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2";

export function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

export function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { ...corsHeaders, Location: location } });
}

export function errorResponse(error: unknown): Response {
  const status = error instanceof Error && error.message.startsWith("Unauthorized") ? 401 : 400;
  const message = error instanceof Error ? error.message : "Request failed";
  return json({ error: message }, status);
}

export function adminClient(): SupabaseClient {
  return createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Verifies the Luna user's Supabase JWT and returns the GoTrue user. */
export async function requireUser(req: Request): Promise<User> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new Error("Unauthorized: missing bearer token");

  const client = createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new Error("Unauthorized: invalid session");
  return data.user;
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

export function withOptions(req: Request, handler: () => Promise<Response>): Promise<Response> {
  if (req.method === "OPTIONS") return Promise.resolve(new Response(null, { status: 204, headers: corsHeaders }));
  return handler().catch(errorResponse);
}
