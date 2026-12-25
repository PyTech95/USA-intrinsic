// Requests: the list, "Get help now" and the other request forms, and one request with its chat.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Briefcase, CalendarClock, CheckCircle2, HelpCircle, KeyRound, Laptop, LifeBuoy, Mail, Monitor, Paperclip, Phone, Printer,
  ThumbsUp, UserMinus, UserPlus, Wifi } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useRef, useState, type ComponentType, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ACCEPT, AttachmentTile, Chat, Stars, Timeline, UploadList, useUploads } from "@/components/requests";
import { Button, Card, CardTitle, Chip, cx, EmptyState, ErrorState, Field, FormError, Input, ListSkeleton, Modal, PageHeader, QueryState, Select,
  Skeleton, StatusChip, Tabs, Textarea, Toggle, UrgentChip } from "@/components/ui";
import { ApiError, get, post, type CatalogItem, type Page, type Ticket, type TicketDetail } from "@/lib/api";
import { captureScreen, inDesktopApp } from "@/lib/desktop";
import { dateTime } from "@/lib/format";
import { usePollInterval } from "@/lib/live";
import { useSession } from "@/lib/session";
import { t } from "@/lib/strings";
import { RequestRow } from "./home";

// ------------------------------------------------------------------------------------ list
export function RequestsPage() {
  const { can, office } = useSession();
  const [tab, setTab] = useState<"open" | "closed">("open");
  const [mine, setMine] = useState(false);
  const [extra, setExtra] = useState<Ticket[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const lead = can("ticket.org");
  const poll = usePollInterval(20_000);
  const q = useQuery({
    queryKey: ["tickets", tab, mine, office],
    queryFn: async () => { const page = await get<Page<Ticket>>("/tickets", { status: tab, mine: mine || undefined, location_id: office, limit: 25 }); setExtra([]); setCursor(page.next_cursor ?? null); return page; },
    refetchInterval: poll,
  });
  const more = useMutation({
    mutationFn: () => get<Page<Ticket>>("/tickets", { status: tab, mine: mine || undefined, location_id: office, limit: 25, cursor }),
    onSuccess: (page) => { setExtra((all) => [...all, ...page.items]); setCursor(page.next_cursor ?? null); },
  });
  return (
    <>
      <PageHeader eyebrow="Service desk" title={t.nav.requests} subtitle={lead ? "Every request of your organization, with its status and chat." : "Your requests, with their status and chat."}
        actions={<Link to="/requests/new" className="btn-amber no-underline"><LifeBuoy className="size-4" aria-hidden />{t.getHelpNow}</Link>} />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Requests" value={tab} onChange={setTab} items={[{ value: "open", label: "Open" }, { value: "closed", label: "Closed" }]} />
        {lead && (
          <label className="flex items-center gap-2.5 text-[14px] font-semibold"><Toggle checked={mine} onChange={setMine} label="Only my own requests" />Only my own requests</label>
        )}
      </div>
      <Card>
        <QueryState query={q} isEmpty={(d) => d.items.length === 0}
          empty={<EmptyState icon={LifeBuoy} title={tab === "open" ? "No open requests" : "No closed requests yet"} text={tab === "open" ? "When something is not working, send a request and follow it here." : "Finished requests are kept here."}
            action={tab === "open" ? <Link to="/requests/new" className="btn-amber no-underline">{t.getHelpNow}</Link> : undefined} />}>
          {(d) => (
            <div className="divide-y divide-ice">
              {[...d.items, ...extra].map((tk) => <RequestRow key={tk.id} ticket={tk} showRequester={lead} />)}
              {cursor && <div className="p-4 text-center"><Button variant="outline" loading={more.isPending} onClick={() => more.mutate()}>Show more</Button></div>}
            </div>
          )}
        </QueryState>
      </Card>
    </>
  );
}

// ----------------------------------------------------------------------------- new request
type Kind = "help" | "purchase" | "new-employee" | "leaver" | "visit" | "service";
const CATEGORY_ICON: Record<string, ComponentType<{ className?: string }>> = { email: Mail, computer: Monitor, network: Wifi, access: KeyRound, printer: Printer, other: HelpCircle };

export function NewRequestPage() {
  const { can, feature } = useSession();
  const [params, setParams] = useSearchParams();
  const kinds: { value: Kind; label: string; text: string; icon: ComponentType<{ className?: string }>; show: boolean }[] = [
    { value: "help", label: "Something is not working", text: "Email, computer, network, printer", icon: LifeBuoy, show: true },
    { value: "purchase", label: "Software, equipment or access", text: "A manager approves it first", icon: Laptop, show: true },
    { value: "new-employee", label: "New employee", text: "Accounts and a device, ready on day one", icon: UserPlus, show: can("onboarding.request") },
    { value: "leaver", label: "Leaver", text: "Close accounts, collect devices", icon: UserMinus, show: can("onboarding.request") },
    { value: "visit", label: "Book a visit", text: "A technician comes to your office", icon: CalendarClock, show: feature("book_visit") },
    { value: "service", label: "New service or quote", text: "Goes to your account manager", icon: Briefcase, show: can("catalog.request") },
  ].filter((k) => k.show) as never;
  const wanted = (params.get("type") ?? "help") as Kind;
  const kind = kinds.some((k) => k.value === wanted) ? wanted : "help";
  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/requests" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold no-underline hover:underline"><ArrowLeft className="size-4" />{t.nav.requests}</Link>
      <PageHeader eyebrow="New request" title={kind === "help" ? t.getHelpNow : kinds.find((k) => k.value === kind)!.label} subtitle={kind === "help" ? "Tell us what is happening. You get an answer in the chat of your request." : undefined} />
      <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="What do you need?">
        {kinds.map((k) => (
          <button key={k.value} type="button" role="radio" aria-checked={kind === k.value} onClick={() => setParams(k.value === "help" ? {} : { type: k.value }, { replace: true })}
            className={cx("flex min-h-[74px] items-center gap-3 rounded-[14px] border bg-white p-3 text-left transition", kind === k.value ? "border-navy ring-2 ring-navy/20 shadow-(--shadow-card)" : "border-powder hover:border-midblue/60")}>
            <span className={cx("grid size-10 shrink-0 place-items-center rounded-xl", kind === k.value ? "bg-navy text-white" : "bg-ice text-navy")}><k.icon className="size-5" /></span>
            <span className="min-w-0"><span className="block text-[14px] font-semibold leading-tight text-midnight">{k.label}</span><span className="hidden text-[12.5px] leading-tight text-muted sm:block">{k.text}</span></span>
          </button>
        ))}
      </div>
      <motion.div key={kind} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
        {kind === "help" && <HelpForm />}
        {kind === "purchase" && <PurchaseForm />}
        {kind === "new-employee" && <NewEmployeeForm />}
        {kind === "leaver" && <LeaverForm />}
        {kind === "visit" && <VisitForm />}
        {kind === "service" && <ServiceForm />}
      </motion.div>
    </div>
  );
}

