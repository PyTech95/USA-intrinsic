// Labels and shapes shared by the content screens (advisories, notices, lessons, devices).
import type { Tone } from "./components/ui";
import type { KbArticle, TicketDetail } from "./api";

export const SEVERITY: Record<string, { tone: Tone; label: string }> = { urgent: { tone: "red", label: "Urgent" }, important: { tone: "amber", label: "Important" }, info: { tone: "blue", label: "For your information" } };
export const NOTICE: Record<string, { tone: Tone; label: string }> = { maintenance: { tone: "amber", label: "Planned maintenance" }, outage: { tone: "red", label: "Service interruption" }, general: { tone: "blue", label: "Notice" } };
export const HEALTH: Record<string, Tone> = { healthy: "green", replace_soon: "amber", act_now: "red" };

export type SecurityStatus = { updated_at?: string; is_demo?: boolean; score?: number; label?: string; action?: string; mfa_users?: number; total_users?: number;
  devices_up_to_date_percent?: number; last_backup_test_at?: string; last_backup_test_passed?: boolean };
export type Lessons = { items: { id: string; title: string; summary?: string; minutes?: number; steps: string[]; due_at?: string | null; completed_at?: string | null }[]; due: number };
export type Articles = { items: { id: string; title: string; excerpt?: string; category?: string; date?: string; reading_time?: string; image?: string; url: string }[]; stale: boolean };
export type Assets = { items: { id: string; label: string; kind: string; os?: string; assigned_to?: string; warranty_end?: string; health: string; health_label: string; reason: string }[];
  licenses: { id: string; name: string; seats?: number | null; in_use?: number | null; renews_at?: string | null; note?: string | null }[]; total: number; locations: number; is_demo: boolean; counts: Record<string, number> };
export type Invoice = { id: string; number: number; period?: string; status: string; status_label: string; issued_at?: string; due_at?: string; has_file: boolean; url: string };
export type Roadmap = { quarters: { quarter: string; total: number; items: { id: string; title: string; description?: string; estimated_cost?: number | null; status: string }[] }[]; is_demo: boolean };
export type Answer = { conversation_id: string; answer: KbArticle | null; source_label?: string | null; related: { id: string; title: string }[] };
export type PhishingReport = { ticket: TicketDetail; urgent: boolean; call_now: boolean; message: string; call_message?: string | null };
export type SessionItem = { id: string; created_at: string; last_seen_at?: string | null; current?: boolean; device: { name?: string; platform?: string; model?: string } };
