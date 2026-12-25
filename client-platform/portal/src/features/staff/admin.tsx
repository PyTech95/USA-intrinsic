// Staff console: approvals overview (read only), reports, the audit log and settings.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, Download, FileBarChart, ScrollText } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Card, CardTitle, Chip, EmptyState, Field, FormError, Input, PageHeader, QueryState, Select, StatusChip, Tabs, Textarea } from "@/components/ui";
import { ApiError, download, get, patch, type Approval, type Page } from "@/lib/api";
import { dateTime, minutes, smart } from "@/lib/format";
import { useSession } from "@/lib/session";
import { SettingsPage } from "../people";
import { useOrgs } from "./queue";

// ------------------------------------------------------------------------------ approvals
export function ApprovalsOverviewPage() {
  const orgs = useOrgs();
  const [tab, setTab] = useState("waiting");
  const [orgId, setOrgId] = useState("");
  const q = useQuery({ queryKey: ["staff-approvals", tab, orgId], queryFn: () => get<Page<Approval & { org_id?: string }>>("/staff/approvals", { status: tab, org_id: orgId, limit: 100 }) });
  return (
    <>
      <PageHeader eyebrow="Read only" title="Approvals" subtitle="What clients are asked to approve. Only the client's own managers and executives can decide." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs label="Approvals" value={tab} onChange={setTab} items={[{ value: "waiting", label: "Waiting" }, { value: "approved", label: "Approved" }, { value: "declined", label: "Declined" }]} />
        <label className="ml-auto"><span className="sr-only">Organization</span><Select value={orgId} onChange={(e) => setOrgId(e.target.value)} className="!w-auto !py-2"><option value="">All organizations</option>{orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></label>
      </div>
      <Card>
        <QueryState query={q} isEmpty={(d) => d.items.length === 0} empty={<EmptyState icon={CheckSquare} title="Nothing here" />}>
          {(d) => (
            <ul className="divide-y divide-ice">
              {d.items.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5">
                  <div className="min-w-0 flex-1 basis-64"><p className="truncate font-semibold">{a.title}</p><p className="truncate text-[13px] text-muted">{a.type_label} · asked by {a.requested_by.name} · {smart(a.created_at)}{a.ticket_number ? ` · request #${a.ticket_number}` : ""}{a.decided_by ? ` · decided by ${a.decided_by.name}` : ""}{a.comment ? `: ${a.comment}` : ""}</p></div>
                  <StatusChip status={a.status} label={{ waiting: "Waiting", approved: "Approved", declined: "Declined" }[a.status]} />
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </Card>
    </>
  );
}

// -------------------------------------------------------------------------------- reports
type ReportRow = { org_id: string; organization: string; month: string; created: number; resolved: number; median_first_reply_minutes: number | null; average_rating: number | null; ratings: number };

export function ReportsPage() {
  const [months, setMonths] = useState(6);
  const q = useQuery({ queryKey: ["staff-reports", months], queryFn: () => get<{ items: ReportRow[] }>("/staff/reports", { months }) });
  const [saving, setSaving] = useState(false);
  const exportCsv = async () => { setSaving(true); try { await download("/staff/reports/export.csv", "service-report.csv", { months }); } catch (e) { toast.error(e instanceof ApiError ? e.message : "Please try again."); } finally { setSaving(false); } };
  const monthName = (m: string) => new Date(m + "-15T12:00:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  return (
    <>
      <PageHeader eyebrow="Numbers" title="Reports" subtitle="Requests, first reply time and ratings by organization and month. Every number is counted from the requests."
        actions={<>
          <label><span className="sr-only">Period</span><Select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="!w-auto !py-2.5 font-semibold"><option value={3}>Last 3 months</option><option value={6}>Last 6 months</option><option value={12}>Last 12 months</option></Select></label>
          <Button variant="navy" icon={Download} loading={saving} onClick={exportCsv}>Export CSV</Button>
        </>} />
      <Card>
        <QueryState query={q} isEmpty={(d) => d.items.length === 0} empty={<EmptyState icon={FileBarChart} title="No requests in this period" />}>
          {(d) => (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-[14px]">
                <thead><tr className="border-b border-ice text-[12px] uppercase tracking-wider text-muted">{["Organization", "Month", "Created", "Resolved", "Median first reply", "Average rating"].map((h, i) => <th key={h} className={`px-5 py-3 font-semibold ${i > 1 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-ice">
                  {d.items.map((r) => (
                    <tr key={r.org_id + r.month} className="hover:bg-ice/60">
                      <td className="px-5 py-3 font-semibold">{r.organization}</td><td className="px-5 py-3">{monthName(r.month)}</td>
                      <td className="px-5 py-3 text-right">{r.created}</td><td className="px-5 py-3 text-right">{r.resolved}</td>
                      <td className="px-5 py-3 text-right">{minutes(r.median_first_reply_minutes)}</td>
                      <td className="px-5 py-3 text-right">{r.average_rating == null ? "–" : `${r.average_rating.toFixed(1)} (${r.ratings})`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
      </Card>
    </>
  );
}

// ------------------------------------------------------------------------------ audit log
type AuditRow = { id: string; at: string; action: string; actor?: string | null; actor_kind?: string; organization?: string | null; target?: string | null; detail: Record<string, unknown> };
const ACTIONS = ["sign_in", "sign_in_failed", "sign_out", "user.invited", "user.role_changed", "user.email_changed", "user.removed", "user.disabled", "user.enabled", "user.second_factor_reset", "approval.decided", "document.downloaded",
  "ticket.status_changed", "ticket.merged", "notice.published", "advisory.published", "event.published", "feature.changed", "org.created", "org.updated", "settings.changed", "data.export", "retention.purged",
  "account.deletion_requested", "account.deleted", "identity.check_requested", "identity.check_answered", "sessions.signed_out_everywhere"];
const words = (action: string) => { const s = action.replace(/[._]/g, " "); return s[0].toUpperCase() + s.slice(1); };

export function AuditPage() {
  const orgs = useOrgs();
  const [action, setAction] = useState("");
  const [orgId, setOrgId] = useState("");
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["staff-audit", action, orgId], queryFn: async () => { const page = await get<Page<AuditRow>>("/staff/audit", { action, org_id: orgId, limit: 50 }); setRows(page.items); setCursor(page.next_cursor ?? null); return page; } });
  const more = useMutation({ mutationFn: () => get<Page<AuditRow>>("/staff/audit", { action, org_id: orgId, limit: 50, cursor }), onSuccess: (page) => { setRows((all) => [...all, ...page.items]); setCursor(page.next_cursor ?? null); } });
  return (
    <>
      <PageHeader eyebrow="Administrators" title="Audit log" subtitle="Who did what, and when. Entries can be read here; nothing can change or delete them." />
      <div className="mb-4 flex flex-wrap gap-3">
        <label><span className="sr-only">Action</span><Select value={action} onChange={(e) => setAction(e.target.value)} className="!w-auto !py-2"><option value="">All actions</option>{ACTIONS.map((a) => <option key={a} value={a}>{words(a)}</option>)}</Select></label>
        <label><span className="sr-only">Organization</span><Select value={orgId} onChange={(e) => setOrgId(e.target.value)} className="!w-auto !py-2"><option value="">All organizations</option>{orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></label>
      </div>
      <Card>
        <QueryState query={q} isEmpty={() => rows.length === 0} empty={<EmptyState icon={ScrollText} title="No entries" />}>
          {() => (
            <>
              <ul className="divide-y divide-ice">
                {rows.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3 text-[14px]">
                    <span className="w-40 shrink-0 text-muted">{dateTime(r.at)}</span>
                    <span className="w-56 shrink-0 font-semibold">{words(r.action)}</span>
                    <span className="min-w-0 flex-1">{r.actor ?? (r.actor_kind === "system" ? "System" : "Unknown")}{r.organization ? <span className="text-muted"> · {r.organization}</span> : null}
                      {Object.keys(r.detail).length > 0 && <span className="block truncate text-[12.5px] text-muted">{Object.entries(r.detail).map(([k, v]) => `${k.replace(/_/g, " ")}: ${Array.isArray(v) ? v.join(", ") : String(v)}`).join(" · ")}</span>}</span>
                  </li>
                ))}
              </ul>
              {cursor && <div className="border-t border-ice p-4 text-center"><Button variant="outline" loading={more.isPending} onClick={() => more.mutate()}>Show more</Button></div>}
            </>
          )}
        </QueryState>
      </Card>
    </>
  );
}

// ------------------------------------------------------------------------------- settings
type AppSettings = { support_phone: string; support_phone_label: string; support_hours_label: string; auto_close_days: number; security_reply_template: string; invitation_note: string; security_tips: string[]; retention: { attachments_months: number; audit_months: number } };

export function StaffSettingsPage() {
  const { can } = useSession();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"service" | "account">("service");
  const q = useQuery({ queryKey: ["staff-settings"], queryFn: () => get<AppSettings>("/staff/settings") });
  const [f, setF] = useState<AppSettings | null>(null);
  useEffect(() => { if (q.data) setF(q.data); }, [q.data]);
  const admin = can("staff.admin");
  const save = useMutation({
    mutationFn: () => patch<AppSettings>("/staff/settings", { support_phone: f!.support_phone.trim(), support_phone_label: f!.support_phone_label.trim() || "Call us", support_hours_label: f!.support_hours_label.trim(),
      auto_close_days: Number(f!.auto_close_days), security_reply_template: f!.security_reply_template, invitation_note: f!.invitation_note,
      security_tips: f!.security_tips.map((x) => x.trim()).filter((x) => x.length >= 3) }),
    onSuccess: (data) => { qc.setQueryData(["staff-settings"], data); toast.success("Saved."); },
  });
  return (
    <>
      <div className="mx-auto mb-5 max-w-3xl"><Tabs label="Settings" value={tab} onChange={setTab} items={[{ value: "service", label: "Service settings" }, { value: "account", label: "My account" }]} /></div>
      {tab === "account" ? <SettingsPage staff /> : (
        <div className="mx-auto max-w-3xl">
          <PageHeader eyebrow={admin ? "Changes are written to the audit log" : "Only an administrator can change these"} title="Service settings" />
          {f && (
            <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); if (admin) save.mutate(); }}>
              <Card as="div"><CardTitle eyebrow="Shown in the app and the portal">Phone support</CardTitle>
                <fieldset disabled={!admin} className="grid gap-4 p-5 sm:grid-cols-2">
                  <Field label="Support phone" optional hint="Empty: no call button is shown.">{(ids) => <Input ids={ids} type="tel" value={f.support_phone} maxLength={40} onChange={(e) => setF({ ...f, support_phone: e.target.value })} />}</Field>
                  <Field label="Label of the call button" hint='For example "Call us". Say "24/7" only if that is true.'>{(ids) => <Input ids={ids} value={f.support_phone_label} maxLength={40} onChange={(e) => setF({ ...f, support_phone_label: e.target.value })} />}</Field>
                  <div className="sm:col-span-2"><Field label="Hours" optional>{(ids) => <Input ids={ids} value={f.support_hours_label} maxLength={120} placeholder="For example: Monday to Friday, 8 AM to 6 PM Eastern" onChange={(e) => setF({ ...f, support_hours_label: e.target.value })} />}</Field></div>
                </fieldset>
              </Card>
              <Card as="div"><CardTitle>Requests</CardTitle>
                <fieldset disabled={!admin} className="grid gap-4 p-5">
                  <div className="max-w-xs"><Field label="Close a resolved request after (days)" hint="If the client does not answer.">{(ids) => <Input ids={ids} type="number" min={1} max={60} value={f.auto_close_days} onChange={(e) => setF({ ...f, auto_close_days: Number(e.target.value) })} />}</Field></div>
                  <Field label="Reply template for suspicious-email reports" hint="Staff can put this text into the chat with one click and then finish it.">{(ids) => <Textarea ids={ids} value={f.security_reply_template} maxLength={2000} onChange={(e) => setF({ ...f, security_reply_template: e.target.value })} />}</Field>
                  <Field label="Extra line in invitation emails" optional>{(ids) => <Input ids={ids} value={f.invitation_note} maxLength={500} onChange={(e) => setF({ ...f, invitation_note: e.target.value })} />}</Field>
                </fieldset>
              </Card>
              <Card as="div"><CardTitle eyebrow="Shown on the News screen, one per week">Security tips</CardTitle>
                <fieldset disabled={!admin} className="grid gap-4 p-5">
                  <Field label="Tips, one per line" hint="General advice only, up to 240 characters each. An empty list hides the tip.">
                    {(ids) => <Textarea ids={ids} value={f.security_tips.join("\n")} className="!min-h-44" onChange={(e) => setF({ ...f, security_tips: e.target.value.split("\n").map((x) => x.slice(0, 240)).slice(0, 60) })} />}
                  </Field>
                </fieldset>
              </Card>
              <Card className="p-5"><h2 className="text-[19px] font-semibold">How long data is kept</h2>
                <p className="mt-1 text-muted">Attachments {f.retention.attachments_months} months, audit log {f.retention.audit_months} months, one-time codes 10 minutes. These defaults wait for the client's approval.</p>
                <div className="mt-3 flex flex-wrap gap-2"><Chip>Attachments: {f.retention.attachments_months} months</Chip><Chip>Audit log: {f.retention.audit_months} months</Chip></div>
              </Card>
              <FormError error={save.error} />
              {admin && <div className="flex justify-end"><Button type="submit" variant="navy" loading={save.isPending}>Save changes</Button></div>}
            </form>
          )}
        </div>
      )}
    </>
  );
}