function useCreate<T>(path: string | ((body: T) => string), done = "We have your request.") {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (body: T) => post<TicketDetail>(typeof path === "string" ? path : path(body), body),
    onSuccess: (ticket) => {
      toast.success(ticket.approval?.status === "waiting" ? "Sent. A manager approves it before work starts." : done);
      for (const key of ["tickets", "home", "approvals", "dashboard"]) qc.invalidateQueries({ queryKey: [key] });
      navigate(`/requests/${ticket.id}`, { replace: true });
    },
  });
}

function OfficeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { me } = useSession();
  const all = me?.org?.locations ?? [];
  const mine = me?.user.role === "employee" || me?.user.scope === "locations" ? all.filter((o) => me.user.location_ids?.includes(o.id)) : all;
  if (mine.length < 2) return null;
  return <Field label="Office">{(ids) => <Select ids={ids} value={value} onChange={(e) => onChange(e.target.value)}><option value="">My usual office</option>{mine.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select>}</Field>;
}

const PrivacyNote = () => <p className="text-[13px] text-muted">{t.noPatientData}</p>;
const FormCard = ({ children, onSubmit }: { children: ReactNode; onSubmit: (e: FormEvent) => void }) => <Card as="div"><form className="space-y-5 p-5 sm:p-6" onSubmit={onSubmit} noValidate>{children}</form></Card>;

