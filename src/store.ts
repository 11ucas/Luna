import { batch, computed, host, signal } from "nsh";
import { Clipboard, Notifications, openUrl, platform, Storage, UrlScheme } from "nsh";
import { API_BASE_URL, API_CONFIGURED, LUNA_SCHEME } from "./config";
import type { EmailAccount, User, VerificationItem } from "./types";
import { demoAccount, demoForwardingAccount, demoSeedMessages, demoTestItem, DEMO_USER, nextDemoItem } from "./services/demo";
import {
  ApiError,
  createForwardingAccount,
  deleteEmailAccount,
  fetchEmailAccounts,
  fetchVerificationItems,
  googleOAuthStart,
  markItemRead,
  pollSupabaseLogin,
  startSupabaseLogin,
  syncAccountsNow,
} from "./services/api";
import {
  authorizeUrl,
  createCodeChallenge,
  createCodeVerifier,
  createState,
  refreshSession,
  signOutRemote,
  toLiveSession,
  type LiveSession,
} from "./services/supabase-auth";
import { subscribeToVerificationItems, type RealtimeStatus } from "./services/realtime";

export type NavKey = "inbox" | "accounts" | "settings";
export type FilterKey = "all" | "code" | "link";
export type SessionStatus = "restoring" | "signedOut" | "signingIn" | "signedIn";
export type ToastVariant = "default" | "success" | "error";

export interface Settings {
  /** Desktop: show the capsule at the top of the screen for new codes. */
  desktopCapsule: boolean;
  /** Mobile: show a system notification for new codes. */
  mobileNotifications: boolean;
}

export interface SessionState {
  status: SessionStatus;
  user: User | null;
  error: string | null;
}

export interface ToastState {
  id: number;
  message: string;
  variant: ToastVariant;
}

export interface CapsuleState {
  current: VerificationItem | null;
  queue: VerificationItem[];
}

const SETTINGS_KEY = "luna.settings.v1";
const DEMO_KEY = "luna.demo.v1";
const SESSION_KEY = "luna.session.v3";

/** How long a capsule stays on screen before dismissing itself. */
export const CAPSULE_DURATION_MS = 8_000;
/** How long the row / capsule keeps its "已复制" feedback. */
const COPIED_DURATION_MS = 1_600;
/** How long a row stays highlighted after its notification was pressed. */
const HIGHLIGHT_DURATION_MS = 4_500;

/** Demo mode runs when no API origin is configured or the host asks for it. */
export const isDemo = !API_CONFIGURED || host.params["demo"] === true || host.params["demo"] === "1";
/** True on macOS, Windows, Linux and desktop web: the capsule is used there. */
export const isDesktop = platform.desktop;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const sessionSig = signal<SessionState>({ status: "restoring", user: null, error: null });
const forwardingBusySig = signal(false);
const itemsSig = signal<VerificationItem[]>([]);
const accountsSig = signal<EmailAccount[]>([]);
const inboxSig = signal<{ loading: boolean; error: string | null }>({ loading: false, error: null });
const navSig = signal<NavKey>("inbox");
const filterSig = signal<FilterKey>("all");
const nowSig = signal<number>(Date.now());
const settingsSig = signal<Settings>({ desktopCapsule: true, mobileNotifications: true });
const capsuleSig = signal<CapsuleState>({ current: null, queue: [] });
const toastSig = signal<ToastState | null>(null);
const copiedSig = signal<{ id: string; field: "code" | "link" } | null>(null);
const highlightSig = signal<string | null>(null);
const bindingSig = signal<{ status: "idle" | "pending"; error: string | null }>({ status: "idle", error: null });
const consentSig = signal<{ open: boolean; account: string }>({ open: false, account: "" });
const confirmUnbindSig = signal<EmailAccount | null>(null);
const notifPermissionSig = signal<string>("default");
const realtimeSig = signal<RealtimeStatus>("disconnected");
const refreshingSig = signal(false);

// Internal (non-reactive) bookkeeping.
let bootstrapped = false;
let capsuleTimer: ReturnType<typeof setTimeout> | null = null;
let capsuleActionTimer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let copiedTimer: ReturnType<typeof setTimeout> | null = null;
let highlightTimer: ReturnType<typeof setTimeout> | null = null;
let bindTimer: ReturnType<typeof setTimeout> | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let signInPollTimer: ReturnType<typeof setTimeout> | null = null;
let bindPollTimer: ReturnType<typeof setTimeout> | null = null;
let signInAttempt = 0;
let bindAttempt = 0;
let clockTimer: ReturnType<typeof setInterval> | null = null;
let stopRealtime: (() => void) | null = null;
let toastSeq = 0;
let currentSession: LiveSession | null = null;

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

