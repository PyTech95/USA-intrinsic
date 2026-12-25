// One place for every call to the API. The phone sends the access token in the Authorization
// header. The access token lives in memory only; the refresh token is in the device's secure storage.
import Constants from "expo-constants";
import * as Application from "expo-application";
import * as Device from "expo-device";
import { Platform } from "react-native";
import type { components } from "./api-types";
import { secure } from "./storage";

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

const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string; websiteUrl?: string; variant?: string };
// In the browser preview an empty address means "same origin" (the dev server forwards /api).
export const API_ORIGIN = (extra.apiUrl || process.env.EXPO_PUBLIC_API_URL || (Platform.OS === "web" ? "" : "http://localhost:8100")).replace(/\/$/, "");
export const WEBSITE = (extra.websiteUrl || "https://intrinsicamerica.com").replace(/\/$/, "");
const BASE = API_ORIGIN + "/api/v1";
const TIMEOUT_MS = 20_000;
const REFRESH_KEY = "cp_refresh_token";
const DEVICE_KEY = "cp_device_id";

export class ApiError extends Error {
  constructor(public status: number, public code: string, detail: string) { super(detail); }
  get offline() { return this.status === 0; }
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSignedOut: () => void = () => {};
export const setSignedOutHandler = (fn: () => void) => { onSignedOut = fn; };
export const getAccessToken = () => accessToken;
export const hasRefreshToken = async () => !!(await secure.get(REFRESH_KEY));

export async function saveTokens(result: SignIn) {
  accessToken = result.access_token ?? null;
  if (result.refresh_token) await secure.set(REFRESH_KEY, result.refresh_token);
}
export async function clearTokens() {
  accessToken = null;
  await secure.remove(REFRESH_KEY);
}
/** Forget the access token only, so the next call needs the refresh token again (used when the app locks). */
export const dropAccessToken = () => { accessToken = null; };

export async function deviceInfo(): Promise<Pick<S["DeviceIn"], "id" | "platform"> & Partial<S["DeviceIn"]>> {
  let id = await secure.get(DEVICE_KEY);
  if (!id) {
    id = `${Platform.OS}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}`;
    await secure.set(DEVICE_KEY, id);
  }
  // The browser preview for developers signs in the way a phone does (tokens in the answer, kept in
  // memory only), so it reports itself as a phone and says what it is in its name.
  const preview = Platform.OS === "web";
  const platform = Platform.OS === "ios" ? "ios" : "android";
  return { id, platform, model: preview ? "" : Device.modelName ?? "", os_version: preview ? "" : Device.osVersion ?? "", app_version: Application.nativeApplicationVersion ?? "1.0.0",
    name: preview ? "Browser preview of the app" : Device.deviceName ?? Device.modelName ?? "Phone" };
}

type Options = { method?: string; body?: unknown; query?: Record<string, string | number | boolean | null | undefined>; auth?: boolean };

function url(path: string, query?: Options["query"]) {
  const parts = Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return BASE + path + (parts.length ? `?${parts.join("&")}` : "");
}

async function once(path: string, opts: Options): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.auth !== false && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const timer = new AbortController();
  const timeout = setTimeout(() => timer.abort(), TIMEOUT_MS);
  try {
    return await fetch(url(path, opts.query), { method: opts.method ?? "GET", headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, signal: timer.signal });
  } finally {
    clearTimeout(timeout);
  }
}