function HelpForm() {
  const { feature, me } = useSession();
  const [params] = useSearchParams();
  const [category, setCategory] = useState("email");
  const [description, setDescription] = useState(() => sessionStorage.getItem("draft:new-request") ?? "");
  const [urgent, setUrgent] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  const [deviceLabel, setDeviceLabel] = useState("");
  const [office, setOffice] = useState("");
  const [callback, setCallback] = useState(false);
  const [phone, setPhone] = useState(me?.user.phone ?? "");
  const [when, setWhen] = useState("");
  const [tried, setTried] = useState(false);
  const ref = useRef(`web-${crypto.randomUUID?.() ?? Date.now()}`);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploads = useUploads();
  const devices = useQuery({ queryKey: ["my-devices"], queryFn: () => get<{ items: { id: string; label: string; os?: string | null }[] }>("/tickets/devices") });
  const create = useCreate<Record<string, unknown>>("/tickets");
  // Desktop app only: the window steps aside for a moment and the picture is added like any other file.
  const [capturing, setCapturing] = useState(false);
  const screenshot = async () => {
    setCapturing(true);
    try { const file = await captureScreen(); if (file) uploads.add([file]); else toast.error("The picture of the screen could not be taken. You can add a file instead."); }
    finally { setCapturing(false); }
  };
  const short = description.trim().length < 3;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (short || uploads.busy) return;
    create.mutate({
      category, description: description.trim(), urgent, attachment_ids: uploads.ids, client_ref: ref.current, location_id: office || null,
      device_asset_id: deviceId && deviceId !== "other" ? deviceId : null, device_label: deviceId === "other" || !devices.data?.items.length ? deviceLabel.trim() || null : null,
      callback_phone: callback && phone.trim() ? phone.trim() : null, callback_when: callback ? when.trim() || null : null, about_article: params.get("article"),
    }, { onSuccess: () => sessionStorage.removeItem("draft:new-request") });
  };
  return (
    <FormCard onSubmit={submit}>
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold">What is it about?</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup">
          {Object.entries(t.categories).map(([value, label]) => {
            const Icon = CATEGORY_ICON[value];
            return (
              <button key={value} type="button" role="radio" aria-checked={category === value} onClick={() => setCategory(value)}
                className={cx("flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition", category === value ? "border-navy bg-sky/50 ring-1 ring-navy" : "border-powder hover:border-midblue/60")}>
                <Icon className={cx("size-5 shrink-0", category === value ? "text-navy" : "text-muted")} />
                <span><span className="block text-[14px] font-semibold leading-tight">{label}</span><span className="block text-[12px] leading-tight text-muted">{t.categoryHints[value]}</span></span>
              </button>
            );
          })}
        </div>
      </fieldset>
      <Field label="What is happening?" error={tried && short ? "Please describe the problem in a few words." : null} hint="The first sentence becomes the title of your request.">
        {(ids) => <Textarea ids={ids} value={description} maxLength={5000} required placeholder="For example: Outlook closes when I open an attachment. It started this morning."
          onChange={(e) => { setDescription(e.target.value); sessionStorage.setItem("draft:new-request", e.target.value); }} />}
      </Field>
      <PrivacyNote />
      <label className={cx("flex cursor-pointer items-center gap-3.5 rounded-xl border p-4 transition", urgent ? "border-deepamber bg-peach/45" : "border-powder")}>
        <Toggle checked={urgent} onChange={setUrgent} label={t.workStopped} />
        <span><span className="block font-semibold">{t.workStopped}</span><span className="block text-[13px] text-muted">We treat the request as urgent.</span></span>
      </label>
      <div className="grid gap-5 sm:grid-cols-2">
        {devices.data?.items.length ? (
          <Field label="Device" optional>
            {(ids) => (
              <Select ids={ids} value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                <option value="">Not about a device</option>
                {devices.data!.items.map((d) => <option key={d.id} value={d.id}>{d.label}{d.os ? ` (${d.os})` : ""}, on file</option>)}
                <option value="other">Another device</option>
              </Select>
            )}
          </Field>
        ) : <Field label="Device" optional hint="For example the name on the sticker, or 'front desk PC'.">{(ids) => <Input ids={ids} value={deviceLabel} maxLength={80} onChange={(e) => setDeviceLabel(e.target.value)} />}</Field>}
        {deviceId === "other" && <Field label="Which device?">{(ids) => <Input ids={ids} value={deviceLabel} maxLength={80} onChange={(e) => setDeviceLabel(e.target.value)} />}</Field>}
        <OfficeField value={office} onChange={setOffice} />
      </div>
      <div>
        <p className="mb-2 text-[13px] font-semibold">Photo, video or voice note <span className="font-normal text-muted">(optional)</span></p>
        <input ref={fileRef} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} aria-label="Add a photo, a video, a voice note or a PDF" onChange={(e) => { if (e.target.files) uploads.add(e.target.files); e.target.value = ""; }} />
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) uploads.add(e.dataTransfer.files); }}
          className="mb-2 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-powder bg-ice/60 p-4">
          <Button variant="outline" icon={Paperclip} onClick={() => fileRef.current?.click()}>Add a file</Button>
          {inDesktopApp() && <Button variant="outline" icon={Monitor} loading={capturing} onClick={() => void screenshot()}>Add a picture of my screen</Button>}
          <p className="text-[13px] text-muted">A screenshot helps a lot. Photos up to 10 MB, videos up to 60 seconds, voice notes up to 5 minutes, PDF up to 25 MB.</p>
        </div>
        <UploadList files={uploads.files} onRemove={uploads.remove} />
      </div>
      {feature("call_me_back") && (
        <div className="rounded-xl border border-powder p-4">
          <label className="flex cursor-pointer items-center gap-3.5"><Toggle checked={callback} onChange={setCallback} label="Call me back" /><span className="flex items-center gap-2 font-semibold"><Phone className="size-4 text-muted" />Call me back</span></label>
          {callback && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Phone number">{(ids) => <Input ids={ids} type="tel" autoComplete="tel" value={phone} maxLength={40} onChange={(e) => setPhone(e.target.value)} />}</Field>
              <Field label="Best time" optional>{(ids) => <Input ids={ids} value={when} maxLength={80} placeholder="For example: after 2 PM" onChange={(e) => setWhen(e.target.value)} />}</Field>
            </div>
          )}
        </div>
      )}
      <FormError error={create.error} />
      <div className="flex flex-wrap items-center justify-end gap-3">
        {uploads.busy && <span className="text-[13px] text-muted">Waiting for the upload to finish…</span>}
        <Button type="submit" variant="amber" arrow loading={create.isPending} disabled={uploads.busy}>{t.sendRequest}</Button>
      </div>
    </FormCard>
  );
}

