// Staff console: the queue, the chat inbox, security reports, and one request with everything
// the service desk does on it. For Intrinsic Technology Group staff only.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2, Check, Fingerprint, GitMerge, Lock, Mail, MessagesSquare, Phone, Plus, Search, ShieldAlert, UserCheck } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AttachmentTile, Chat, Stars, Timeline } from "@/components/requests";
import { Avatar, Button, Card, CardTitle, Chip, cx, EmptyState, ErrorState, Field, FormError, Input, Modal, PageHeader, QueryState, Select, Skeleton,
  StatusChip, Textarea, Toggle, UrgentChip } from "@/components/ui";
import { ApiError, get, patch, post, type Page, type Ticket, type TicketDetail, type User } from "@/lib/api";
import { ago, dateTime, smart } from "@/lib/format";
import { useLive, usePollInterval, type LiveEvent } from "@/lib/live";
import { useSession } from "@/lib/session";

const failed = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Please try again.");
export type Org = { id: string; name: string; slug?: string; status?: string; is_demo?: boolean; users?: number; time_zone: string; locations: { id: string; name: string; address?: string | null; phone?: string | null }[];
  features: Record<string, boolean>; allowed_email_domains: string[]; entra_tenant_ids: string[]; account_manager_id?: string | null; require_second_factor: boolean; approver_ids?: string[] };
export const useOrgs = () => useQuery({ queryKey: ["staff-orgs"], queryFn: () => get<{ items: Org[] }>("/staff/orgs"), staleTime: 60_000 });
export const useTeam = () => useQuery({ queryKey: ["staff-team"], queryFn: () => get<{ items: { id: string; name: string; role: string }[] }>("/staff/team"), staleTime: 60_000 });
const CATEGORIES: [string, string][] = [["email", "Email"], ["computer", "Computer"], ["network", "Network"], ["access", "Access"], ["printer", "Printer"], ["other", "Other"],
  ["security", "Security"], ["service_request", "New service"], ["onboarding", "New employee"], ["offboarding", "Leaver"], ["visit", "On-site visit"]];
const STATUSES: [string, string][] = [["received", "Received"], ["assigned", "Assigned"], ["in_progress", "In progress"], ["waiting_on_client", "Waiting for the client"], ["resolved", "Resolved"], ["closed", "Closed"], ["cancelled", "Cancelled"]];

