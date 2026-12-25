// Live updates. The socket only says "something changed"; the pages then read the data again
// through the normal, permission-checked API. Without a socket the pages poll every 10 seconds.
import { useEffect, useSyncExternalStore } from "react";
import type { QueryClient } from "@tanstack/react-query";

export type LiveEvent = { type: string; ticket_id?: string; number?: number; kind?: string; title?: string; body?: string;
  link?: string; reason?: string; urgent?: boolean; sender_kind?: string; user_id?: string; name?: string; id?: string; status?: string };

type Listener = (event: LiveEvent) => void;
const listeners = new Set<Listener>();
const stateListeners = new Set<() => void>();
let socket: WebSocket | null = null;
let connected = false;
let wanted = false;
let retry = 0;
let pingTimer = 0;
let retryTimer = 0;

function setConnected(value: boolean) {
  if (connected !== value) { connected = value; stateListeners.forEach((fn) => fn()); }
}

function url(): string {
  const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "") || window.location.origin;
  return base.replace(/^http/, "ws") + "/api/v1/chat/ws";
}

function open() {
  if (!wanted || socket) return;
  try { socket = new WebSocket(url()); } catch { schedule(); return; }
  const ws = socket;
  ws.onmessage = (raw) => {
    let event: LiveEvent;
    try { event = JSON.parse(raw.data); } catch { return; }
    if (event.type === "ready") { retry = 0; setConnected(true); return; }
    if (event.type === "pong") return;
    listeners.forEach((fn) => fn(event));
  };
  ws.onopen = () => {
    window.clearInterval(pingTimer);
    pingTimer = window.setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" })); }, 25_000);
  };
  ws.onclose = () => { if (socket === ws) { socket = null; setConnected(false); window.clearInterval(pingTimer); schedule(); } };
  ws.onerror = () => ws.close();
}

function schedule() {
  if (!wanted) return;
  window.clearTimeout(retryTimer);
  retryTimer = window.setTimeout(open, Math.min(30_000, 1000 * 2 ** retry++));
}

export function startLive() { wanted = true; open(); }
export function stopLive() {
  wanted = false;
  window.clearTimeout(retryTimer);
  window.clearInterval(pingTimer);
  socket?.close();
  socket = null;
  setConnected(false);
}
export function sendTyping(ticketId: string) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "typing", ticket_id: ticketId }));
}
export function onLive(fn: Listener) { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** True while the live connection is up. Pages use it to decide whether they need to poll. */
export function useLiveConnected(): boolean {
  return useSyncExternalStore((fn) => { stateListeners.add(fn); return () => stateListeners.delete(fn); }, () => connected, () => false);
}
export function usePollInterval(ms = 10_000): number | false {
  return useLiveConnected() ? false : ms;
}
export function useLive(fn: Listener) {
  useEffect(() => onLive(fn), [fn]);
}

/** Which cached data to read again for each kind of signal. */
export function refreshFor(qc: QueryClient, e: LiveEvent) {
  const inv = (...keys: string[]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  switch (e.type) {
    case "ticket.created": case "ticket.updated": case "queue.changed": case "ticket.note":
      inv("tickets", "ticket", "home", "queue", "queue-counts", "dashboard"); break;
    case "message.new": case "message.read":
      inv("messages", "tickets", "ticket", "home", "queue", "inbox"); break;
    case "approval.updated": inv("approvals", "home", "me", "tickets", "ticket", "queue", "queue-counts"); break;
    case "notification.new": inv("notifications", "me"); break;
    case "content.changed": inv("notices", "advisories", "events", "home"); break;
    case "verification.requested": case "verification.answered": inv("home", "verification"); break;
  }
}