function PurchaseForm() {
  const { can } = useSession();
  const [type, setType] = useState("software");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [office, setOffice] = useState("");
  const create = useCreate<Record<string, unknown>>("/approvals/requests");
  return (
    <FormCard onSubmit={(e) => { e.preventDefault(); if (title.trim().length >= 3) create.mutate({ type, title: title.trim(), details: details.trim(), location_id: office || null }); }}>
      {!can("approval.decide") && <p className="rounded-lg bg-sky/50 px-3.5 py-2.5 text-[14px] text-navy">A manager of your organization approves this before the service desk starts.</p>}
      <Field label="What do you need?">{(ids) => <Select ids={ids} value={type} onChange={(e) => setType(e.target.value)}><option value="software">Software</option><option value="hardware">Equipment</option><option value="access">Access to a folder or a system</option></Select>}</Field>
      <Field label="Name" hint="For example: PDF editor, second monitor, access to the Finance folder.">{(ids) => <Input ids={ids} value={title} maxLength={160} required onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label="Why do you need it?" optional>{(ids) => <Textarea ids={ids} value={details} maxLength={2000} onChange={(e) => setDetails(e.target.value)} className="!min-h-24" />}</Field>
      <OfficeField value={office} onChange={setOffice} />
      <FormError error={create.error} />
      <div className="flex justify-end"><Button type="submit" variant="amber" arrow loading={create.isPending} disabled={title.trim().length < 3}>{t.sendRequest}</Button></div>
    </FormCard>
  );
}

const LICENSES = ["Microsoft 365", "Adobe Acrobat", "Teams Phone"];

function NewEmployeeForm() {
  const [f, setF] = useState({ name: "", job_title: "", department: "", start_date: "", manager_name: "", device_needed: "Laptop", access_needed: "", notes: "" });
  const [licenses, setLicenses] = useState<string[]>(["Microsoft 365"]);
  const [office, setOffice] = useState("");
  const create = useCreate<Record<string, unknown>>("/onboarding/new-employee", "Sent. We will have everything ready for the first day.");
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [key]: e.target.value }));
  const ok = f.name.trim().length >= 2 && !!f.start_date;
  return (
    <FormCard onSubmit={(e) => { e.preventDefault(); if (ok) create.mutate({ ...f, licenses, location_id: office || null }); }}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Full name">{(ids) => <Input ids={ids} value={f.name} maxLength={120} required onChange={set("name")} />}</Field>
        <Field label="Start date">{(ids) => <Input ids={ids} type="date" value={f.start_date} required onChange={set("start_date")} />}</Field>
        <Field label="Job title" optional>{(ids) => <Input ids={ids} value={f.job_title} maxLength={120} onChange={set("job_title")} />}</Field>
        <Field label="Department" optional>{(ids) => <Input ids={ids} value={f.department} maxLength={120} onChange={set("department")} />}</Field>
        <Field label="Manager" optional>{(ids) => <Input ids={ids} value={f.manager_name} maxLength={120} onChange={set("manager_name")} />}</Field>
        <Field label="Device needed">{(ids) => <Select ids={ids} value={f.device_needed} onChange={set("device_needed")}><option>Laptop</option><option>Desktop</option><option>No new device</option></Select>}</Field>
        <OfficeField value={office} onChange={setOffice} />
      </div>
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold">Licenses</legend>
        <div className="flex flex-wrap gap-2">
          {LICENSES.map((name) => {
            const on = licenses.includes(name);
            return <button key={name} type="button" aria-pressed={on} onClick={() => setLicenses((all) => (on ? all.filter((x) => x !== name) : [...all, name]))}
              className={cx("min-h-10 rounded-full border px-4 text-[14px] font-semibold transition", on ? "border-navy bg-navy text-white" : "border-powder bg-white text-midnight hover:border-navy")}>{name}</button>;
          })}
        </div>
      </fieldset>
      <Field label="Access needed" optional hint="Folders, systems or groups.">{(ids) => <Input ids={ids} value={f.access_needed} maxLength={500} onChange={set("access_needed")} />}</Field>
      <Field label="Notes" optional>{(ids) => <Textarea ids={ids} value={f.notes} maxLength={2000} onChange={set("notes")} className="!min-h-20" />}</Field>
      <PrivacyNote />
      <FormError error={create.error} />
      <div className="flex justify-end"><Button type="submit" variant="amber" arrow loading={create.isPending} disabled={!ok}>{t.sendRequest}</Button></div>
    </FormCard>
  );
}

