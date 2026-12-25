// One place for every call to the API. Browser sign-in uses HttpOnly cookies; this file never
// sees the access token. Unsafe requests carry the CSRF value the API handed out at sign-in.
import type { components } from "./api-types";

export type S = components["schemas"];
export type Me = S["MeOut"];
export type User = S["UserOut"];
export type Ticket = S["TicketOut"];
export type TicketDetail = S["TicketDetailOut"];
export type ChatMessage = Omit<S["MessageOut"], "sender"> & { sender: { id: string; name: string; kind: "client" | "staff"; initials: string } };
export type Approval = S["ApprovalOut"];
export type Attachment = S["AttachmentOut"];
export type Notice = S["NoticeOut"];
export type Advisory = S["AdvisoryOut"];
export type EventItem = S["EventOut"];
export type KbArticle = S["KbArticleOut"];
export type DocumentItem = S["DocumentOut"];
export type CatalogItem = Omit<S["CatalogItemOut"], "form_fields"> & { form_fields?: S["FormField"][] };
export type Dashboard = Omit<S["DashboardOut"], "by_category"> & { by_category?: { category: string; label: string; count: number }[] };
export type Home = Omit<S["HomeOut"], "security" | "verifications"> & {
  security?: { score: number | null; label?: string | null; updated_at?: string | null } | null;
  verifications?: { id: string; requested_by: string; ticket_number?: number | null; expires_at: string }[];
};
export type Notification = S["NotificationOut"];
export type SignIn = S["SignInOut"];
export type Page<T> = { items: T[]; next_cursor?: string | null };

const BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "") + "/api/v1";
const CSRF_KEY = "cp_csrf";
const DEVICE_KEY = "cp_device_id";
const TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(public status: number, public code: string, detail: string, public fields?: string[]) {
    super(detail);
  }
}

export function fileUrl(path: string): string {
  return path.startsWith("http") ? path : (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "") + path;
}

function csrf(): string {
  const fromCookie = document.cookie.split("; ").find((c) => c.startsWith(CSRF_KEY + "="))?.split("=")[1];
  return fromCookie ?? safeStorage.get(CSRF_KEY) ?? "";
}

export const safeStorage = {
  get(key: string): string | null {
    try { return window.localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string) {
    try { window.localStorage.setItem(key, value); } catch { /* private mode: keep going without it */ }
  },
  remove(key: string) {
    try { window.localStorage.removeItem(key); } catch { /* nothing to remove */ }
  },
};

export function rememberCsrf(token?: string | null) {
  if (token) safeStorage.set(CSRF_KEY, token); else safeStorage.remove(CSRF_KEY);
}

/** What this browser tells the API about itself, so "Devices signed in" can name it. */
export function deviceInfo(): Pick<S["DeviceIn"], "id" | "platform"> & Partial<S["DeviceIn"]> {
  let id = safeStorage.get(DEVICE_KEY);
  if (!id) {
    id = "web-" + (crypto.randomUUID?.() ?? String(Date.now()) + Math.random().toString(16).slice(2));
    safeStorage.set(DEVICE_KEY, id);
  }
  const ua = navigator.userAgent;
  const desktop = (window as { clientDesktop?: { platform?: string; version?: string } }).clientDesktop;
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone or iPad" : /Linux/.test(ua) ? "Linux" : "computer";
  return {
    id,
    platform: desktop ? (desktop.platform === "darwin" ? "macos" : "windows") : "web",
    name: desktop ? `Desktop app on ${os}` : `${browser} on ${os}`,
    app_version: desktop?.version ?? "portal",
  };
}

type Options = { method?: string; body?: unknown; form?: FormData; query?: Record<string, string | number | boolean | null | undefined>; signal?: AbortSignal; raw?: boolean };

let refreshing: Promise<boolean> | null = null;
let onSignedOut: () => void = () => {};
export function setSignedOutHandler(fn: () => void) { onSignedOut = fn; }

async function once(path: string, opts: Options): Promise<Response> {
  const method = opts.method ?? "GET";
  const url = new URL(BASE + path, window.location.origin);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") headers["X-CSRF-Token"] = csrf();
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(opts.body); }
  const timer = new AbortController();
  const timeout = window.setTimeout(() => timer.abort(), opts.form ? 10 * 60_000 : TIMEOUT_MS);
  opts.signal?.addEventListener("abort", () => timer.abort());
  try {
    return await fetch(url, { method, headers, body, credentials: "include", signal: timer.signal });
  } finally {
    window.clearTimeout(timeout);
  }
}

