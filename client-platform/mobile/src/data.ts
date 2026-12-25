// Reading lists and details with a saved copy for offline use, live updates, and the outbox
// for requests written without a connection.
import NetInfo from "@react-native-community/netinfo";
import { onlineManager, useQuery, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ApiError, API_ORIGIN, get, getAccessToken, post, refresh, upload, type LocalFile, type TicketDetail } from "./api";
import { store } from "./storage";

// -------------------------------------------------------------------------- saved reads
type Query = Record<string, string | number | boolean | null | undefined>;

/** Like useQuery, but keeps the last good answer on the phone and shows it when there is no connection. */
export function useSaved<T>(key: unknown[], path: string, query?: Query, opts?: { enabled?: boolean; refetchInterval?: number | false }) {
  const cacheKey = "cache:" + path + (query ? JSON.stringify(query) : "");
  // The saved copy belongs to one address; a copy read for another address is ignored.
  const [copy, setCopy] = useState<{ key: string; value: T | undefined }>({ key: "", value: undefined });
  useEffect(() => {
    let alive = true;
    void store.get<T>(cacheKey).then((value) => { if (alive) setCopy({ key: cacheKey, value: value ?? undefined }); });
    return () => { alive = false; };
  }, [cacheKey]);
  const looked = copy.key === cacheKey;
  const saved = looked ? copy.value : undefined;
  const q = useQuery({
    queryKey: key, enabled: opts?.enabled, refetchInterval: opts?.refetchInterval,
    queryFn: async () => { const data = await get<T>(path, query); void store.set(cacheKey, data); return data; },
  });
  const online = useOnline();
  const data = q.data ?? saved;
  const offline = !online || (q.error instanceof ApiError && q.error.offline);
  return {
    data, error: q.error, refetch: q.refetch, isRefetching: q.isRefetching,
    isPending: data === undefined && (q.isPending || !looked) && !q.error,
    showingSaved: data !== undefined && offline,                             // "You are offline. Showing saved information."
  };
}

// ------------------------------------------------------------------------ live updates
export type LiveEvent = { type: string; ticket_id?: string; id?: string; name?: string; link?: string; title?: string; body?: string; kind?: string; sender_kind?: string; user_id?: string };
type Listener = (event: LiveEvent) => void;
const listeners = new Set<Listener>();
const stateListeners = new Set<() => void>();
let socket: WebSocket | null = null;
let connected = false;
let wanted = false;
let attempt = 0;
let pingTimer: ReturnType<typeof setInterval> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

function setConnected(value: boolean) { if (connected !== value) { connected = value; stateListeners.forEach((fn) => fn()); } }