function LeaverForm() {
  const [f, setF] = useState({ name: "", last_day: "", last_time: "", forward_email_to: "", device_return: "", notes: "" });
  const [office, setOffice] = useState("");
  const create = useCreate<Record<string, unknown>>("/onboarding/leaver", "Sent. We will close the accounts on the last day.");
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [key]: e.target.value }));
  const ok = f.name.trim().length >= 2 && !!f.last_day;
  return (
    <FormCard onSubmit={(e) => { e.preventDefault(); if (ok) create.mutate({ ...f, forward_email_to: f.forward_email_to.trim() || null, location_id: office || null }); }}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Full name">{(ids) => <Input ids={ids} value={f.name} maxLength={120} required onChange={set("name")} />}</Field>
        <Field label="Last day">{(ids) => <Input ids={ids} type="date" value={f.last_day} required onChange={set("last_day")} />}</Field>
        <Field label="Time access should end" optional>{(ids) => <Input ids={ids} value={f.last_time} maxLength={40} placeholder="For example: 5:00 PM" onChange={set("last_time")} />}</Field>
        <Field label="Forward email to" optional>{(ids) => <Input ids={ids} type="email" value={f.forward_email_to} onChange={set("forward_email_to")} />}</Field>
        <OfficeField value={office} onChange={setOffice} />
      </div>
      <Field label="Devices to return" optional>{(ids) => <Input ids={ids} value={f.device_return} maxLength={300} placeholder="For example: laptop and badge to the front desk" onChange={set("device_return")} />}</Field>
      <Field label="Notes" optional>{(ids) => <Textarea ids={ids} value={f.notes} maxLength={2000} onChange={set("notes")} className="!min-h-20" />}</Field>
      <PrivacyNote />
      <FormError error={create.error} />
      <div className="flex justify-end"><Button type="submit" variant="amber" arrow loading={create.isPending} disabled={!ok}>{t.sendRequest}</Button></div>
    </FormCard>
  );
}