export const session = () => sessionSig();
export const currentUser = () => sessionSig().user;
export const forwardingBusy = () => forwardingBusySig();
export const allItems = () => itemsSig();
export const linkedAccounts = () => accountsSig();
export const inboxLoading = () => inboxSig().loading || sessionSig().status === "restoring";
export const inboxError = () => inboxSig().error;
export const activeNav = () => navSig();
export const activeFilter = () => filterSig();
export const now = () => nowSig();
export const settings = () => settingsSig();
export const capsule = () => capsuleSig();
export const toast = () => toastSig();
export const copied = () => copiedSig();
export const highlightedId = () => highlightSig();
export const binding = () => bindingSig();
export const demoConsent = () => consentSig();
export const unbindTarget = () => confirmUnbindSig();
export const notificationPermission = () => notifPermissionSig();
export const realtimeStatus = () => realtimeSig();
export const isRefreshing = () => refreshingSig();

/** Inbox items after the active filter, newest first. */
export const filteredItems = computed<VerificationItem[]>(() => {
  const filter = filterSig();
  const list = itemsSig();
  if (filter === "all") return list;
  return list.filter((item) => item.kind === filter);
});

/** Number of unread items across the whole inbox. */
export const unreadCount = computed<number>(() => itemsSig().filter((item) => !item.read).length);

/** Counts per filter, for the tab labels. */
export const itemCounts = computed<{ all: number; code: number; link: number }>(() => {
  const list = itemsSig();
  let code = 0;
  let link = 0;
  for (const item of list) {
    if (item.kind === "code") code += 1;
    else link += 1;
  }
  return { all: list.length, code, link };
});

// ---------------------------------------------------------------------------
// Persistence helpers
// ---------------------------------------------------------------------------

async function persistSettings() {
  try {
    await Storage.setItem(SETTINGS_KEY, JSON.stringify(settingsSig()));
  } catch {
    // Storage is best-effort; the setting still applies for this run.
  }
}

function persistDemo() {
  if (!isDemo) return;
  const payload = {
    user: sessionSig().user,
    accounts: accountsSig(),
    items: itemsSig(),
  };
  Storage.setItem(DEMO_KEY, JSON.stringify(payload)).catch(() => {});
}

