// Security center: advisories, "Report a suspicious email", and (next release) the security
// status and short lessons. Status numbers only ever come from a connected monitoring provider.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, GraduationCap, HardDriveDownload, MailWarning, Paperclip, Phone, ShieldCheck, Users } from "lucide-react";
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ACCEPT, UploadList, useUploads } from "@/components/requests";
import { Button, Card, CardTitle, Chip, CountUp, cx, EmptyState, ErrorState, Field, FormError, Input, PageHeader, QueryState, Reveal, SampleBadge,
  Skeleton, Textarea, Toggle, type Tone } from "@/components/ui";
import { ApiError, get, post, type Advisory, type TicketDetail } from "@/lib/api";
import { date, dateTime, smart } from "@/lib/format";
import { useSession } from "@/lib/session";
import { t } from "@/lib/strings";

const SEVERITY: Record<string, { tone: Tone; label: string }> = {
  urgent: { tone: "red", label: "Urgent" }, important: { tone: "amber", label: "Important" }, info: { tone: "blue", label: "For your information" },
};
type Status = { updated_at?: string; is_demo?: boolean; score?: number; label?: string; action?: string; mfa_users?: number; total_users?: number;
  devices_up_to_date_percent?: number; last_backup_test_at?: string; last_backup_test_passed?: boolean };
type Lessons = { items: { id: string; title: string; summary?: string; minutes?: number; steps: string[]; due_at?: string | null; completed_at?: string | null }[]; due: number };

function ScoreRing({ score }: { score: number }) {
  const r = 52, c = 2 * Math.PI * r;
  const color = score >= 85 ? "#1f9d6b" : score >= 65 ? "#d4883a" : "#c0392b";
  return (
    <div className="relative size-36 shrink-0" role="img" aria-label={`Security status ${score} out of 100`}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="#eef1f7" strokeWidth="11" />
        <motion.circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="11" strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - score / 100) }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div><p className="font-display text-[38px] font-bold leading-none text-navy"><CountUp value={score} /></p><p className="text-[12px] text-muted">out of 100</p></div>
      </div>
    </div>
  );
}

