import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";
import type { VerificationItemDto } from "./types";

/** One Durable Object per user; fans new verification items out to every connected device. */
export class UserHub extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/push") {
      const payload = await request.text();
      for (const socket of this.ctx.getWebSockets()) {
        try {
          socket.send(payload);
        } catch {
          // A dead socket is cleaned up by the runtime.
        }
      }
      return new Response("ok");
    }

    if ((request.headers.get("Upgrade") ?? "").toLowerCase() !== "websocket") {
      return new Response("upgrade required", { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ type: "ready" }));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message === "string" && message.includes("ping")) {
      try {
        ws.send(JSON.stringify({ type: "pong" }));
      } catch {
        // ignore
      }
    }
  }

  webSocketClose(ws: WebSocket, code: number, reason: string, _wasClean: boolean): void {
    try {
      ws.close(code, reason);
    } catch {
      // ignore
    }
  }

  webSocketError(ws: WebSocket, _error: unknown): void {
    try {
      ws.close(1011, "error");
    } catch {
      // ignore
    }
  }
}

export async function notifyUser(env: Env, userId: string, item: VerificationItemDto): Promise<void> {
  try {
    const stub = env.USER_HUB.get(env.USER_HUB.idFromName(userId));
    await stub.fetch("https://luna-hub/push", {
      method: "POST",
      body: JSON.stringify({ type: "item", item }),
    });
  } catch (error) {
    console.warn("notify user failed", error);
  }
}
