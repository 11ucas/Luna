import type { Env } from "./env";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

export function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  return {
    "Access-Control-Allow-Origin": origin ?? "*",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function respond(request: Request, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(request),
    },
  });
}

export function errorResponse(request: Request, status: number, message: string): Response {
  return respond(request, { error: message }, status);
}

export function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location } });
}

export async function readJson<T>(request: Request): Promise<T> {
  try {
    const data = await request.json();
    if (!data || typeof data !== "object") throw new Error("not an object");
    return data as T;
  } catch {
    throw new HttpError(400, "请求格式不正确");
  }
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("Authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function randomId(): string {
  return crypto.randomUUID();
}

export function validateRedirect(env: Env, value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new HttpError(400, "无效的回调地址");
  }
  if (parsed.protocol === "luna:") return value;
  if (parsed.protocol === "https:" || parsed.protocol === "http:") {
    const allowed = new Set<string>();
    try {
      allowed.add(new URL(env.API_ORIGIN).origin);
    } catch {
      // ignore malformed config; other origins still work below
    }
    for (const origin of (env.ALLOWED_WEB_ORIGINS ?? "").split(",")) {
      if (origin.trim()) allowed.add(origin.trim());
    }
    if (allowed.has(parsed.origin)) return value;
  }
  throw new HttpError(400, "不支持的回调地址");
}

export function safeRedirect(env: Env, value: string): string | null {
  try {
    return validateRedirect(env, value);
  } catch {
    return null;
  }
}