/** An answer that will not be read is closed, so that its connection is free for the next call at once. */
function drop(resp: Response) {
  try { void resp.body?.cancel().catch(() => {}); } catch { /* already read or closed */ }
}

async function refresh(): Promise<boolean> {
  refreshing ??= once("/auth/refresh", { method: "POST", body: {} })
    .then(async (r) => {
      if (!r.ok) { drop(r); return false; }
      const data = (await r.json()) as SignIn;
      rememberCsrf(data.csrf_token);
      return true;
    })
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function toError(resp: Response): Promise<ApiError> {
  let detail = "Something went wrong. Please try again.";
  let code = "error";
  let fields: string[] | undefined;
  try {
    const data = await resp.json();
    if (typeof data?.detail === "string") detail = data.detail;
    if (typeof data?.code === "string") code = data.code;
    if (Array.isArray(data?.fields)) fields = data.fields;
  } catch { /* the answer was not JSON */ }
  return new ApiError(resp.status, code, detail, fields);
}

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const isAuthCall = path.startsWith("/auth/") && !path.startsWith("/auth/sessions") && path !== "/auth/sign-out";
  let resp: Response;
  try {
    resp = await once(path, opts);
  } catch (first) {
    // One retry for reads when the network dropped; writes are never sent twice.
    if ((opts.method ?? "GET") !== "GET" || opts.signal?.aborted) throw offline(first);
    try { resp = await once(path, opts); } catch (second) { throw offline(second); }
  }
  if (resp.status === 401 && !isAuthCall) {
    if (await refresh()) { drop(resp); resp = await once(path, opts); }
    if (resp.status === 401) { onSignedOut(); throw await toError(resp); }
  }
  if (!resp.ok) throw await toError(resp);
  if (opts.raw) return resp as T;
  if (resp.status === 204) return undefined as T;
  return (await resp.json()) as T;
}

function offline(cause: unknown): ApiError {
  const timedOut = cause instanceof DOMException && cause.name === "AbortError";
  return new ApiError(0, timedOut ? "timeout" : "offline",
    timedOut ? "This is taking too long. Please check your connection and try again."
      : "We cannot reach the service right now. Please check your connection and try again.");
}

export const get = <T,>(path: string, query?: Options["query"], signal?: AbortSignal) => api<T>(path, { query, signal });
export const post = <T,>(path: string, body?: unknown, query?: Options["query"]) => api<T>(path, { method: "POST", body: body ?? {}, query });
export const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body });
export const put = <T,>(path: string, body: unknown) => api<T>(path, { method: "PUT", body });
export const del = <T,>(path: string, query?: Options["query"]) => api<T>(path, { method: "DELETE", query });

/** Upload one file with progress. Staff name the organization the file is for. */
export function upload(file: File, onProgress?: (fraction: number) => void, orgId?: string): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = new URL(BASE + "/files", window.location.origin);
    if (orgId) url.searchParams.set("org_id", orgId);
    xhr.open("POST", url);
    xhr.withCredentials = true;
    xhr.setRequestHeader("X-CSRF-Token", csrf());
    xhr.setRequestHeader("Accept", "application/json");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onerror = () => reject(new ApiError(0, "offline", "The upload did not finish. Please check your connection and try again."));
    xhr.onload = () => {
      let data: { detail?: string; code?: string } = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as unknown as Attachment);
      else reject(new ApiError(xhr.status, data.code ?? "error", data.detail ?? "The upload did not work. Please try again."));
    };
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

/** Download a protected file (a document, a report) and hand it to the browser to save. */
export async function download(path: string, fallbackName: string, query?: Options["query"]) {
  const resp = await api<Response>(path.replace(/^\/api\/v1/, ""), { raw: true, query });
  const blob = await resp.blob();
  const header = resp.headers.get("content-disposition") ?? "";
  const star = /filename\*=utf-8''([^;]+)/i.exec(header)?.[1];
  const plain = /filename="?([^";]+)"?/i.exec(header)?.[1];
  const name = star ? decodeURIComponent(star) : plain ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
