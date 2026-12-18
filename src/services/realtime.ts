import { API_BASE_URL } from "../config";
import type { VerificationItem } from "../types";

export type RealtimeStatus = "connecting" | "connected" | "disconnected";

export interface RealtimeOptions {
  /** Resolves a fresh Supabase access token (refreshing it when expired). */
  getToken: () => Promise<string | null>;
  /** A new verification item was pushed from the user's Durable Object. */
  onItem: (item: VerificationItem) => void;
  /** Connection state changes, for a subtle sync indicator. */
  onStatus?: (status: RealtimeStatus) => void;
  /** Called periodically while the socket is down, as a polling fallback. */
  onPoll?: () => void;
}

const HEARTBEAT_MS = 25_000;
const POLL_MS = 30_000;

/**
 * Connects to the per-user Cloudflare Durable Object over WebSocket. Reconnects
 * with backoff and falls back to 30-second polling while disconnected.
 */
export function subscribeToVerificationItems(options: RealtimeOptions): () => void {
  let stopped = false;
  let socket: WebSocket | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;

  const wsBase = API_BASE_URL.replace(/^http/i, "ws");

  const stopHeartbeat = () => {
    if (heartbeat !== null) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
  };

  const stopPolling = () => {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const startPolling = () => {
    if (pollTimer !== null || stopped || !options.onPoll) return;
    pollTimer = setInterval(() => {
      if (!stopped) options.onPoll?.();
    }, POLL_MS);
  };

  const scheduleReconnect = () => {
    if (stopped) return;
    stopHeartbeat();
    startPolling();
    const delay = Math.min(30_000, 1_500 * Math.pow(1.7, attempt));
    attempt += 1;
    reconnectTimer = setTimeout(connect, delay);
  };

  const connect = async () => {
    if (stopped) return;
    options.onStatus?.("connecting");
    let token: string | null = null;
    try {
      token = await options.getToken();
    } catch {
      token = null;
    }
    if (stopped) return;
    if (!token) {
      scheduleReconnect();
      return;
    }
    const url = `${wsBase}/api/realtime?token=${encodeURIComponent(token)}`;
    try {
      socket = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    socket.onopen = () => {
      if (stopped) return;
      attempt = 0;
      stopPolling();
      options.onStatus?.("connected");
      stopHeartbeat();
      heartbeat = setInterval(() => {
        try {
          socket?.send(JSON.stringify({ type: "ping" }));
        } catch {
          // onclose handles reconnecting.
        }
      }, HEARTBEAT_MS);
    };

    socket.onmessage = (event) => {
      if (stopped) return;
      let message: { type?: string; item?: VerificationItem };
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (message.type === "item" && message.item) {
        options.onItem(message.item);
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
    stopPolling();
    if (reconnectTimer !== null) clearTimeout(reconnectTimer);
    try {
      socket?.close();
    } catch {
      // already closed
    }
    socket = null;
  };
}