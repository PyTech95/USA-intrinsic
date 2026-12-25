// Approvals: a manager or executive says yes or no, once.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, KeyRound, Laptop, UserMinus, UserPlus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button, Card, Chip, EmptyState, Field, FormError, Modal, PageHeader, QueryState, Reveal, StatusChip, Tabs, Textarea } from "@/components/ui";
import { ApiError, get, post, type Approval, type Page } from "@/lib/api";
import { date, smart } from "@/lib/format";
import { usePollInterval } from "@/lib/live";
import { t } from "@/lib/strings";

const TYPE_ICON: Record<string, typeof UserPlus> = { new_employee: UserPlus, leaver: UserMinus, software: KeyRound, hardware: Laptop, access: KeyRound };
const PAYLOAD_LABELS: Record<string, string> = {
  job_title: "Job title", department: "Department", start_date: "Start date", manager_name: "Manager", device_needed: "Device needed",
  licenses: "Licenses", access_needed: "Access needed", notes: "Notes", last_day: "Last day", last_time: "Time", forward_email_to: "Forward email to",
  device_return: "Device return", details: "Details",
};

function payloadRows(a: Approval): [string, string][] {
  const p = (a.payload ?? {}) as Record<string, unknown>;
  return Object.entries(PAYLOAD_LABELS).flatMap(([key, label]) => {
    const raw = p[key];
    const value = Array.isArray(raw) ? raw.join(", ") : typeof raw === "string" ? raw : "";
    if (!value) return [];
    return [[label, /^\d{4}-\d{2}-\d{2}$/.test(value) ? date(value + "T12:00:00Z") : value] as [string, string]];
  });
}

export function ApprovalCard({ approval, compact }: { approval: Approval; compact?: boolean }) {
  const qc = useQueryClient();
  const [declining, setDeclining] = useState(false);
  const [comment, setComment] = useState("");
  const Icon = TYPE_ICON[approval.type] ?? CheckSquare;
  const decide = useMutation({
    mutationFn: (approve: boolean) => post<Approval>(`/approvals/${approval.id}/decide`, { approve, comment: approve ? null : comment.trim() || null }),
    onSuccess: (_, approve) => {
      toast.success(approve ? "Approved. The service desk can start now." : "Declined. The requester has been told.");
      setDeclining(false);
      for (const key of ["approvals", "home", "me", "tickets"]) qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => { if (!declining) toast.error(e instanceof ApiError ? e.message : "Please try again."); qc.invalidateQueries({ queryKey: ["approvals"] }); },
  });
  const rows = compact ? [] : payloadRows(approval);
  return (
    <Card as="article" className="p-5">
      <div className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-peach/60 text-umber"><Icon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="amber">{approval.type_label}</Chip>
            {approval.status !== "waiting" && <StatusChip status={approval.status} label={approval.status === "approved" ? "Approved" : "Declined"} />}
          </div>
          <h3 className="mt-1.5 text-[17px] font-semibold leading-snug">{approval.title}</h3>
          {approval.summary && <p className="text-muted">{approval.summary}</p>}
          <p className="mt-1 text-[13px] text-muted">
            Asked by {approval.requested_by.name} · {smart(approval.created_at)}
            {approval.ticket_id && approval.ticket_number && <> · <Link to={`/requests/${approval.ticket_id}`} className="underline">Request #{approval.ticket_number}</Link></>}
          </p>
          {rows.length > 0 && (
            <dl className="mt-3 grid gap-x-6 gap-y-1.5 rounded-xl bg-ice p-3.5 text-[14px] sm:grid-cols-2">
              {rows.map(([label, value]) => <div key={label} className="flex gap-2"><dt className="shrink-0 text-muted">{label}:</dt><dd className="font-medium">{value}</dd></div>)}
            </dl>
          )}
          {approval.status !== "waiting" && (
            <p className="mt-2 text-[14px] text-muted">
              {approval.status === "approved" ? "Approved" : "Declined"} by {approval.decided_by?.name ?? "a manager"} on {date(approval.decided_at)}
              {approval.comment ? `: ${approval.comment}` : "."}
            </p>
          )}
          {approval.can_decide && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="success" loading={decide.isPending && decide.variables === true} onClick={() => decide.mutate(true)}>{t.approve}</Button>
              <Button variant="quiet" onClick={() => setDeclining(true)}>{t.decline}</Button>
            </div>
          )}
        </div>
      </div>
      <Modal open={declining} onClose={() => setDeclining(false)} title={`${t.decline} this request?`} description="The decision is final. The person who asked is told right away.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); decide.mutate(false); }}>
          <Field label="Reason" optional hint="The requester sees this note.">{(ids) => <Textarea ids={ids} value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} className="!min-h-24" />}</Field>
          <FormError error={decide.error} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeclining(false)}>{t.cancel}</Button>
            <Button type="submit" variant="danger" loading={decide.isPending}>{t.decline}</Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}

export function ApprovalsPage() {
  const [tab, setTab] = useState<"waiting" | "decided">("waiting");
  const poll = usePollInterval(20_000);
  const q = useQuery({ queryKey: ["approvals", tab], queryFn: () => get<Page<Approval>>("/approvals", { status: tab, limit: 50 }), refetchInterval: poll });
  return (
    <>
      <PageHeader eyebrow="Decisions" title={t.nav.approvals} subtitle="Requests that need a yes or a no before the service desk starts. Each decision is final and is recorded." />
      <div className="mb-5"><Tabs label="Approvals" value={tab} onChange={setTab} items={[{ value: "waiting", label: "Waiting" }, { value: "decided", label: "Decided" }]} /></div>
      <QueryState query={q} isEmpty={(d) => d.items.length === 0}
        empty={<Card><EmptyState icon={CheckSquare} title={tab === "waiting" ? "Nothing is waiting for you" : "No decisions yet"} text={tab === "waiting" ? "When someone asks for software, equipment, access, a new employee or a leaver, it appears here." : "Approved and declined requests are listed here."} /></Card>}>
        {(data) => <div className="grid gap-4">{data.items.map((a, i) => <Reveal key={a.id} delay={Math.min(i, 6) * 0.04}><ApprovalCard approval={a} /></Reveal>)}</div>}
      </QueryState>
    </>
  );
}