function VisitForm() {
  const [day, setDay] = useState("");
  const [window_, setWindow] = useState("Morning, 9 AM to 12 PM");
  const [notes, setNotes] = useState("");
  const [office, setOffice] = useState("");
  const create = useCreate<Record<string, unknown>>("/visits", "Sent. We will confirm the day and time in the chat.");
  return (
    <FormCard onSubmit={(e) => { e.preventDefault(); if (day) create.mutate({ preferred_date: day, time_window: window_, notes: notes.trim(), location_id: office || null }); }}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Preferred date">{(ids) => <Input ids={ids} type="date" value={day} min={new Date().toISOString().slice(0, 10)} required onChange={(e) => setDay(e.target.value)} />}</Field>
        <Field label="Time window">{(ids) => <Select ids={ids} value={window_} onChange={(e) => setWindow(e.target.value)}><option>Morning, 9 AM to 12 PM</option><option>Afternoon, 12 PM to 5 PM</option><option>Any time during office hours</option></Select>}</Field>
        <OfficeField value={office} onChange={setOffice} />
      </div>
      <Field label="What should we look at?" optional>{(ids) => <Textarea ids={ids} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} className="!min-h-24" />}</Field>
      <p className="text-[13px] text-muted">This is a request for a visit. The service desk confirms the day and time with you.</p>
      <FormError error={create.error} />
      <div className="flex justify-end"><Button type="submit" variant="amber" arrow loading={create.isPending} disabled={!day}>{t.sendRequest}</Button></div>
    </FormCard>
  );
}

function ServiceForm() {
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => get<CatalogItem[]>("/catalog") });
  const [item, setItem] = useState<CatalogItem | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [call, setCall] = useState(false);
  const [times, setTimes] = useState("");
  const [topic, setTopic] = useState("");
  const request = useCreate<Record<string, unknown>>(() => `/catalog/${item!.id}/request`, "Sent to your account manager.");
  const book = useCreate<Record<string, unknown>>("/catalog/book-call", "Sent. Your account manager will confirm a time.");
  const missing = (item?.form_fields ?? []).some((f) => f.required && !answers[f.key]?.trim());
  return (
    <div className="grid gap-4">
      <QueryState query={catalog} skeleton={<Card><ListSkeleton rows={3} /></Card>} isEmpty={(d) => d.length === 0} empty={<Card><EmptyState icon={Briefcase} title="No services are listed yet" text="You can still book a call with your account manager below." /></Card>}>
        {(items) => (
          <div className="grid gap-3 sm:grid-cols-2">
            {items.map((c) => (
              <button key={c.id} type="button" onClick={() => { setItem(c); setAnswers({}); setNotes(""); }} className="card p-5 text-left transition hover:-translate-y-0.5 hover:shadow-(--shadow-lift)">
                <h3 className="text-[17px] font-semibold">{c.title}</h3>
                {c.description && <p className="mt-1 text-muted">{c.description}</p>}
                <span className="mt-3 inline-block text-[14px] font-semibold text-navy underline">Ask for this</span>
              </button>
            ))}
          </div>
        )}
      </QueryState>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div><h3 className="text-[17px] font-semibold">Not sure what you need?</h3><p className="text-muted">Book a call with your account manager.</p></div>
        <Button variant="outline" icon={Phone} onClick={() => setCall(true)}>Book a call</Button>
      </Card>
      <Modal open={!!item} onClose={() => setItem(null)} title={item?.title ?? ""} description={item?.description || undefined} wide>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!missing) request.mutate({ answers, notes: notes.trim() }); }}>
          {(item?.form_fields ?? []).map((f) => (
            <Field key={f.key} label={f.label} optional={!f.required}>
              {(ids) => f.type === "textarea" ? <Textarea ids={ids} value={answers[f.key] ?? ""} onChange={(e) => setAnswers((a) => ({ ...a, [f.key]: e.target.value }))} className="!min-h-20" />
                : f.type === "select" ? <Select ids={ids} value={answers[f.key] ?? ""} onChange={(e) => setAnswers((a) => ({ ...a, [f.key]: e.target.value }))}><option value="">Choose</option>{(f.options ?? []).map((o) => <option key={o}>{o}</option>)}</Select>
                : <Input ids={ids} type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} value={answers[f.key] ?? ""} onChange={(e) => setAnswers((a) => ({ ...a, [f.key]: e.target.value }))} />}
            </Field>
          ))}
          <Field label="Anything else we should know?" optional>{(ids) => <Textarea ids={ids} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} className="!min-h-20" />}</Field>
          <FormError error={request.error} />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setItem(null)}>{t.cancel}</Button><Button type="submit" variant="amber" arrow loading={request.isPending} disabled={missing}>{t.sendRequest}</Button></div>
        </form>
      </Modal>
      <Modal open={call} onClose={() => setCall(false)} title="Book a call" description="Tell us when it suits you. Your account manager confirms a time.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (times.trim().length >= 3) book.mutate({ preferred_times: times.trim(), topic: topic.trim() }); }}>
          <Field label="When are you free?">{(ids) => <Input ids={ids} value={times} maxLength={300} placeholder="For example: Tuesday or Thursday afternoon" onChange={(e) => setTimes(e.target.value)} />}</Field>
          <Field label="Topic" optional>{(ids) => <Input ids={ids} value={topic} maxLength={300} onChange={(e) => setTopic(e.target.value)} />}</Field>
          <FormError error={book.error} />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setCall(false)}>{t.cancel}</Button><Button type="submit" variant="amber" loading={book.isPending} disabled={times.trim().length < 3}>{t.sendRequest}</Button></div>
        </form>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------------- detail