/** Exchange the refresh token for new tokens. Each refresh token works once, so only one exchange runs at a time. */
export function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const token = await secure.get(REFRESH_KEY);
    if (!token) return false;
    try {
      const resp = await once("/auth/refresh", { method: "POST", body: { refresh_token: token }, auth: false });
      if (resp.status === 401) {
        const code = await resp.json().then((d) => d?.code).catch(() => null);
        if (code === "refresh_in_progress") return !!accessToken;      // another call just did it
        await clearTokens();
        return false;
      }
      if (!resp.ok) return false;
      await saveTokens((await resp.json()) as SignIn);
      return true;
    } catch {
      return !!accessToken;                                            // no connection: keep what we have
    }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function toError(resp: Response): Promise<ApiError> {
  let detail = "Something went wrong. Please try again.";
  let code = "error";
  try { const data = await resp.json(); if (typeof data?.detail === "string") detail = data.detail; if (typeof data?.code === "string") code = data.code; } catch { /* not JSON */ }
  return new ApiError(resp.status, code, detail);
}

function offline(cause: unknown): ApiError {
  const timedOut = cause instanceof Error && cause.name === "AbortError";
  return new ApiError(0, timedOut ? "timeout" : "offline", timedOut ? "This is taking too long. Please check your connection and try again."
    : "We cannot reach the service right now. Please check your connection and try again.");
}

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const needsAuth = opts.auth !== false;
  if (needsAuth && !accessToken && !(await refresh())) {
    // No session could be made: either there is no refresh token any more, or there is no connection.
    if (await hasRefreshToken()) throw offline(null);
    onSignedOut();
    throw new ApiError(401, "not_signed_in", "Please sign in again.");
  }
  let resp: Response;
  try {
    resp = await once(path, opts);
  } catch (first) {
    // One retry for reads when the network dropped; writes are never sent twice.
    if ((opts.method ?? "GET") !== "GET") throw offline(first);
    try { resp = await once(path, opts); } catch (second) { throw offline(second); }
  }
  if (resp.status === 401 && needsAuth) {
    accessToken = null;
    if (await refresh()) resp = await once(path, opts);
    if (resp.status === 401) { if (!(await hasRefreshToken())) onSignedOut(); throw await toError(resp); }
  }
  if (!resp.ok) throw await toError(resp);
  if (resp.status === 204) return undefined as T;
  return (await resp.json()) as T;
}

export const get = <T,>(path: string, query?: Options["query"]) => api<T>(path, { query });
export const post = <T,>(path: string, body?: unknown, query?: Options["query"]) => api<T>(path, { method: "POST", body: body ?? {}, query });
export const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body });
export const del = <T,>(path: string, query?: Options["query"]) => api<T>(path, { method: "DELETE", query });
/** Calls that need no session: sign-in steps and sign-in options. */
export const open = <T,>(path: string, body?: unknown) => api<T>(path, { method: body === undefined ? "GET" : "POST", body, auth: false });

export type LocalFile = { uri: string; name: string; type: string; size?: number; webFile?: Blob };

/** Upload one file with progress. */
export async function upload(file: LocalFile, onProgress?: (fraction: number) => void): Promise<Attachment> {
  if (!accessToken && !(await refresh())) throw new ApiError(401, "not_signed_in", "Please sign in again.");
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url("/files"));
    xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onerror = () => reject(new ApiError(0, "offline", "The upload did not finish. Please check your connection and try again."));
    xhr.ontimeout = xhr.onerror;
    xhr.onload = () => {
      let data: { detail?: string; code?: string } = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as unknown as Attachment);
      else reject(new ApiError(xhr.status, data.code ?? "error", data.detail ?? "The upload did not work. Please try again."));
    };
    const form = new FormData();
    if (file.webFile) form.append("file", file.webFile, file.name);
    else form.append("file", { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
    xhr.send(form);
  });
}

/** Address and headers for showing or downloading a protected file. */
export async function fileRequest(path: string, query?: Options["query"]): Promise<{ uri: string; headers: Record<string, string> }> {
  if (!accessToken) await refresh();
  // The API gives file addresses as "/api/v1/..."; screens may also pass a short path such as "/dashboard/report.pdf".
  const uri = path.startsWith("http") ? path : path.startsWith("/api/") ? API_ORIGIN + path : url(path, query);
  return { uri, headers: { Authorization: `Bearer ${accessToken ?? ""}` } };
}
