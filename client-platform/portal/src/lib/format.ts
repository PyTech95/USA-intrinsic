// Dates and numbers in US format, in the organization's time zone (build brief, section 14).
let zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export function setTimeZone(tz?: string | null) { if (tz) zone = tz; }

const opts = (o: Intl.DateTimeFormatOptions) => {
  try { return new Intl.DateTimeFormat("en-US", { ...o, timeZone: zone }); }
  catch { return new Intl.DateTimeFormat("en-US", o); }
};

/** Dec 12, 2026 */
export const date = (iso?: string | null) => (iso ? opts({ month: "short", day: "numeric", year: "numeric" }).format(new Date(iso)) : "");
/** 9:02 AM */
export const time = (iso?: string | null) => (iso ? opts({ hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "");
/** Dec 12, 2026, 9:02 AM */
export const dateTime = (iso?: string | null) => (iso ? `${date(iso)}, ${time(iso)}` : "");
/** Saturday, Dec 12 */
export const dayLong = (iso?: string | null) => (iso ? opts({ weekday: "long", month: "short", day: "numeric" }).format(new Date(iso)) : "");

function dayKey(d: Date) { return opts({ year: "numeric", month: "2-digit", day: "2-digit" }).format(d); }

/** "9:02 AM" today, "Yesterday", otherwise "Dec 12" (with the year when it is not this year). */
export function smart(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  if (dayKey(d) === dayKey(now)) return time(iso);
  if (dayKey(d) === dayKey(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  const sameYear = opts({ year: "numeric" }).format(d) === opts({ year: "numeric" }).format(now);
  return opts(sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" }).format(d);
}

export function ago(iso?: string | null): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) { const h = Math.floor(s / 3600); return `${h} ${h === 1 ? "hour" : "hours"} ago`; }
  const d = Math.floor(s / 86400);
  return d < 30 ? `${d} ${d === 1 ? "day" : "days"} ago` : date(iso);
}

export function fileSize(bytes?: number | null): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function minutes(value?: number | null): string {
  if (value == null) return "–";
  if (value < 60) return `${Number.isInteger(value) ? value : value.toFixed(1)} min`;
  const h = Math.floor(value / 60);
  return `${h} h ${Math.round(value - h * 60)} min`;
}

export const money = (n?: number | null) => (n == null ? "–" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n));
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
export function greeting(): string {
  const h = Number(opts({ hour: "numeric", hour12: false }).format(new Date()));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
export const firstName = (name?: string | null) => (name ?? "").trim().split(/\s+/)[0] ?? "";
export const initials = (name?: string | null) => (name ?? "").replace(/\./g, " ").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