async function persistSession(next: LiveSession | null) {
  currentSession = next;
  try {
    if (next) await Storage.setItem(SESSION_KEY, JSON.stringify(next));
    else await Storage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Feedback helpers
// ---------------------------------------------------------------------------

export function showToast(message: string, variant: ToastVariant = "default") {
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastSeq += 1;
  toastSig.set({ id: toastSeq, message, variant });
  toastTimer = setTimeout(() => {
    toastSig.set(null);
    toastTimer = null;
  }, 2_200);
}

export function dismissToast() {
  if (toastTimer !== null) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  toastSig.set(null);
}

function setCopied(id: string, field: "code" | "link") {
  if (copiedTimer !== null) clearTimeout(copiedTimer);
  copiedSig.set({ id, field });
  copiedTimer = setTimeout(() => {
    copiedSig.set(null);
    copiedTimer = null;
  }, COPIED_DURATION_MS);
}

export function setNav(key: NavKey) {
  navSig.set(key);
}

export function setFilter(key: FilterKey) {
  filterSig.set(key);
}

// ---------------------------------------------------------------------------
// Inbox items
// ---------------------------------------------------------------------------

function markRead(id: string) {
  const existing = itemsSig().find((item) => item.id === id);
  if (!existing || existing.read) return;
  itemsSig.set(itemsSig().map((item) => (item.id === id ? { ...item, read: true } : item)));
  persistDemo();
  if (!isDemo && currentSession) {
    ensureFreshSession()
      .then((session) => markItemRead(session.accessToken, id))
      .catch(() => {});
  }
}

async function copyText(text: string, item: VerificationItem, field: "code" | "link") {
  try {
    await Clipboard.writeText(text);
  } catch {
    // The copy still gets feedback; some platforms do not confirm writes.
  }
  setCopied(item.id, field);
  markRead(item.id);
  showToast(field === "code" ? `已复制验证码 ${text}` : "已复制验证链接", "success");
}

export function copyCode(item: VerificationItem) {
  if (!item.code) return;
  return copyText(item.code, item, "code");
}

export function copyLink(item: VerificationItem) {
  if (!item.link) return;
  return copyText(item.link, item, "link");
}

export async function openVerificationLink(item: VerificationItem) {
  if (!item.link) return;
  markRead(item.id);
  try {
    await openUrl(item.link);
  } catch {
    showToast("无法打开这个链接", "error");
  }
}

/** Adds a new item to the inbox and announces it (capsule or notification). */
export function ingestItem(item: VerificationItem, announce: boolean) {
  if (itemsSig().some((existing) => existing.id === item.id)) return;
  itemsSig.set([item, ...itemsSig()].sort((a, b) => b.receivedAt - a.receivedAt));
  if (accountsSig().length > 0) {
    accountsSig.set(accountsSig().map((acc) => ({ ...acc, lastSyncedAt: Date.now() })));
  }
  persistDemo();
  if (announce) announceItem(item);
}

function announceItem(item: VerificationItem) {
  if (isDesktop) {
    if (settingsSig().desktopCapsule) enqueueCapsule(item);
  } else if (settingsSig().mobileNotifications) {
    pushSystemNotification(item);
  }
}

// ---------------------------------------------------------------------------
// Desktop capsule
// ---------------------------------------------------------------------------

function enqueueCapsule(item: VerificationItem) {
  const state = capsuleSig();
  if (!state.current) {
    capsuleSig.set({ current: item, queue: state.queue });
    startCapsuleTimer();
  } else {
    capsuleSig.set({ current: state.current, queue: [...state.queue, item] });
  }
}

function startCapsuleTimer() {
  if (capsuleTimer !== null) clearTimeout(capsuleTimer);
  capsuleTimer = setTimeout(() => {
    capsuleTimer = null;
    dismissCapsule();
  }, CAPSULE_DURATION_MS);
}

/** Closes the capsule on screen; the next queued item (if any) takes its place. */
export function dismissCapsule() {
  if (capsuleTimer !== null) {
    clearTimeout(capsuleTimer);
    capsuleTimer = null;
  }
  if (capsuleActionTimer !== null) {
    clearTimeout(capsuleActionTimer);
    capsuleActionTimer = null;
  }
  const state = capsuleSig();
  if (!state.current) return;
  if (state.queue.length > 0) {
    capsuleSig.set({ current: state.queue[0], queue: state.queue.slice(1) });
    startCapsuleTimer();
  } else {
    capsuleSig.set({ current: null, queue: [] });
  }
}

/** Copies the capsule's code (or link) and closes it after a beat of feedback. */
export async function capsuleCopy() {
  const item = capsuleSig().current;
  if (!item) return;
  const value = item.kind === "code" ? item.code : item.link;
  if (!value) return;
  try {
    await Clipboard.writeText(value);
  } catch {
    // feedback below still runs
  }
  setCopied(item.id, item.kind === "code" ? "code" : "link");
  markRead(item.id);
  showToast(item.kind === "code" ? `已复制验证码 ${value}` : "已复制验证链接", "success");
  if (capsuleActionTimer !== null) clearTimeout(capsuleActionTimer);
  capsuleActionTimer = setTimeout(() => {
    capsuleActionTimer = null;
    dismissCapsule();
  }, 550);
}

/** Opens the capsule's verification link and closes it. */
export async function capsuleOpenLink() {
  const item = capsuleSig().current;
  if (!item || !item.link) return;
  markRead(item.id);
  dismissCapsule();
  try {
    await openUrl(item.link);
  } catch {
    showToast("无法打开这个链接", "error");
  }
}

/** Shows a capsule that is not stored in the inbox (settings "发送测试提醒"). */
export function sendTestAlert() {
  const item = demoTestItem(Date.now());
  if (isDesktop) {
    if (!settingsSig().desktopCapsule) {
      showToast("请先开启桌面胶囊提醒", "default");
      return;
    }
    enqueueCapsule(item);
  } else {
    if (!settingsSig().mobileNotifications) {
      showToast("请先开启系统通知", "default");
      return;
    }
    pushSystemNotification(item);
  }
}

// ---------------------------------------------------------------------------
// Mobile (and fallback) system notifications
// ---------------------------------------------------------------------------

async function refreshNotificationPermission() {
  try {
    const permission = await Notifications.permission();
    notifPermissionSig.set(permission);
    return permission;
  } catch {
    notifPermissionSig.set("unavailable");
    return "unavailable" as const;
  }
}

async function ensureNotificationPermission(): Promise<boolean> {
  try {
    let permission = await Notifications.permission();
    if (permission === "default") permission = await Notifications.requestPermission();
    notifPermissionSig.set(permission);
    return permission === "granted";
  } catch {
    notifPermissionSig.set("unavailable");
    return false;
  }
}

async function pushSystemNotification(item: VerificationItem) {
  const allowed = await ensureNotificationPermission();
  if (!allowed) return;
  const isCode = item.kind === "code" && item.code !== null;
  const title = isCode ? `${item.senderName} 验证码 ${item.code}` : `${item.senderName} · 验证链接`;
  const body = isCode ? item.subject : item.subject || item.link || "点击查看并复制验证链接";
  try {
    await Notifications.show({ id: `luna:${item.id}`, title, body });
  } catch {
    // Notifications unavailable on this host (e.g. unbundled dev host): ignore.
  }
}

function onNotificationPress(press: { id: string }) {
  if (!press.id.startsWith("luna:")) return;
  focusItem(press.id.slice("luna:".length));
}

/** Brings the user to the inbox and highlights one item (after a notification press). */
export function focusItem(id: string) {
  batch(() => {
    navSig.set("inbox");
    filterSig.set("all");
    highlightSig.set(id);
  });
  if (highlightTimer !== null) clearTimeout(highlightTimer);
  highlightTimer = setTimeout(() => {
    highlightSig.set(null);
    highlightTimer = null;
  }, HIGHLIGHT_DURATION_MS);
  markRead(id);
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  settingsSig.set({ ...settingsSig(), [key]: value });
  persistSettings();
  if (key === "mobileNotifications" && value && !isDesktop) {
    ensureNotificationPermission();
  }
}

export async function requestNotificationPermission() {
  const permission = await ensureNotificationPermission();
  if (permission) showToast("通知权限已开启", "success");
  else showToast("未获得通知权限，请在系统设置中开启", "error");
}

// ---------------------------------------------------------------------------
// Inbox sync / refresh
// ---------------------------------------------------------------------------

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "出了点问题，请稍后再试";
}

/** Reloads accounts and items from the backend (or refreshes demo timestamps). */
export async function refreshInbox(options: { silent?: boolean } = {}) {
  if (refreshingSig()) return;
  refreshingSig.set(true);
  if (!options.silent) inboxSig.set({ loading: true, error: null });
  try {
    if (isDemo) {
      await delay(420);
      const stamp = Date.now();
      accountsSig.set(accountsSig().map((acc) => ({ ...acc, lastSyncedAt: stamp })));
      persistDemo();
      if (!options.silent) showToast("已是最新", "default");
    } else if (currentSession) {
      const session = await ensureFreshSession();
      const token = session.accessToken;
      if (!options.silent) {
        try {
          await syncAccountsNow(token);
        } catch {
          // The item list below still loads; manual sync errors are non-fatal.
        }
      }
      const [accounts, items] = await Promise.all([
        fetchEmailAccounts(token),
        fetchVerificationItems(token),
      ]);
      batch(() => {
        accountsSig.set(accounts);
        itemsSig.set(items);
      });
      if (!options.silent) showToast("已是最新", "default");
    }
    inboxSig.set({ loading: false, error: null });
  } catch (error) {
    inboxSig.set({ loading: false, error: errorMessage(error) });
    if (!options.silent) showToast(errorMessage(error), "error");
  } finally {
    refreshingSig.set(false);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Demo simulation
// ---------------------------------------------------------------------------

/** Demo mode: pretend a new verification email just arrived. */
export function simulateIncoming() {
  if (!isDemo) return;
  const stamp = Date.now();
  nowSig.set(stamp);
  const item = nextDemoItem(stamp);
  ingestItem(item, true);
}

// ---------------------------------------------------------------------------
// Auth: sign in / out
// ---------------------------------------------------------------------------

function emailRedirectUrl(): string {
  // The Gmail OAuth callback is handled by the Worker, which shows a success
  // page; the app polls /api/accounts while binding is pending.
  return `${API_BASE_URL}/api/oauth/google/callback`;
}

function stopSignInPolling() {
  if (signInPollTimer !== null) {
    clearTimeout(signInPollTimer);
    signInPollTimer = null;
  }
  signInAttempt += 1;
}

/** Starts Supabase Google OAuth login / registration (or simulates it in demo mode). */
export async function startGoogleSignIn() {
  if (sessionSig().status === "signingIn" || sessionSig().status === "signedIn") return;
  stopSignInPolling();
  sessionSig.set({ status: "signingIn", user: null, error: null });

  if (isDemo) {
    await delay(900);
    if (sessionSig().status !== "signingIn") return;
    finishDemoSignIn();
    return;
  }
  const attempt = signInAttempt;
  try {
    const verifier = createCodeVerifier();
    const challenge = await createCodeChallenge(verifier);
    const handle = createState();
    await startSupabaseLogin(handle, verifier);
    const redirectTo = `${API_BASE_URL}/api/auth/supabase/callback?h=${encodeURIComponent(handle)}`;
    const url = authorizeUrl({ provider: "google", redirectTo, codeChallenge: challenge, state: handle });
    const { opened } = await openUrl(url);
    if (!opened) {
      sessionSig.set({ status: "signedOut", user: null, error: "无法打开浏览器，请检查系统默认浏览器设置" });
      return;
    }
    pollSignIn(handle, attempt, Date.now());
  } catch (error) {
    sessionSig.set({ status: "signedOut", user: null, error: errorMessage(error) });
  }
}

function pollSignIn(handle: string, attempt: number, startedAt: number) {
  if (attempt !== signInAttempt || sessionSig().status !== "signingIn") return;
  signInPollTimer = setTimeout(async () => {
    signInPollTimer = null;
    if (attempt !== signInAttempt || sessionSig().status !== "signingIn") return;
    if (Date.now() - startedAt > 10 * 60_000) {
      sessionSig.set({ status: "signedOut", user: null, error: "登录已超时，请重试" });
      return;
    }
    try {
      const result = await pollSupabaseLogin(handle);
      if (attempt !== signInAttempt || sessionSig().status !== "signingIn") return;
      if (result.status === "ready") {
        const session = toLiveSession(result.session);
        await persistSession(session);
        await completeSignIn(session);
        return;
      }
      if (result.status === "error") {
        sessionSig.set({ status: "signedOut", user: null, error: `登录未完成：${result.error}` });
        return;
      }
    } catch {
      // Network hiccup while polling: keep trying until the timeout.
    }
    pollSignIn(handle, attempt, startedAt);
  }, 1000);
}

/** Cancels a sign-in that is waiting for the browser. */
export function cancelSignIn() {
  if (sessionSig().status !== "signingIn") return;
  stopSignInPolling();
  sessionSig.set({ status: "signedOut", user: null, error: null });
}

function finishDemoSignIn() {
  batch(() => {
    sessionSig.set({ status: "signedIn", user: DEMO_USER, error: null });
    navSig.set("inbox");
    inboxSig.set({ loading: false, error: null });
  });
  persistDemo();
  showToast("已登录，欢迎回来", "success");
}

async function completeSignIn(session: LiveSession) {
  await persistSession(session);
  batch(() => {
    sessionSig.set({ status: "signedIn", user: session.user, error: null });
    navSig.set("inbox");
    inboxSig.set({ loading: true, error: null });
  });
  startRealtime();
  await refreshInbox({ silent: true });
  syncAccountsNow(session.accessToken)
    .then((result) => {
      if (result.synced > 0) refreshInbox({ silent: true });
    })
    .catch(() => {});
  showToast("已登录，欢迎回来", "success");
}

function startRealtime() {
  stopRealtime?.();
  stopRealtime = subscribeToVerificationItems({
    getToken: async () => {
      try {
        return (await ensureFreshSession()).accessToken;
      } catch {
        return null;
      }
    },
    onStatus: (status) => realtimeSig.set(status),
    onItem: (item) => ingestItem(item, true),
    onPoll: () => {
      if (sessionSig().status === "signedIn") refreshInbox({ silent: true });
    },
  });
}

/** Returns a session with a non-expired Supabase access token, refreshing it when needed. */
async function ensureFreshSession(): Promise<LiveSession> {
  if (!currentSession) throw new Error("尚未登录");
  if (currentSession.expiresAt * 1000 > Date.now() + 30_000) return currentSession;
  try {
    const response = await refreshSession(currentSession.refreshToken);
    const next = toLiveSession(response);
    await persistSession(next);
    if (sessionSig().status === "signedIn" && sessionSig().user) {
      sessionSig.set({ ...sessionSig(), user: next.user });
    }
    return next;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 0) {
      await persistSession(null);
      stopRealtimeConnection();
      sessionSig.set({ status: "signedOut", user: null, error: "登录已过期，请重新登录" });
    }
    throw error;
  }
}

function stopRealtimeConnection() {
  stopRealtime?.();
  stopRealtime = null;
  realtimeSig.set("disconnected");
}

/** Signs out on this device: clears the session, inbox, capsule and notifications. */
export async function signOut() {
  if (bindTimer !== null) {
    clearTimeout(bindTimer);
    bindTimer = null;
  }
  stopSignInPolling();
  stopBindPolling();
  stopRealtimeConnection();
  dismissCapsule();
  const token = currentSession?.accessToken ?? null;
  await persistSession(null);
  batch(() => {
    sessionSig.set({ status: "signedOut", user: null, error: null });
    itemsSig.set([]);
    accountsSig.set([]);
    navSig.set("inbox");
    filterSig.set("all");
    bindingSig.set({ status: "idle", error: null });
    forwardingBusySig.set(false);
    consentSig.set({ open: false, account: "" });
    confirmUnbindSig.set(null);
  });
  if (isDemo) {
    Storage.removeItem(DEMO_KEY).catch(() => {});
  } else if (token) {
    signOutRemote(token, "local").catch(() => {});
  }
  try {
    await Notifications.closeAll();
  } catch {
    // notifications may be unavailable
  }
}

/** Signs out this and every other device sharing the account. */
export async function signOutEverywhere() {
  const token = currentSession?.accessToken ?? null;
  if (!isDemo && token) {
    try {
      await signOutRemote(token, "global");
    } catch (error) {
      showToast(errorMessage(error), "error");
      return;
    }
  }
  await signOut();
  showToast("已退出所有设备", "default");
}

// ---------------------------------------------------------------------------
// Gmail binding
// ---------------------------------------------------------------------------

function stopBindPolling() {
  if (bindPollTimer !== null) {
    clearTimeout(bindPollTimer);
    bindPollTimer = null;
  }
  bindAttempt += 1;
}

/** Starts binding a Google mailbox: a consent dialog in demo mode, Google OAuth in live mode. */
export async function startBindGoogle() {
  if (bindingSig().status === "pending") return;
  if (isDemo) {
    bindingSig.set({ status: "idle", error: null });
    consentSig.set({ open: true, account: "alex.chen@gmail.com" });
    return;
  }

  stopBindPolling();
  bindingSig.set({ status: "pending", error: null });
  const attempt = bindAttempt;
  const before = new Map(accountsSig().map((account) => [account.id, account.status]));
  if (!currentSession) {
    bindingSig.set({ status: "idle", error: "请先登录" });
    return;
  }
  try {
    const session = await ensureFreshSession();
    const { url } = await googleOAuthStart(session.accessToken, emailRedirectUrl());
    const { opened } = await openUrl(url);
    if (!opened) {
      bindingSig.set({ status: "idle", error: "无法打开浏览器，请检查系统默认浏览器设置" });
      return;
    }
    pollGoogleBinding(attempt, before, Date.now());
  } catch (error) {
    bindingSig.set({ status: "idle", error: errorMessage(error) });
  }
}

function pollGoogleBinding(attempt: number, before: Map<string, string>, startedAt: number) {
  if (attempt !== bindAttempt || bindingSig().status !== "pending") return;
  bindPollTimer = setTimeout(async () => {
    bindPollTimer = null;
    if (attempt !== bindAttempt || bindingSig().status !== "pending") return;
    if (Date.now() - startedAt > 5 * 60_000) {
      bindingSig.set({ status: "idle", error: "绑定超时，请重试" });
      return;
    }
    try {
      const session = await ensureFreshSession();
      const accounts = await fetchEmailAccounts(session.accessToken);
      if (attempt !== bindAttempt || bindingSig().status !== "pending") return;
      const changed = accounts.some((account) => {
        const previous = before.get(account.id);
        return previous === undefined || (previous !== "active" && account.status === "active");
      });
      if (changed) {
        batch(() => {
          accountsSig.set(accounts);
          bindingSig.set({ status: "idle", error: null });
          inboxSig.set({ loading: false, error: null });
        });
        await refreshInbox({ silent: true });
        showToast("Google 邮箱已绑定", "success");
        return;
      }
    } catch {
      // Keep polling; transient network errors are retried until timeout.
    }
    pollGoogleBinding(attempt, before, startedAt);
  }, 1500);
}

/** Creates a Cloudflare forwarding address for QQ / 163 / Outlook and other mailboxes. */
export async function startBindForwarding() {
  if (forwardingBusySig()) return;
  forwardingBusySig.set(true);
  try {
    if (isDemo) {
      await delay(380);
      const account = demoForwardingAccount(Date.now());
      accountsSig.set([...accountsSig().filter((acc) => acc.id !== account.id), account]);
      persistDemo();
    } else {
      const session = await ensureFreshSession();
      const account = await createForwardingAccount(session.accessToken);
      accountsSig.set([...accountsSig(), account]);
    }
    showToast("已生成转发地址", "success");
  } catch (error) {
    showToast(errorMessage(error), "error");
  } finally {
    forwardingBusySig.set(false);
  }
}

/** Copies a forwarding address so the user can paste it into their mail provider. */
export async function copyForwardingAddress(account: EmailAccount) {
  try {
    await Clipboard.writeText(account.email);
  } catch {
    // Some platforms do not confirm clipboard writes.
  }
  showToast("已复制转发地址", "success");
}

export function cancelDemoConsent() {
  consentSig.set({ open: false, account: "" });
}

/** Demo mode: the user pressed "允许" on the simulated Google consent dialog. */
export function confirmDemoBind() {
  const account = consentSig().account || "alex.chen@gmail.com";
  consentSig.set({ open: false, account: "" });
  bindingSig.set({ status: "pending", error: null });
  if (bindTimer !== null) clearTimeout(bindTimer);
  bindTimer = setTimeout(() => {
    bindTimer = null;
    const stamp = Date.now();
    nowSig.set(stamp);
    const nextAccount = { ...demoAccount(stamp), email: account };
    const seeded = itemsSig().length === 0 ? demoSeedMessages(stamp) : [];
    batch(() => {
      accountsSig.set([...accountsSig().filter((acc) => acc.email !== account), nextAccount]);
      if (seeded.length > 0) itemsSig.set(seeded);
      bindingSig.set({ status: "idle", error: null });
      inboxSig.set({ loading: false, error: null });
    });
    persistDemo();
    showToast(`已绑定 ${account}`, "success");
  }, 950);
}

export function cancelBinding() {
  stopBindPolling();
  bindingSig.set({ status: "idle", error: null });
}

/** Asks to unbind a mailbox; the UI shows a confirmation dialog. */
export function askUnbind(account: EmailAccount) {
  confirmUnbindSig.set(account);
}

export function closeUnbindDialog() {
  confirmUnbindSig.set(null);
}

/** Unbinds the mailbox after confirmation: removes the account and its items. */
export async function confirmUnbind() {
  const account = confirmUnbindSig();
  if (!account) return;
  confirmUnbindSig.set(null);
  try {
    if (isDemo) {
      await delay(350);
      batch(() => {
        accountsSig.set(accountsSig().filter((acc) => acc.id !== account.id));
        itemsSig.set(itemsSig().filter((item) => item.accountEmail !== account.email));
      });
      persistDemo();
    } else {
      const session = await ensureFreshSession();
      await deleteEmailAccount(session.accessToken, account.id);
      await refreshInbox({ silent: true });
    }
    showToast(`已解除绑定 ${account.email}`, "default");
  } catch (error) {
    showToast(errorMessage(error), "error");
  }
}

// ---------------------------------------------------------------------------
// Deep links (OAuth callbacks)
// ---------------------------------------------------------------------------

async function handleDeepLink(url: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return;
  }
  if (parsed.protocol !== `${LUNA_SCHEME}:`) return;
  const host = parsed.hostname.toLowerCase();
  const params = parsed.searchParams;

  if (host === "email") {
    const status = params.get("status");
    const error = params.get("error");
    if (status === "ok") {
      bindingSig.set({ status: "idle", error: null });
      await refreshInbox({ silent: true });
      showToast("Google 邮箱已绑定", "success");
    } else {
      bindingSig.set({ status: "idle", error: error ? `绑定未完成：${error}` : "绑定未完成" });
    }
    return;
  }

  if (host === "inbox") {
    navSig.set("inbox");
  }
}

// ---------------------------------------------------------------------------
// Session restore
// ---------------------------------------------------------------------------

async function restoreDemo() {
  try {
    const raw = await Storage.getItem(DEMO_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as { user: User | null; accounts?: EmailAccount[]; items?: VerificationItem[] };
      if (saved.user) {
        batch(() => {
          sessionSig.set({ status: "signedIn", user: saved.user, error: null });
          accountsSig.set(saved.accounts ?? []);
          itemsSig.set(saved.items ?? []);
          inboxSig.set({ loading: false, error: null });
        });
        return;
      }
    }
  } catch {
    // Corrupt demo data: start signed out.
  }
  sessionSig.set({ status: "signedOut", user: null, error: null });
}

async function restoreLive() {
  try {
    const raw = await Storage.getItem(SESSION_KEY);
    const saved = raw ? (JSON.parse(raw) as LiveSession) : null;
    if (!saved?.accessToken || !saved?.refreshToken) {
      sessionSig.set({ status: "signedOut", user: null, error: null });
      return;
    }
    currentSession = saved;
    const fresh = await ensureFreshSession();
    sessionSig.set({ status: "signedIn", user: fresh.user, error: null });
    startRealtime();
    await refreshInbox({ silent: true });
    syncAccountsNow(fresh.accessToken)
      .then((result) => {
        if (result.synced > 0) refreshInbox({ silent: true });
      })
      .catch(() => {});
  } catch (error) {
    if (sessionSig().status === "restoring") {
      sessionSig.set({
        status: "signedOut",
        user: null,
        error: error instanceof ApiError && error.status === 0 ? "无法连接登录服务，请稍后重试" : null,
      });
    }
  }
}

/** Restores settings, session and listeners. Safe to call more than once. */
export async function bootstrap() {
  if (bootstrapped) return;
  bootstrapped = true;

  clockTimer = setInterval(() => nowSig.set(Date.now()), 15_000);

  try {
    Notifications.on("press", onNotificationPress);
  } catch {
    // Notifications unavailable: the capsule / inbox still work.
  }
  refreshNotificationPermission();

  UrlScheme.on("open", ({ url }) => {
    handleDeepLink(url);
  });

  try {
    const initialUrl = UrlScheme.url();
    if (initialUrl && initialUrl.startsWith(`${LUNA_SCHEME}:`)) {
      await handleDeepLink(initialUrl);
    }
  } catch {
    // No initial URL on this host.
  }

  try {
    const rawSettings = await Storage.getItem(SETTINGS_KEY);
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings) as Partial<Settings>;
      settingsSig.set({
        desktopCapsule: parsed.desktopCapsule !== false,
        mobileNotifications: parsed.mobileNotifications !== false,
      });
    }
  } catch {
    // default settings
  }

  if (isDemo) await restoreDemo();
  else await restoreLive();
}

/** Stops background timers (tests and hot reload). */
export function shutdown() {
  if (clockTimer !== null) clearInterval(clockTimer);
  if (capsuleTimer !== null) clearTimeout(capsuleTimer);
  if (toastTimer !== null) clearTimeout(toastTimer);
  if (copiedTimer !== null) clearTimeout(copiedTimer);
  if (highlightTimer !== null) clearTimeout(highlightTimer);
  if (bindTimer !== null) clearTimeout(bindTimer);
  if (refreshTimer !== null) clearTimeout(refreshTimer);
  if (signInPollTimer !== null) clearTimeout(signInPollTimer);
  if (bindPollTimer !== null) clearTimeout(bindPollTimer);
  clockTimer = null;
  capsuleTimer = null;
  toastTimer = null;
  copiedTimer = null;
  highlightTimer = null;
  bindTimer = null;
  refreshTimer = null;
  signInPollTimer = null;
  bindPollTimer = null;
  stopRealtimeConnection();
}