async function openSocket() {
  if (!wanted || socket) return;
  if (!getAccessToken() && !(await refresh())) { schedule(); return; }
  const origin = API_ORIGIN || (typeof window !== "undefined" && window.location ? window.location.origin : "");
  let ws: WebSocket;
  // ?auth=token: this connection signs in with the first message below, never with a browser cookie
  // (the browser preview can share an address with the portal, whose cookie would otherwise be used).
  try { ws = new WebSocket(origin.replace(/^http/, "ws") + "/api/v1/chat/ws?auth=token"); } catch { schedule(); return; }
  socket = ws;
  // The token travels in the first message, never in the address, so it cannot end up in a log.
  ws.onopen = () => { ws.send(JSON.stringify({ type: "auth", token: getAccessToken() })); };
  ws.onmessage = (raw) => {
    let event: LiveEvent;
    try { event = JSON.parse(String(raw.data)); } catch { return; }
    if (event.type === "ready") {
      attempt = 0; setConnected(true);
      clearInterval(pingTimer);
      pingTimer = setInterval(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: "ping" })); }, 25_000);
      return;
    }
    if (event.type !== "pong") listeners.forEach((fn) => fn(event));
  };
  ws.onclose = () => { if (socket === ws) { socket = null; setConnected(false); clearInterval(pingTimer); schedule(); } };
  ws.onerror = () => { try { ws.close(); } catch { /* already closed */ } };
}
function schedule() { if (!wanted) return; clearTimeout(retryTimer); retryTimer = setTimeout(() => { void openSocket(); }, Math.min(30_000, 1000 * 2 ** attempt++)); }
export function startLive() { wanted = true; void openSocket(); }
export function stopLive() { wanted = false; clearTimeout(retryTimer); clearInterval(pingTimer); try { socket?.close(); } catch { /* closed */ } socket = null; setConnected(false); }
export function sendTyping(ticketId: string) { if (socket?.readyState === 1) socket.send(JSON.stringify({ type: "typing", ticket_id: ticketId })); }
export function onLive(fn: Listener) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function useLive(fn: Listener) { useEffect(() => onLive(fn), [fn]); }
/** Without a live connection the screens poll every 10 seconds. */
export function usePoll(ms = 10_000): number | false {
  const up = useSyncExternalStore((fn) => { stateListeners.add(fn); return () => stateListeners.delete(fn); }, () => connected, () => false);
  return up ? false : ms;
}
export function refreshFor(qc: QueryClient, e: LiveEvent) {
  const inv = (...keys: string[]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  switch (e.type) {
    case "ticket.created": case "ticket.updated": inv("tickets", "ticket", "home", "dashboard"); break;
    case "message.new": case "message.read": inv("messages", "tickets", "ticket", "home"); break;
    case "approval.updated": inv("approvals", "home", "tickets", "ticket"); break;
    case "notification.new": inv("notifications"); break;
    case "content.changed": inv("notices", "advisories", "events", "home"); break;
    case "verification.requested": inv("home", "verifications"); break;
  }
}

// ---------------------------------------------------------------------------- connection
let online = true;
const onlineListeners = new Set<() => void>();
NetInfo.addEventListener((state) => {
  const next = state.isConnected !== false && state.isInternetReachable !== false;
  if (next !== online) { online = next; onlineListeners.forEach((fn) => fn()); if (next) void flushOutbox(); }
});
// Lists refresh by themselves when the connection returns.
onlineManager.setEventListener((setOnline) => NetInfo.addEventListener((state) => setOnline(state.isConnected !== false && state.isInternetReachable !== false)));
export const useOnline = () => useSyncExternalStore((fn) => { onlineListeners.add(fn); return () => onlineListeners.delete(fn); }, () => online, () => true);

// -------------------------------------------------------------------------------- outbox
export type Pending = { ref: string; body: Record<string, unknown>; files: LocalFile[]; created_at: string; subject: string; error?: string };
const OUTBOX = "outbox:requests";
let outbox: Pending[] = [];
let loaded = false;
let flushing = false;
const outboxListeners = new Set<() => void>();
const changed = () => { outbox = [...outbox]; outboxListeners.forEach((fn) => fn()); void store.set(OUTBOX, outbox); };

export async function loadOutbox() {
  if (loaded) return;
  outbox = (await store.get<Pending[]>(OUTBOX)) ?? [];
  loaded = true;
  outboxListeners.forEach((fn) => fn());
}
export const useOutbox = () => useSyncExternalStore((fn) => { outboxListeners.add(fn); return () => outboxListeners.delete(fn); }, () => outbox, () => outbox);
export function removePending(ref: string) { outbox = outbox.filter((p) => p.ref !== ref); changed(); }

/** Keep a request that could not be sent. It is sent when the connection returns. */
export async function keepForLater(item: Pending) {
  await loadOutbox();
  outbox = [...outbox.filter((p) => p.ref !== item.ref), item];
  changed();
}

/** Send one request: its files first, then the request. The reference makes a repeat harmless. */
export async function sendRequest(item: Pending, onProgress?: (fraction: number) => void): Promise<TicketDetail> {
  const ids: string[] = [];
  for (let i = 0; i < item.files.length; i++) {
    const done = await upload(item.files[i], (f) => onProgress?.((i + f) / item.files.length));
    ids.push(done.id);
  }
  return post<TicketDetail>("/tickets", { ...item.body, attachment_ids: ids, client_ref: item.ref });
}

let afterFlush: (sent: number) => void = () => {};
export const setAfterFlush = (fn: (sent: number) => void) => { afterFlush = fn; };

export async function flushOutbox() {
  await loadOutbox();
  if (flushing || !outbox.length) return;
  flushing = true;
  let sent = 0;
  try {
    for (const item of [...outbox]) {
      try { await sendRequest(item); outbox = outbox.filter((p) => p.ref !== item.ref); sent++; changed(); }
      catch (e) {
        if (e instanceof ApiError && e.offline) break;                       // still no connection: try again later
        if (e instanceof ApiError && e.status === 401) break;
        outbox = outbox.map((p) => (p.ref === item.ref ? { ...p, error: e instanceof ApiError ? e.message : "This request could not be sent." } : p));
        changed();
      }
    }
  } finally { flushing = false; }
  if (sent) afterFlush(sent);
}