export function SecurityPage() {
  const { feature, can } = useSession();
  const showStatus = feature("security_score") || feature("backup_status");
  const advisories = useQuery({ queryKey: ["advisories"], queryFn: () => get<Advisory[]>("/advisories") });
  const status = useQuery({ queryKey: ["security-status"], queryFn: () => get<Status>("/security-status"), enabled: showStatus, retry: false });
  const lessons = useQuery({ queryKey: ["lessons"], queryFn: () => get<Lessons>("/lessons"), enabled: feature("lessons") });
  const s = status.data;
  return (
    <>
      <PageHeader eyebrow="Stay safe" title="Security center" subtitle="Advisories from your service desk, and a quick way to tell us about an email you do not trust."
        actions={<Link to="/security/report" className="btn-amber no-underline"><MailWarning className="size-4" aria-hidden />{t.reportSuspiciousEmail}</Link>} />

      {showStatus && s && (
        <Reveal className="mb-6">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-6">
              {feature("security_score") && s.score != null && <ScoreRing score={s.score} />}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className="eyebrow">Security status</p>{s.is_demo && <SampleBadge />}</div>
                {s.label && <h2 className="mt-1.5 text-[24px] font-bold">{s.label}</h2>}
                {s.action && <p className="mt-1 text-muted">{s.action}</p>}
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {s.mfa_users != null && s.total_users != null && <Fact icon={Users} value={`${s.mfa_users} of ${s.total_users}`} label="users with multi-factor sign-in" />}
                  {feature("backup_status") && s.devices_up_to_date_percent != null && <Fact icon={ShieldCheck} value={`${s.devices_up_to_date_percent}%`} label="of devices up to date" />}
                  {feature("backup_status") && s.last_backup_test_at && <Fact icon={HardDriveDownload} value={s.last_backup_test_passed ? "Passed" : "Did not pass"} label={`last backup test, ${date(s.last_backup_test_at)}`} good={!!s.last_backup_test_passed} />}
                </div>
                {s.updated_at && <p className="mt-3 text-[12.5px] text-muted">Updated {dateTime(s.updated_at)}</p>}
              </div>
            </div>
          </Card>
        </Reveal>
      )}
      {showStatus && status.isPending && <Skeleton className="mb-6 h-44 rounded-[14px]" />}

      <div className="grid items-start gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardTitle eyebrow="From your service desk">Advisories</CardTitle>
          <div className="mt-3">
            <QueryState query={advisories} empty={<EmptyState icon={ShieldCheck} title="No advisories right now" text="When there is something you should know, such as a wave of fake emails, it appears here." />}>
              {(items) => (
                <ul className="divide-y divide-ice">
                  {items.map((a) => (
                    <li key={a.id}>
                      <Link to={`/security/advisories/${a.id}`} className="block px-5 py-4 no-underline transition-colors hover:bg-ice/70">
                        <div className="flex flex-wrap items-center gap-2">
                          <Chip tone={SEVERITY[a.severity].tone}>{SEVERITY[a.severity].label}</Chip>
                          {!a.read && <Chip tone="navy">New</Chip>}
                          <span className="text-[13px] text-muted">{smart(a.publish_at)}</span>
                        </div>
                        <p className="mt-1.5 font-display text-[17px] font-bold leading-snug text-navy">{a.title}</p>
                        {a.summary && <p className="text-muted">{a.summary}</p>}
                        {can("advisory.read_counts") && a.audience_count != null && (
                          <p className="mt-1.5 text-[13px] text-muted">Read by {a.read_count ?? 0} of {a.audience_count} people in your organization</p>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </QueryState>
          </div>
        </Card>

        <div className="grid gap-6">
          <Card className="overflow-hidden">
            <div className="bg-rose/70 p-5">
              <MailWarning className="size-8 text-brick" aria-hidden />
              <h2 className="mt-2 text-[19px] font-semibold">Not sure about an email?</h2>
              <p className="mt-1 text-midnight/80">Do not click, do not reply. Tell us and we check it for you.</p>
              <Link to="/security/report" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-brick px-4 font-semibold text-white no-underline hover:brightness-110">{t.reportSuspiciousEmail}</Link>
            </div>
          </Card>
          {feature("lessons") && lessons.data && <LessonsCard lessons={lessons.data} />}
        </div>
      </div>
    </>
  );
}

function Fact({ icon: Icon, value, label, good = true }: { icon: typeof Users; value: string; label: string; good?: boolean }) {
  return (
    <div className="rounded-xl bg-ice p-3.5">
      <Icon className={cx("size-5", good ? "text-success" : "text-brick")} aria-hidden />
      <p className="mt-1.5 font-display text-[20px] font-bold leading-tight text-navy">{value}</p>
      <p className="text-[13px] text-muted">{label}</p>
    </div>
  );
}

function LessonsCard({ lessons }: { lessons: Lessons }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const done = useMutation({ mutationFn: (id: string) => post(`/lessons/${id}/complete`), onSuccess: () => { toast.success("Lesson completed. Well done."); qc.invalidateQueries({ queryKey: ["lessons"] }); } });
  return (
    <Card>
      <CardTitle eyebrow="Three minutes each" action={lessons.due > 0 ? <Chip tone="amber">{lessons.due} to do</Chip> : <Chip tone="green">All done</Chip>}>Security lessons</CardTitle>
      {lessons.items.length === 0 ? <EmptyState icon={GraduationCap} title="No lessons yet" /> : (
        <ul className="mt-3 divide-y divide-ice">
          {lessons.items.map((l) => (
            <li key={l.id} className="px-5 py-3.5">
              <button type="button" className="flex w-full items-center gap-3 text-left" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>
                <span className={cx("grid size-9 shrink-0 place-items-center rounded-full", l.completed_at ? "bg-mint text-forest" : "bg-sky text-navy")}>{l.completed_at ? <CheckCircle2 className="size-5" /> : <GraduationCap className="size-5" />}</span>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{l.title}</span><span className="block text-[13px] text-muted">{l.minutes} min{l.completed_at ? ` · Completed ${date(l.completed_at)}` : l.due_at ? ` · Due ${date(l.due_at)}` : ""}</span></span>
              </button>
              {open === l.id && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="overflow-hidden">
                  {l.summary && <p className="mt-3 text-muted">{l.summary}</p>}
                  <ol className="mt-2 list-decimal space-y-1.5 pl-5">{l.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                  {!l.completed_at && <Button className="mt-3" size="sm" variant="success" loading={done.isPending} onClick={() => done.mutate(l.id)}>I have read this</Button>}
                </motion.div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function AdvisoryPage() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["advisory", id], queryFn: async () => { const a = await get<Advisory>(`/advisories/${id}`); qc.invalidateQueries({ queryKey: ["advisories"] }); qc.invalidateQueries({ queryKey: ["home"] }); return a; } });
  if (q.isPending) return <Skeleton className="h-80 rounded-[14px]" />;
  if (!q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  const a = q.data;
  return (
    <article className="mx-auto max-w-3xl">
      <Link to="/security" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold no-underline hover:underline"><ArrowLeft className="size-4" />Security center</Link>
      <Card className="overflow-hidden">
        <div className={cx("h-1.5", a.severity === "urgent" ? "bg-brick" : a.severity === "important" ? "bg-warning" : "bg-navy")} />
        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2"><Chip tone={SEVERITY[a.severity].tone}>{SEVERITY[a.severity].label}</Chip><span className="text-[13px] text-muted">{dateTime(a.publish_at)}</span></div>
          <h1 className="mt-3 text-[28px] font-bold leading-tight">{a.title}</h1>
          {a.summary && <p className="mt-2 text-[17px] text-muted">{a.summary}</p>}
          <div className="mt-5 space-y-3 whitespace-pre-wrap text-[16px] leading-relaxed">{a.body}</div>
          <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-ice pt-5">
            <Link to="/security/report" className="btn-amber no-underline">{t.reportSuspiciousEmail}</Link>
            <Link to="/requests/new" className="font-semibold">{t.talkToAPerson}</Link>
          </div>
        </div>
      </Card>
    </article>
  );
}

type Report = { ticket: TicketDetail; urgent: boolean; call_now: boolean; message: string; call_message?: string | null };

export function ReportEmailPage() {
  const { me } = useSession();
  const qc = useQueryClient();
  const [sender, setSender] = useState("");
  const [subject, setSubject] = useState("");
  const [clicked, setClicked] = useState(false);
  const [entered, setEntered] = useState(false);
  const [notes, setNotes] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const uploads = useUploads();
  const send = useMutation({
    mutationFn: () => post<Report>("/security-reports", { sender: sender.trim(), subject: subject.trim(), clicked_link: clicked, entered_password: entered, notes: notes.trim(), attachment_ids: uploads.ids }),
    onSuccess: () => { for (const key of ["tickets", "home"]) qc.invalidateQueries({ queryKey: [key] }); },
  });
  const done = send.data;
  if (done) {
    const phone = me?.support.phone;
    return (
      <div className="mx-auto max-w-xl">
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="card p-8 text-center">
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 16, delay: 0.1 }} className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-mint text-success"><CheckCircle2 className="size-9" /></motion.div>
          <h1 className="text-[28px] font-bold">{t.goodCatch}</h1>
          <p className="mt-2 text-[16px] text-muted">Do not reply or open attachments. We will tell you what we find.</p>
          {done.call_now && (
            <div className="mt-5 rounded-xl border border-brick/30 bg-rose p-4 text-left" role="alert">
              <p className="font-semibold text-crimson">{done.call_message}</p>
              {phone ? <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-brick px-4 font-semibold text-white no-underline"><Phone className="size-4" />{me?.support.phone_label} {phone}</a>
                : <p className="mt-2 text-[14px] text-midnight/80">Use the phone number your service desk gave you.</p>}
            </div>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to={`/requests/${done.ticket.id}`} className="btn-amber no-underline">Follow request #{done.ticket.number}</Link>
            <Link to="/security" className="inline-flex min-h-11 items-center px-3 font-semibold">Back to Security center</Link>
          </div>
        </motion.div>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-2xl">
      <Link to="/security" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold no-underline hover:underline"><ArrowLeft className="size-4" />Security center</Link>
      <PageHeader eyebrow="Security" title={t.reportSuspiciousEmail} subtitle="Tell us what you can. Every field is optional, and it is fine to be unsure." />
      <Card as="div">
        <form className="space-y-5 p-5 sm:p-6" onSubmit={(e) => { e.preventDefault(); if (!uploads.busy) send.mutate(); }}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Who sent it?" optional>{(ids) => <Input ids={ids} value={sender} maxLength={200} placeholder="The sender's address or name" onChange={(e) => setSender(e.target.value)} />}</Field>
            <Field label="Subject of the email" optional>{(ids) => <Input ids={ids} value={subject} maxLength={300} onChange={(e) => setSubject(e.target.value)} />}</Field>
          </div>
          <label className="flex cursor-pointer items-center gap-3.5 rounded-xl border border-powder p-4"><Toggle checked={clicked} onChange={setClicked} label="I clicked a link or opened an attachment" /><span className="font-semibold">I clicked a link or opened an attachment</span></label>
          <label className={cx("flex cursor-pointer items-center gap-3.5 rounded-xl border p-4 transition", entered ? "border-brick bg-rose" : "border-powder")}>
            <Toggle checked={entered} onChange={setEntered} label="I entered my password" />
            <span><span className="block font-semibold">I entered my password</span>{entered && <span className="block text-[13px] font-medium text-crimson">We treat this as urgent. After you send this, please call the service desk.</span>}</span>
          </label>
          <div>
            <p className="mb-2 text-[13px] font-semibold">Screenshot of the email <span className="font-normal text-muted">(optional)</span></p>
            <input ref={fileRef} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} aria-label="Add a photo, a video, a voice note or a PDF" onChange={(e) => { if (e.target.files) uploads.add(e.target.files); e.target.value = ""; }} />
            <Button variant="outline" icon={Paperclip} onClick={() => fileRef.current?.click()}>Add a screenshot</Button>
            <div className="mt-2"><UploadList files={uploads.files} onRemove={uploads.remove} /></div>
          </div>
          <Field label="Anything else?" optional>{(ids) => <Textarea ids={ids} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} className="!min-h-20" />}</Field>
          <p className="text-[13px] text-muted">{t.noPatientData}</p>
          <FormError error={send.error instanceof ApiError ? send.error : null} />
          <div className="flex justify-end"><Button type="submit" variant="amber" arrow loading={send.isPending} disabled={uploads.busy}>Send report</Button></div>
        </form>
      </Card>
    </div>
  );
}