export function RequestPage() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const poll = usePollInterval();
  const q = useQuery({ queryKey: ["ticket", id], queryFn: () => get<TicketDetail>(`/tickets/${id}`), refetchInterval: poll });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const refresh = (ticket: TicketDetail) => { qc.setQueryData(["ticket", id], ticket); for (const key of ["tickets", "home", "dashboard"]) qc.invalidateQueries({ queryKey: [key] }); };
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Please try again.");
  const confirm = useMutation({ mutationFn: (works: boolean) => post<TicketDetail>(`/tickets/${id}/confirm`, { works }), onError: fail,
    onSuccess: (tk, works) => { refresh(tk); toast.success(works ? "Thank you. The request is closed." : "We reopened the request and told the service desk."); } });
  const rate = useMutation({ mutationFn: () => post<TicketDetail>(`/tickets/${id}/rating`, { score: rating, comment: comment.trim() || null }), onError: fail, onSuccess: (tk) => { refresh(tk); toast.success("Thank you for your rating."); } });
  const cancel = useMutation({ mutationFn: () => post<TicketDetail>(`/tickets/${id}/cancel`), onError: fail, onSuccess: (tk) => { refresh(tk); setConfirmCancel(false); toast.success("The request was cancelled."); } });
  const tk = q.data;
  const details = useMemo(() => (tk?.description ?? "").split("\n").filter(Boolean), [tk?.description]);

  if (q.isPending) return <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]"><Skeleton className="h-96 rounded-[14px]" /><Skeleton className="h-96 rounded-[14px]" /></div>;
  if (!tk) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /><div className="pb-6 text-center"><Link to="/requests" className="font-semibold">Back to {t.nav.requests}</Link></div></Card>;
  const waiting = tk.approval?.status === "waiting";
  return (
    <>
      <Link to="/requests" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold no-underline hover:underline"><ArrowLeft className="size-4" />{t.nav.requests}</Link>
      <PageHeader eyebrow={`Request #${tk.number}`} title={tk.subject}
        subtitle={<span className="flex flex-wrap items-center gap-2">{tk.urgent && <UrgentChip />}<StatusChip status={tk.status} label={tk.status_label} /><span>{tk.category_label} · {dateTime(tk.created_at)}{tk.location_name ? ` · ${tk.location_name}` : ""} · {tk.requester.name}</span></span>} />

      {waiting && <p className="mb-5 rounded-[14px] border border-deepamber/30 bg-peach/45 px-5 py-4 font-medium text-umber">This request waits for a manager's approval. The service desk starts after a yes.</p>}
      {tk.merged_into && <p className="mb-5 rounded-[14px] bg-sky/60 px-5 py-4 font-medium text-navy">This request was combined with request #{tk.merged_into}. We are working on both as one.</p>}

      {tk.can_confirm && (
        <motion.section initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="mb-6 rounded-[14px] border border-success/40 bg-mint p-5" aria-label="Please confirm">
          <div className="flex flex-wrap items-center gap-4">
            <CheckCircle2 className="size-9 shrink-0 text-success" aria-hidden />
            <div className="min-w-0 flex-1"><h2 className="text-[19px] font-semibold !text-forest">We marked this as resolved</h2><p className="text-midnight/80">Is everything working again?</p></div>
            <div className="flex flex-wrap gap-2">
              <Button variant="success" icon={ThumbsUp} loading={confirm.isPending && confirm.variables === true} onClick={() => confirm.mutate(true)}>{t.itWorksNow}</Button>
              <Button variant="outline" loading={confirm.isPending && confirm.variables === false} onClick={() => confirm.mutate(false)}>{t.stillNotWorking}</Button>
            </div>
          </div>
        </motion.section>
      )}
      {tk.can_rate && (
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card mb-6 p-5" aria-label={t.howDidWeDo}>
          <h2 className="text-[19px] font-semibold">{t.howDidWeDo}</h2>
          <div className="mt-3"><Stars value={rating} onChange={setRating} /></div>
          {rating > 0 && (
            <form className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); rate.mutate(); }}>
              <div className="flex-1"><Field label="Anything you want to add?" optional>{(ids) => <Input ids={ids} value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} />}</Field></div>
              <Button type="submit" variant="navy" loading={rate.isPending}>Send rating</Button>
            </form>
          )}
        </motion.section>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.15fr]">
        <div className="grid gap-6">
          <Card className="p-5"><h2 className="mb-4 text-[19px] font-semibold">Progress</h2><Timeline steps={tk.timeline ?? []} /></Card>
          <Card className="p-5">
            <h2 className="mb-3 text-[19px] font-semibold">Details</h2>
            <div className="space-y-1 whitespace-pre-wrap break-words text-midnight">{details.map((line, i) => <p key={i}>{line}</p>)}</div>
            <dl className="mt-4 grid gap-2 text-[14px]">
              {tk.device && <div className="flex flex-wrap items-center gap-2"><dt className="text-muted">Device:</dt><dd className="flex flex-wrap items-center gap-2 font-medium">{tk.device.label}{tk.device.os ? ` (${tk.device.os})` : ""}{tk.device.source === "on_file" && <Chip>On file</Chip>}</dd></div>}
              {tk.callback && <div className="flex gap-2"><dt className="text-muted">Call me back:</dt><dd className="font-medium">{String((tk.callback as { phone?: string }).phone ?? "")}{(tk.callback as { when?: string }).when ? `, ${(tk.callback as { when?: string }).when}` : ""}</dd></div>}
              {tk.csat && <div className="flex items-center gap-2"><dt className="text-muted">Your rating:</dt><dd><Stars value={tk.csat.score} size="sm" /></dd></div>}
            </dl>
            {!!tk.attachments?.length && <div className="mt-4 flex flex-wrap gap-2">{tk.attachments.map((a) => <AttachmentTile key={a.id} att={a} />)}</div>}
            {tk.can_cancel && <div className="mt-5 border-t border-ice pt-4"><Button variant="ghost" size="sm" onClick={() => setConfirmCancel(true)}>Cancel this request</Button></div>}
          </Card>
          {!!tk.events?.filter((e) => e.type === "note" || (e.type === "status" && e.text)).length && (
            <Card className="p-5">
              <h2 className="mb-3 text-[19px] font-semibold">Updates</h2>
              <ul className="space-y-3">
                {tk.events!.filter((e) => e.type === "note" || (e.type === "status" && e.text)).map((e) => (
                  <li key={e.id} className="text-[14px]"><span className="font-medium">{e.text}</span><span className="block text-[12.5px] text-muted">{dateTime(e.created_at)}{e.actor ? ` · ${e.actor.name}` : ""}</span></li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <Card className="flex h-[min(72dvh,640px)] min-h-[420px] flex-col overflow-hidden lg:sticky lg:top-20">
          <CardTitle eyebrow={tk.assignee ? `${tk.assignee.name}, ${tk.assignee.role_label ?? "Service Desk"}` : "Service desk"}>Chat</CardTitle>
          <div className="mt-3 min-h-0 flex-1 border-t border-ice"><Chat ticketId={tk.id} closed={["closed", "cancelled"].includes(tk.status)} /></div>
        </Card>
      </div>

      <Modal open={confirmCancel} onClose={() => setConfirmCancel(false)} title="Cancel this request?" description={`Request #${tk.number} will be closed without any work.`}>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setConfirmCancel(false)}>Keep it</Button><Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>Cancel the request</Button></div>
      </Modal>
    </>
  );
}