// ----------------------------------------------------------------------------------- rows
export function QueueRow({ ticket }: { ticket: Ticket }) {
  return (
    <Link to={`/staff/requests/${ticket.id}`} className="flex items-center gap-4 px-5 py-3.5 no-underline transition-colors hover:bg-ice/70">
      <span className={cx("h-10 w-1 shrink-0 rounded-full", ticket.urgent ? "bg-warning" : "bg-transparent")} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-semibold text-midnight">
          <span className="shrink-0 font-mono text-[13px] text-muted">#{ticket.number}</span><span className="truncate">{ticket.subject}</span>
          {!!ticket.unread && <span className="grid min-w-5 shrink-0 place-items-center rounded-full bg-brick px-1.5 text-[11px] font-bold leading-5 text-white" aria-label={`${ticket.unread} unread messages`}>{ticket.unread}</span>}
        </p>
        <p className="truncate text-[13px] text-muted">
          <Building2 className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />{ticket.org_name}{ticket.location_name ? `, ${ticket.location_name}` : ""} · {ticket.requester.name} · {ticket.category_label} · {smart(ticket.created_at)} ({ago(ticket.created_at)})
        </p>
      </div>
      <div className="hidden shrink-0 items-center gap-2 text-[13px] md:flex">
        {ticket.assignee ? <><Avatar name={ticket.assignee.name} size="sm" /><span className="max-w-28 truncate">{ticket.assignee.name}</span></> : <span className="text-muted">Unassigned</span>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
        {ticket.urgent && <UrgentChip />}
        {ticket.approval?.status === "waiting" ? <Chip tone="amber">Waiting for approval</Chip> : <StatusChip status={ticket.status} label={ticket.status_label === "Waiting for you" ? "Waiting for the client" : ticket.status_label} />}
      </div>
    </Link>
  );
}

// ---------------------------------------------------------------------------------- queue
export function QueuePage({ security = false }: { security?: boolean }) {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const needle = useDeferredValue(q.trim());
  const [creating, setCreating] = useState(false);
  const orgs = useOrgs();
  const team = useTeam();
  const poll = usePollInterval(15_000);
  const f = { status: params.get("status") ?? "open", urgent: params.get("urgent") ?? "", org_id: params.get("org_id") ?? "", assignee: params.get("assignee") ?? "", category: security ? "security" : params.get("category") ?? "" };
  const set = (key: string, value: string) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next, { replace: true }); };
  const counts = useQuery({ queryKey: ["queue-counts"], queryFn: () => get<Record<string, number>>("/staff/queue/counts"), refetchInterval: poll });
  const query = { ...f, urgent: f.urgent || undefined, q: needle, limit: 50 };
  const [extra, setExtra] = useState<Ticket[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["queue", query], refetchInterval: poll,
    queryFn: async () => { const page = await get<Page<Ticket>>("/staff/queue", query); setExtra([]); setCursor(page.next_cursor ?? null); return page; } });
  const more = useMutation({ mutationFn: () => get<Page<Ticket>>("/staff/queue", { ...query, cursor }), onSuccess: (page) => { setExtra((all) => [...all, ...page.items]); setCursor(page.next_cursor ?? null); } });
  const c = counts.data;
  const quick: [string, string, number | undefined, () => void, boolean][] = [
    ["Open", "open", c?.open, () => setParams({}, { replace: true }), f.status === "open" && !f.urgent && !f.assignee],
    ["Urgent", "urgent", c?.urgent, () => setParams({ urgent: "true" }, { replace: true }), f.urgent === "true"],
    ["Unassigned", "none", c?.unassigned, () => setParams({ assignee: "none" }, { replace: true }), f.assignee === "none"],
    ["Mine", "me", c?.mine, () => setParams({ assignee: "me" }, { replace: true }), f.assignee === "me"],
    ["Waiting for approval", "wa", c?.waiting_approval, () => setParams({ status: "waiting_approval" }, { replace: true }), f.status === "waiting_approval"],
  ];
  return (
    <>
      <PageHeader eyebrow="Service desk" title={security ? "Security reports" : "Queue"} subtitle={security ? "Suspicious emails reported by clients. Reports where a password was entered are urgent." : "All requests, urgent ones first."}
        actions={!security && <Button variant="amber" icon={Plus} onClick={() => setCreating(true)}>New request for a client</Button>} />
      {!security && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Quick filters">
          {quick.map(([label, key, n, go, on]) => (
            <button key={key} type="button" aria-pressed={on} onClick={go} className={cx("flex min-h-11 items-center gap-2 rounded-xl border px-4 font-semibold transition", on ? "border-navy bg-navy text-white" : "border-powder bg-white hover:border-navy")}>
              {label}<span className={cx("rounded-full px-2 text-[12px]", on ? "bg-white/20" : key === "urgent" && n ? "bg-peach text-umber" : "bg-ice text-muted")}>{n ?? "–"}</span>
            </button>
          ))}
        </div>
      )}
      <Card>
        <div className="grid gap-3 border-b border-ice p-4 sm:grid-cols-2 xl:grid-cols-5">
          <label className="relative xl:col-span-1"><span className="sr-only">Search by number or subject</span><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Number or subject" className="!py-2 pl-9" /></label>
          <label><span className="sr-only">Status</span><Select value={f.status} onChange={(e) => set("status", e.target.value === "open" ? "" : e.target.value)} className="!py-2">
            <option value="open">Open</option><option value="waiting_approval">Waiting for approval</option>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}<option value="all">All</option></Select></label>
          <label><span className="sr-only">Organization</span><Select value={f.org_id} onChange={(e) => set("org_id", e.target.value)} className="!py-2"><option value="">All organizations</option>{orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></label>
          <label><span className="sr-only">Assignee</span><Select value={f.assignee} onChange={(e) => set("assignee", e.target.value)} className="!py-2"><option value="">Anyone</option><option value="me">Me</option><option value="none">Unassigned</option>{team.data?.items.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></label>
          {!security && <label><span className="sr-only">Category</span><Select value={f.category} onChange={(e) => set("category", e.target.value)} className="!py-2"><option value="">All categories</option>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></label>}
        </div>
        <QueryState query={list} isEmpty={(d) => d.items.length === 0} empty={<EmptyState icon={security ? ShieldAlert : Check} title={security ? "No security reports" : "Nothing in this view"} text="New requests appear here right away." />}>
          {(d) => (
            <div className="divide-y divide-ice">
              {[...d.items, ...extra].map((tk) => <QueueRow key={tk.id} ticket={tk} />)}
              {cursor && <div className="p-4 text-center"><Button variant="outline" loading={more.isPending} onClick={() => more.mutate()}>Show more</Button></div>}
            </div>
          )}
        </QueryState>
      </Card>
      <NewForClient open={creating} onClose={() => setCreating(false)} orgs={orgs.data?.items ?? []} />
    </>
  );
}

