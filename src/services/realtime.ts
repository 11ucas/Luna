import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../config";
import type { VerificationRow } from "../types";

export type RealtimeStatus = "connecting" | "connected" | "disconnected";

export interface RealtimeOptions {
  /** The signed-in user's access token (RLS authorizes the changes it receives). */
  token: string;
  /** The signed-in user's id; changes are filtered to this user's rows. */
  userId: string;
  /** A new `verification_items` row was inserted. */
  onInsert: (row: VerificationRow) => void;
  /** Connection state changes, for a subtle sync indicator. */
  onStatus?: (status: RealtimeStatus) => void;
}

const HEARTBEAT_MS = 25_000;

/**
 * Subscribes to Supabase Realtime `postgres_changes` (INSERT on
 * `verification_items`, filtered to the user) over the Phoenix WebSocket
 * protocol. Reconnects with backoff; returns a function that stops it.
 */
export function subscribeToVerificationInserts(options: RealtimeOptions): () => void {
  let stopped = false;
  let socket: WebSocket | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;
  let ref = 0;

  const wsBase = SUPABASE_URL.replace(/^http/i, "ws");
  const url = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(SUPABASE_ANON_KEY)}&v=1.0.0`;
  const topic = `realtime:luna:${options.userId}`;

  const send = (message: Record<string, unknown>) => {
    try {
      socket?.send(JSON.stringify(message));
    } catch {
      // The socket is closing; onclose schedules a reconnect.
    }
  };

  const stopHeartbeat = () => {
    if (heartbeat !== null) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
  };

  const scheduleReconnect = () => {
    if (stopped) return;
    stopHeartbeat();
    const delay = Math.min(30_000, 1_500 * Math.pow(1.7, attempt));
    attempt += 1;
    reconnectTimer = setTimeout(connect, delay);
  };

  const connect = () => {
    if (stopped) return;
    options.onStatus?.("connecting");
    try {
      socket = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    socket.onopen = () => {
      if (stopped) return;
      ref += 1;
      send({
        topic,
        event: "phx_join",
        payload: {
          config: {
            broadcast: { self: false },
            presence: { key: "" },
            postgres_changes: [
              {
                event: "INSERT",
                schema: "public",
                table: "verification_items",
                filter: `user_id=eq.${options.userId}`,
              },
            ],
          },
          access_token: options.token,
        },
        ref: String(ref),
        join_ref: String(ref),
      });
    };

    socket.onmessage = (event) => {
      if (stopped) return;
      let message: Record<string, unknown>;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const kind = message.event;
      if (kind === "phx_reply") {
        const payload = (message.payload ?? {}) as Record<string, unknown>;
        if (payload.status === "ok") {
          attempt = 0;
          options.onStatus?.("connected");
          stopHeartbeat();
          heartbeat = setInterval(() => {
            send({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(++ref) });
          }, HEARTBEAT_MS);
        } else if (payload.status === "error") {
          // e.g. the token expired: reconnect with a fresh join.
          socket?.close();
        }
        return;
      }
      if (kind === "postgres_changes") {
        const payload = (message.payload ?? {}) as Record<string, unknown>;
        const data = (payload.data ?? payload) as Record<string, unknown>;
        if (data.type === "INSERT" && data.record) {
          options.onInsert(data.record as VerificationRow);
        }
      }
    };

    socket.onerror = () => {
      // onclose follows and schedules the reconnect.
    };

    socket.onclose = () => {
      stopHeartbeat();
      options.onStatus?.("disconnected");
      socket = null;
      scheduleReconnect();
    };
  };

  connect();

  return () => {
    stopped = true;
    stopHeartbeat();
    if (reconnectTimer !== null) clearTimeout(reconnectTimer);
    try {
      socket?.close();
    } catch {
      // already closed
    }
    socket = null;
  };
}