function NewForClient({ open, onClose, orgs }: { open: boolean; onClose: () => void; orgs: Org[] }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [f, setF] = useState({ org_id: "", requester_id: "", category: "other", subject: "", description: "", urgent: false });
  const users = useQuery({ queryKey: ["staff-users", "client", f.org_id], queryFn: () => get<User[]>("/staff/users", { org_id: f.org_id, kind: "client" }), enabled: !!f.org_id });
  const create = useMutation({ mutationFn: () => post<TicketDetail>("/staff/tickets", { ...f, subject: f.subject.trim() || null }),
    onSuccess: (tk) => { toast.success(`Request #${tk.number} was created.`); qc.invalidateQueries({ queryKey: ["queue"] }); onClose(); navigate(`/staff/requests/${tk.id}`); } });
  const ok = f.org_id && f.requester_id && f.description.trim().length >= 3;
  return (
    <Modal open={open} onClose={onClose} wide title="New request for a client" description="For a request that arrived by phone or email. The client sees it as their own request.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) create.mutate(); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Organization">{(ids) => <Select ids={ids} value={f.org_id} onChange={(e) => setF({ ...f, org_id: e.target.value, requester_id: "" })}><option value="">Choose</option>{orgs.filter((o) => o.status !== "disabled").map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select>}</Field>
          <Field label="Person">{(ids) => <Select ids={ids} value={f.requester_id} disabled={!f.org_id} onChange={(e) => setF({ ...f, requester_id: e.target.value })}><option value="">Choose</option>{users.data?.filter((u) => u.status !== "disabled").map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role_label})</option>)}</Select>}</Field>
          <Field label="Category">{(ids) => <Select ids={ids} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
          <Field label="Subject" optional hint="Empty: taken from the first sentence.">{(ids) => <Input ids={ids} value={f.subject} maxLength={160} onChange={(e) => setF({ ...f, subject: e.target.value })} />}</Field>
        </div>
        <Field label="What is happening?">{(ids) => <Textarea ids={ids} value={f.description} maxLength={5000} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        <label className="flex items-center gap-3 font-semibold"><Toggle checked={f.urgent} onChange={(urgent) => setF({ ...f, urgent })} label="Urgent" />Urgent: their work has stopped</label>
        <FormError error={create.error} />
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" variant="navy" loading={create.isPending} disabled={!ok}>Create request</Button></div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------- inbox
export function InboxPage() {
  const poll = usePollInterval(15_000);
  const q = useQuery({ queryKey: ["inbox"], queryFn: () => get<Ticket[]>("/staff/inbox"), refetchInterval: poll });
  return (
    <>
      <PageHeader eyebrow="Service desk" title="Chat inbox" subtitle="Conversations with client messages you have not read yet: your own requests and unassigned ones." />
      <Card>
        <QueryState query={q} empty={<EmptyState icon={MessagesSquare} title="You are up to date" text="New client messages appear here, with a sound and a notification." />}>
          {(items) => <div className="divide-y divide-ice">{items.map((tk) => <QueueRow key={tk.id} ticket={tk} />)}</div>}
        </QueryState>
      </Card>
    </>
  );
}

// --------------------------------------------------------------------------------- detail
export function StaffRequestPage() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const { me } = useSession();
  const poll = usePollInterval();
  const team = useTeam();
  const q = useQuery({ queryKey: ["ticket", id], queryFn: () => get<TicketDetail>(`/tickets/${id}`), refetchInterval: poll });
  const settings = useQuery({ queryKey: ["staff-settings"], queryFn: () => get<{ security_reply_template: string }>("/staff/settings"), staleTime: 5 * 60_000 });
  const [status, setStatus] = useState("");
  const [line, setLine] = useState("");
  const [note, setNote] = useState("");
  const [merging, setMerging] = useState(false);
  const [seed, setSeed] = useState({ text: "", n: 0 });
  const tk = q.data;
  useEffect(() => { if (tk) setStatus(tk.status); }, [tk?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = (ticket: TicketDetail) => { qc.setQueryData(["ticket", id], ticket); for (const key of ["queue", "queue-counts", "inbox"]) qc.invalidateQueries({ queryKey: [key] }); };
  const change = useMutation({ mutationFn: (body: Record<string, unknown>) => patch<TicketDetail>(`/staff/tickets/${id}`, body), onSuccess: done, onError: failed });
  const assignMe = useMutation({ mutationFn: () => post<TicketDetail>(`/staff/tickets/${id}/assign-me`), onSuccess: (t) => { done(t); toast.success("This request is yours."); }, onError: failed });
  const addNote = useMutation({ mutationFn: () => post<TicketDetail>(`/staff/tickets/${id}/notes`, { text: note.trim() }), onSuccess: (t) => { done(t); setNote(""); }, onError: failed });

  if (q.isPending) return <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]"><Skeleton className="h-[520px] rounded-[14px]" /><Skeleton className="h-[520px] rounded-[14px]" /></div>;
  if (!tk) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  const waiting = tk.approval?.status === "waiting";
  const closed = ["closed", "cancelled"].includes(tk.status);
  const details = (tk.details ?? {}) as Record<string, unknown>;
  const notes = (tk.events ?? []).filter((e) => e.type === "note" && e.visibility === "staff");
  const history = (tk.events ?? []).filter((e) => !(e.type === "note" && e.visibility === "staff"));
  const insertTemplate = () => setSeed((v) => ({ text: settings.data?.security_reply_template ?? "", n: v.n + 1 }));
  return (
    <>
      <Link to="/staff" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold no-underline hover:underline"><ArrowLeft className="size-4" />Queue</Link>
      <PageHeader eyebrow={`Request #${tk.number} · ${tk.category_label}`} title={tk.subject}
        subtitle={<span className="flex flex-wrap items-center gap-2">{tk.urgent && <UrgentChip />}{waiting ? <Chip tone="amber">Waiting for the client's approval</Chip> : <StatusChip status={tk.status} label={tk.status_label === "Waiting for you" ? "Waiting for the client" : tk.status_label} />}<span>Created {dateTime(tk.created_at)} · via {tk.source === "staff" ? "staff" : tk.source === "portal" ? "the portal" : "the app"}</span></span>}
        actions={<>
          {tk.assignee?.id !== me?.user.id && !waiting && !closed && <Button variant="amber" icon={UserCheck} loading={assignMe.isPending} onClick={() => assignMe.mutate()}>Assign to me</Button>}
          <Button variant="outline" icon={GitMerge} onClick={() => setMerging(true)} disabled={!!tk.merged_into}>Combine duplicate</Button>
        </>} />
      {waiting && <p className="mb-5 rounded-[14px] border border-deepamber/30 bg-peach/45 px-5 py-4 font-medium text-umber">This request waits for the client's own approval. Work starts after a yes; until then it cannot be assigned or started.</p>}
      {tk.merged_into && <p className="mb-5 rounded-[14px] bg-sky/60 px-5 py-4 font-medium text-navy">Combined with request #{tk.merged_into}.</p>}

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_1.1fr]">
        <div className="grid gap-6">
          <Card className="p-5">
            <div className="flex flex-wrap items-start gap-4">
              <Avatar name={tk.requester.name} size="lg" tone="ice" />
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-semibold">{tk.requester.name}</p>
                <p className="flex items-center gap-1.5 text-muted"><Building2 className="size-4" aria-hidden />{tk.org_name}{tk.location_name ? `, ${tk.location_name}` : ""}</p>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
                  {tk.requester_email && <a href={`mailto:${tk.requester_email}`} className="inline-flex items-center gap-1.5"><Mail className="size-4" aria-hidden />{tk.requester_email}</a>}
                  {tk.requester_phone && <a href={`tel:${tk.requester_phone}`} className="inline-flex items-center gap-1.5"><Phone className="size-4" aria-hidden />{tk.requester_phone}</a>}
                </div>
                {tk.callback && <p className="mt-2 rounded-lg bg-peach/50 px-3 py-2 text-[14px] font-semibold text-umber">Call back: {String((tk.callback as { phone?: string }).phone)}{(tk.callback as { when?: string }).when ? `, ${(tk.callback as { when?: string }).when}` : ""}</p>}
              </div>
              <IdentityCheck userId={tk.requester.id} ticketId={tk.id} />
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="mb-4 text-[19px] font-semibold">Work on this request</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Assigned to">{(ids) => (
                <Select ids={ids} value={tk.assignee?.id ?? ""} disabled={waiting || change.isPending} onChange={(e) => change.mutate(e.target.value ? { assignee_id: e.target.value } : { unassign: true })}>
                  <option value="">Unassigned</option>{team.data?.items.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </Select>)}</Field>
              <Field label="Category">{(ids) => <Select ids={ids} value={tk.category} disabled={change.isPending} onChange={(e) => change.mutate({ category: e.target.value })}>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
            </div>
            <label className="mt-4 flex items-center gap-3 font-semibold"><Toggle checked={!!tk.urgent} disabled={change.isPending} onChange={(urgent) => change.mutate({ urgent, priority: urgent ? "high" : "normal" })} label="Urgent" />Urgent</label>
            <form className="mt-5 grid gap-4 border-t border-ice pt-5 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); change.mutate({ status, note: line.trim() || undefined }, { onSuccess: () => { setLine(""); toast.success("The client has been told."); } }); }}>
              <Field label="Status">{(ids) => <Select ids={ids} value={status} disabled={waiting} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
              <Field label="Line for the client" optional>{(ids) => <Input ids={ids} value={line} maxLength={200} placeholder="For example: Replacing the toner" onChange={(e) => setLine(e.target.value)} />}</Field>
              <Button type="submit" variant="navy" loading={change.isPending} disabled={waiting || (status === tk.status && !line.trim())}>Update</Button>
            </form>
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-[19px] font-semibold">What the client wrote</h2>
            <p className="whitespace-pre-wrap break-words">{tk.description}</p>
            {tk.category === "security" && (
              <dl className="mt-4 grid gap-2 rounded-xl bg-rose/60 p-4 text-[14px] sm:grid-cols-2">
                <div><dt className="text-muted">From</dt><dd className="font-semibold">{String(details.sender || "Not given")}</dd></div>
                <div><dt className="text-muted">Subject</dt><dd className="font-semibold">{String(details.subject || "Not given")}</dd></div>
                <div><dt className="text-muted">Clicked a link</dt><dd className="font-semibold">{details.clicked_link ? "Yes" : "No"}</dd></div>
                <div><dt className="text-muted">Entered a password</dt><dd className={cx("font-semibold", !!details.entered_password && "text-crimson")}>{details.entered_password ? "Yes: reset the password and sign-ins now" : "No"}</dd></div>
              </dl>
            )}
            {tk.device && <p className="mt-3 text-[14px]"><span className="text-muted">Device: </span><span className="font-semibold">{tk.device.label}{tk.device.os ? ` (${tk.device.os})` : ""}</span> <Chip>{tk.device.source === "on_file" ? "On file" : "Typed by the user"}</Chip></p>}
            {!!tk.attachments?.length && <div className="mt-4 flex flex-wrap gap-2">{tk.attachments.map((a) => <AttachmentTile key={a.id} att={a} />)}</div>}
            {tk.csat && <p className="mt-4 flex items-center gap-2 border-t border-ice pt-4 text-[14px]"><span className="text-muted">Rating:</span><Stars value={tk.csat.score} size="sm" />{tk.csat.comment && <span>"{tk.csat.comment}"</span>}</p>}
          </Card>

          <Card className="border-warning/40 bg-[#fffaf3] p-5">
            <h2 className="mb-1 flex items-center gap-2 text-[19px] font-semibold"><Lock className="size-4 text-umber" aria-hidden />Internal notes</h2>
            <p className="mb-3 text-[13px] text-muted">Only staff can read these. They are never sent to the client.</p>
            {notes.length > 0 && <ul className="mb-4 space-y-3">{notes.map((n) => <li key={n.id} className="rounded-lg bg-white p-3 text-[14px] shadow-sm"><p className="whitespace-pre-wrap">{n.text}</p><p className="mt-1 text-[12px] text-muted">{n.actor?.name} · {dateTime(n.created_at)}</p></li>)}</ul>}
            <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) addNote.mutate(); }}>
              <div className="flex-1"><Field label="Add a note">{(ids) => <Textarea ids={ids} value={note} maxLength={4000} onChange={(e) => setNote(e.target.value)} className="!min-h-16" />}</Field></div>
              <Button type="submit" variant="outline" loading={addNote.isPending} disabled={!note.trim()}>Save note</Button>
            </form>
          </Card>

          <Card className="p-5"><h2 className="mb-4 text-[19px] font-semibold">What the client sees</h2><Timeline steps={tk.timeline ?? []} /></Card>
          <Card className="p-5">
            <h2 className="mb-3 text-[19px] font-semibold">History</h2>
            <ul className="space-y-2 text-[14px]">
              {history.map((e) => <li key={e.id} className="flex gap-3"><span className="w-36 shrink-0 text-muted">{dateTime(e.created_at)}</span><span>{describe(e)}{e.actor ? <span className="text-muted"> · {e.actor.name}</span> : null}</span></li>)}
            </ul>
          </Card>
        </div>

        <Card className="flex h-[min(76dvh,720px)] min-h-[460px] flex-col overflow-hidden xl:sticky xl:top-20">
          <CardTitle eyebrow={`With ${tk.requester.name}`} action={tk.category === "security" && !closed ? <Button variant="outline" size="sm" onClick={insertTemplate}>Use the reply template</Button> : undefined}>Chat</CardTitle>
          <div className="mt-3 min-h-0 flex-1 border-t border-ice"><Chat ticketId={tk.id} closed={closed} orgId={tk.org_id} placeholder="Reply to the client" seed={seed} /></div>
        </Card>
      </div>
      <MergeModal open={merging} onClose={() => setMerging(false)} ticket={tk} />
    </>
  );
}

function describe(e: NonNullable<TicketDetail["events"]>[number]): string {
  const d = (e.data ?? {}) as Record<string, string>;
  if (e.type === "created") return `Created (${d.source ?? "app"})`;
  if (e.type === "assigned") return d.assignee_id ? "Assigned" : "Unassigned";
  if (e.type === "status") return d.approval ? e.text ?? "Approved" : `Status: ${d.from ?? ""} → ${d.to ?? ""}${e.text ? ` · "${e.text}"` : ""}`;
  if (e.type === "reopened") return "Reopened by the client: still not working";
  if (e.type === "csat") return `Rated ${d.score} of 5`;
  return e.text ?? e.type;
}

function MergeModal({ open, onClose, ticket }: { open: boolean; onClose: () => void; ticket: TicketDetail }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const others = useQuery({ queryKey: ["queue", "merge", ticket.org_id], queryFn: () => get<Page<Ticket>>("/staff/queue", { org_id: ticket.org_id, status: "open", limit: 100 }), enabled: open });
  const [into, setInto] = useState("");
  const merge = useMutation({ mutationFn: () => post<TicketDetail>(`/staff/tickets/${ticket.id}/merge`, { into_id: into }),
    onSuccess: (main) => { toast.success(`Combined with request #${main.number}.`); qc.invalidateQueries({ queryKey: ["queue"] }); onClose(); navigate(`/staff/requests/${main.id}`); } });
  const options = others.data?.items.filter((o) => o.id !== ticket.id) ?? [];
  return (
    <Modal open={open} onClose={onClose} title="Combine with another request" description={`Request #${ticket.number} is closed and its messages and files move to the request you choose. The client is told.`}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (into) merge.mutate(); }}>
        <Field label={`Open requests of ${ticket.org_name}`}>{(ids) => <Select ids={ids} value={into} onChange={(e) => setInto(e.target.value)}><option value="">Choose the request to keep</option>{options.map((o) => <option key={o.id} value={o.id}>#{o.number} {o.subject} ({o.requester.name})</option>)}</Select>}</Field>
        <FormError error={merge.error} />
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" variant="navy" loading={merge.isPending} disabled={!into}>Combine</Button></div>
      </form>
    </Modal>
  );
}

/** Caller identity check: ask the person on the phone to confirm in their own app. */
function IdentityCheck({ userId, ticketId }: { userId: string; ticketId: string }) {
  const [checkId, setCheckId] = useState<string | null>(null);
  const start = useMutation({ mutationFn: () => post<{ id: string }>(`/staff/users/${userId}/verify-identity`, undefined, { ticket_id: ticketId }), onSuccess: (r) => setCheckId(r.id), onError: failed });
  const status = useQuery({ queryKey: ["verification", checkId], queryFn: () => get<{ status: string; device?: string }>(`/staff/verifications/${checkId}`), enabled: !!checkId,
    refetchInterval: (query) => (query.state.data?.status === "waiting" || !query.state.data ? 3000 : false) });
  const refetch = status.refetch;
  useLive(useCallback((e: LiveEvent) => { if (e.type === "verification.answered" && e.id === checkId) void refetch(); }, [checkId, refetch]));
  const s = status.data?.status;
  return (
    <div className="text-right">
      <Button variant="outline" size="sm" icon={Fingerprint} loading={start.isPending} onClick={() => start.mutate()}>{checkId ? "Ask again" : "Check identity"}</Button>
      {checkId && (
        <p className="mt-2 text-[13px] font-semibold" aria-live="polite">
          {s === "confirmed" ? <span className="text-forest">Confirmed on {status.data?.device || "their device"}</span>
            : s === "denied" ? <span className="text-crimson">They answered: this is not me</span>
            : s === "expired" ? <span className="text-muted">No answer in 5 minutes</span>
            : <span className="text-umber">Waiting for their answer…</span>}
        </p>
      )}
    </div>
  );
}
