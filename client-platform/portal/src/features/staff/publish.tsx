// Staff console: publishing. Notices, advisories, events, the knowledge base, documents, the
// service catalog and lessons. Each has a draft, a schedule, an audience and a phone preview.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, FileText, FileUp, Megaphone, Pencil, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Card, Chip, cx, EmptyState, Field, FormError, Input, Modal, PageHeader, QueryState, Select, Tabs, Toggle, type Tone } from "@/components/ui";
import { ApiError, del, get, post, put, upload } from "@/lib/api";
import { date, dateTime, dayLong, fileSize, time } from "@/lib/format";
import { useSession } from "@/lib/session";
import { AutoFields, clean, fromLocalInput, missing, toForm, toLocalInput, type FieldDef, type Values } from "./forms";
import { useOrgs, type Org } from "./queue";

const failed = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Please try again.");
type Audience = { all: boolean; org_ids: string[]; location_ids: string[] };
type Item = Values & { id: string; title: string; published?: boolean; publish_at?: string | null; audience?: Audience };
type Kind = "notices" | "advisories" | "events" | "kb" | "catalog" | "lessons";
type Config = { label: string; one: string; fields: FieldDef[]; scheduled?: boolean; audience?: boolean; cap: string; line: (i: Item) => string; empty: string };

const CONFIG: Record<Kind, Config> = {
  notices: { label: "Notices", one: "notice", scheduled: true, audience: true, cap: "staff.publish", empty: "Planned maintenance and other news for clients.",
    line: (i) => ({ maintenance: "Planned maintenance", outage: "Service interruption", general: "Notice" }[String(i.kind)] ?? "Notice"),
    fields: [{ key: "title", label: "Title", required: true, max: 160 }, { key: "kind", label: "Kind", type: "select", half: true, options: [["general", "Notice"], ["maintenance", "Planned maintenance"], ["outage", "Service interruption"]] },
      { key: "body", label: "Text", type: "textarea", max: 4000, rows: 5 }, { key: "starts_at", label: "Starts", type: "datetime", half: true, hint: "Optional, for maintenance." }, { key: "ends_at", label: "Ends", type: "datetime", half: true, hint: "The notice leaves Home after this time." }] },
  advisories: { label: "Advisories", one: "advisory", scheduled: true, audience: true, cap: "staff.publish", empty: "Security advisories. An urgent one reaches everyone by push and email.",
    line: (i) => `${{ urgent: "Urgent", important: "Important", info: "For your information" }[String(i.severity)]} · read by ${i.read_count ?? 0}`,
    fields: [{ key: "title", label: "Title", required: true, max: 160 }, { key: "severity", label: "How serious?", type: "select", half: true, options: [["info", "For your information"], ["important", "Important"], ["urgent", "Urgent: push and email to everyone"]] },
      { key: "summary", label: "One-line summary", max: 300 }, { key: "body", label: "What to do", type: "textarea", max: 8000, rows: 7 }] },
  events: { label: "Events", one: "event", scheduled: true, audience: true, cap: "staff.publish", empty: "Webinars and events clients can save a seat for.",
    line: (i) => `${dateTime(String(i.starts_at))} · ${i.registrations ?? 0} seats saved`,
    fields: [{ key: "title", label: "Title", required: true, max: 160 }, { key: "kind", label: "Kind", type: "select", half: true, options: [["webinar", "Webinar"], ["event", "Event"]] }, { key: "location", label: "Where", max: 200, half: true, placeholder: "Online, or an address" },
      { key: "starts_at", label: "Starts", type: "datetime", required: true, half: true }, { key: "ends_at", label: "Ends", type: "datetime", half: true }, { key: "description", label: "Description", type: "textarea", max: 4000, rows: 5 }] },
  kb: { label: "Knowledge base", one: "article", cap: "staff.kb", empty: "Short step-by-step guides. Clients search them before they ask.",
    line: (i) => `${i.category} · ${(i.steps as string[] | undefined)?.length ?? 0} steps · helped ${i.helpful_yes ?? 0}, did not help ${i.helpful_no ?? 0}`,
    fields: [{ key: "title", label: "Title", required: true, max: 160 }, { key: "category", label: "Topic", max: 60, half: true, placeholder: "Email, Network, Sign-in…" }, { key: "org_id", label: "For", type: "select", half: true, options: [["", "All clients"]] },
      { key: "steps", label: "Steps, one per line", type: "lines", rows: 6 }, { key: "body", label: "Extra text", type: "textarea", max: 8000, rows: 3 }, { key: "keywords", label: "Search words, comma separated", type: "tags" }, { key: "published", label: "Published", type: "toggle" }] },
  catalog: { label: "Service catalog", one: "service", cap: "staff.publish", empty: "Services managers and executives can ask a quote for.",
    line: (i) => `${i.active ? "Shown to clients" : "Hidden"} · ${((i.form_fields as unknown[]) ?? []).length} questions`,
    fields: [{ key: "title", label: "Title", required: true, max: 120 }, { key: "description", label: "Description", type: "textarea", max: 600, rows: 3 }, { key: "order", label: "Order in the list", type: "number", half: true }, { key: "active", label: "Shown to clients", type: "toggle", half: true }] },
  lessons: { label: "Lessons", one: "lesson", audience: true, cap: "staff.publish", empty: "Short security lessons (next release, behind a switch per organization).",
    line: (i) => `${i.minutes} min${i.due_at ? ` · due ${date(String(i.due_at))}` : ""}`,
    fields: [{ key: "title", label: "Title", required: true, max: 160 }, { key: "summary", label: "Summary", max: 300 }, { key: "minutes", label: "Minutes to read", type: "number", half: true }, { key: "due_at", label: "Due", type: "datetime", half: true },
      { key: "steps", label: "Points, one per line", type: "lines", rows: 5 }, { key: "published", label: "Published", type: "toggle" }] },
};

function stateOf(i: Item, c: Config): { tone: Tone; label: string } {
  if (!c.scheduled) return i.published === false || i.active === false ? { tone: "grey", label: i.active === false ? "Hidden" : "Draft" } : { tone: "green", label: "Published" };
  if (!i.published) return { tone: "grey", label: "Draft" };
  if (i.publish_at && new Date(i.publish_at) > new Date()) return { tone: "amber", label: `Scheduled for ${dateTime(i.publish_at)}` };
  return { tone: "green", label: "Published" };
}

export function PublishPage() {
  const { can } = useSession();
  const tabs = [...(Object.keys(CONFIG) as Kind[]).filter((k) => can(CONFIG[k].cap)).map((k) => ({ value: k as string, label: CONFIG[k].label })), ...(can("staff.publish") ? [{ value: "documents", label: "Documents" }] : [])];
  const [tab, setTab] = useState(tabs[0]?.value ?? "kb");
  return (
    <>
      <PageHeader eyebrow="For clients" title="Publish" subtitle="What you publish here appears in the app and the portal of the audience you choose." />
      <div className="mb-5"><Tabs label="Publish" value={tab} onChange={setTab} items={tabs} /></div>
      {tab === "documents" ? <DocumentsManager /> : <Manager key={tab} kind={tab as Kind} />}
    </>
  );
}

function Manager({ kind }: { kind: Kind }) {
  const c = CONFIG[kind];
  const qc = useQueryClient();
  const orgs = useOrgs();
  const list = useQuery({ queryKey: ["staff-content", kind], queryFn: () => get<{ items: Item[] }>(`/staff/${kind}`) });
  const [editing, setEditing] = useState<{ id?: string; values: Values; audience: Audience; mode: "draft" | "now" | "later"; when: string; questions: Question[]; announced: boolean } | null>(null);
  const orgOptions: [string, string][] = [["", "All clients"], ...(orgs.data?.items ?? []).map((o) => [o.id, `Only ${o.name}`] as [string, string])];
  const fields: FieldDef[] = kind === "kb" ? c.fields.map((f) => (f.key === "org_id" ? { ...f, options: orgOptions } : f)) : c.fields;
  const open = (item?: Item) => {
    save.reset();
    const future = !!item?.publish_at && new Date(item.publish_at) > new Date();
    setEditing({ id: item?.id, values: { ...toForm(fields, item), ...(item ? {} : { published: kind === "kb", active: true, minutes: 3, order: 0 }) }, audience: item?.audience ?? { all: true, org_ids: [], location_ids: [] },
      mode: !item?.published ? "draft" : future ? "later" : "now", when: future ? toLocalInput(item!.publish_at) : "", questions: ((item?.form_fields as Question[]) ?? []).map((q) => ({ ...q })), announced: !!item?.published && !future });
  };
  const save = useMutation({
    mutationFn: () => {
      const e = editing!;
      const body: Values = { ...clean(fields, e.values) };
      if (kind === "kb" && !body.org_id) body.org_id = null;
      if (kind === "kb" && !body.category) body.category = "General";
      if (kind === "catalog") { body.form_fields = e.questions.filter((q) => q.label.trim()).map((q, i) => ({ ...q, label: q.label.trim(), key: q.key || slug(q.label, i), options: q.type === "select" ? q.options : [] })); body.order = body.order ?? 0; }
      if (kind === "lessons") body.minutes = body.minutes ?? 3;
      if (c.audience) body.audience = e.audience;
      if (c.scheduled) { body.published = e.mode !== "draft"; body.publish_at = e.mode === "later" ? fromLocalInput(e.when) : null; }
      return e.id ? put(`/staff/${kind}/${e.id}`, body) : post(`/staff/${kind}`, body);
    },
    onSuccess: () => { const e = editing!; toast.success(c.scheduled && e.mode === "now" && !e.announced ? "Published. The audience has been told." : "Saved."); setEditing(null); qc.invalidateQueries({ queryKey: ["staff-content", kind] }); },
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/staff/${kind}/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["staff-content", kind] }), onError: failed });
  const e = editing;
  const invalid = !e || missing(fields, e.values) || (e.mode === "later" && !e.when) || (c.audience && !e.audience.all && !e.audience.org_ids.length && !e.audience.location_ids.length);
  return (
    <Card>
      <div className="flex items-center justify-between gap-3 px-5 pt-5"><p className="text-muted">{c.empty}</p><Button variant="amber" size="sm" icon={Plus} onClick={() => open()}>New {c.one}</Button></div>
      <div className="mt-3">
        <QueryState query={list} isEmpty={(d) => d.items.length === 0} empty={<EmptyState icon={Megaphone} title={`No ${c.label.toLowerCase()} yet`} />}>
          {(d) => (
            <ul className="divide-y divide-ice">
              {d.items.map((i) => {
                const st = stateOf(i, c);
                return (
                  <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                    <div className="min-w-0 flex-1 basis-64"><p className="truncate font-semibold">{i.title}</p><p className="truncate text-[13px] text-muted">{c.line(i)}{c.audience ? ` · ${audienceText(i.audience, orgs.data?.items ?? [])}` : ""}</p></div>
                    <Chip tone={st.tone}>{st.label}</Chip>
                    <Button variant="ghost" size="sm" icon={Pencil} onClick={() => open(i)}>Edit</Button>
                    <button type="button" className="grid size-9 place-items-center rounded-lg text-brick hover:bg-rose" aria-label={`Delete ${i.title}`} onClick={() => { if (window.confirm(`Delete "${i.title}"? Clients will no longer see it.`)) remove.mutate(i.id); }}><Trash2 className="size-4" /></button>
                  </li>
                );
              })}
            </ul>
          )}
        </QueryState>
      </div>
      <Modal open={!!e} onClose={() => setEditing(null)} wide title={`${e?.id ? "Edit" : "New"} ${c.one}`}>
        {e && (
          <form onSubmit={(ev) => { ev.preventDefault(); if (!invalid) save.mutate(); }}>
            <div className="grid gap-6 lg:grid-cols-[1fr_230px]">
              <div className="space-y-5">
                <AutoFields fields={fields} values={e.values} onChange={(values) => setEditing({ ...e, values })} />
                {kind === "catalog" && <Questions value={e.questions} onChange={(questions) => setEditing({ ...e, questions })} />}
                {c.audience && <AudiencePicker value={e.audience} onChange={(audience) => setEditing({ ...e, audience })} orgs={orgs.data?.items ?? []} />}
                {c.scheduled && (
                  <fieldset>
                    <legend className="mb-2 text-[13px] font-semibold">When?</legend>
                    <div className="flex flex-wrap gap-2">
                      {([["draft", "Keep as a draft"], ["now", e.announced ? "Published" : "Publish now"], ["later", "Schedule"]] as const).map(([value, label]) => (
                        <button key={value} type="button" aria-pressed={e.mode === value} disabled={e.announced && value === "later"} onClick={() => setEditing({ ...e, mode: value })}
                          className={cx("min-h-10 rounded-full border px-4 text-[14px] font-semibold disabled:opacity-40", e.mode === value ? "border-navy bg-navy text-white" : "border-powder bg-white hover:border-navy")}>{label}</button>
                      ))}
                    </div>
                    {e.mode === "later" && <div className="mt-3 max-w-xs"><Field label="Publish at" hint="Your own time zone.">{(ids) => <Input ids={ids} type="datetime-local" value={e.when} min={toLocalInput(new Date().toISOString())} onChange={(ev) => setEditing({ ...e, when: ev.target.value })} />}</Field></div>}
                    {e.mode === "now" && !e.announced && <p className="mt-2 text-[13px] text-muted">The audience gets a notification as soon as you save.</p>}
                  </fieldset>
                )}
              </div>
              <PhonePreview kind={kind} values={e.values} />
            </div>
            <div className="mt-5 space-y-3"><FormError error={save.error} />
              <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" variant="navy" loading={save.isPending} disabled={!!invalid}>{c.scheduled && e.mode === "now" && !e.announced ? "Publish" : "Save"}</Button></div>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}

const slug = (label: string, i: number) => (label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 36) || "question") + (i ? `_${i}` : "");
function audienceText(a: Audience | undefined, orgs: Org[]): string {
  if (!a || a.all) return "All clients";
  const names = [...a.org_ids.map((id) => orgs.find((o) => o.id === id)?.name ?? "one organization"),
    ...a.location_ids.map((id) => { const org = orgs.find((o) => o.locations.some((l) => l.id === id)); return org ? `${org.name}, ${org.locations.find((l) => l.id === id)!.name}` : "one office"; })];
  return names.length > 2 ? `${names.slice(0, 2).join("; ")} and ${names.length - 2} more` : names.join("; ");
}

function AudiencePicker({ value, onChange, orgs }: { value: Audience; onChange: (a: Audience) => void; orgs: Org[] }) {
  const toggle = (key: "org_ids" | "location_ids", id: string) => onChange({ ...value, [key]: value[key].includes(id) ? value[key].filter((x) => x !== id) : [...value[key], id] });
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-semibold">Who is it for?</legend>
      <div className="mb-2 flex flex-wrap gap-2">
        {[[true, "All clients"], [false, "Chosen organizations or offices"]].map(([all, label]) => (
          <button key={String(all)} type="button" aria-pressed={value.all === all} onClick={() => onChange(all ? { all: true, org_ids: [], location_ids: [] } : { ...value, all: false })}
            className={cx("min-h-10 rounded-full border px-4 text-[14px] font-semibold", value.all === all ? "border-navy bg-navy text-white" : "border-powder bg-white hover:border-navy")}>{label as string}</button>
        ))}
      </div>
      {!value.all && (
        <div className="max-h-56 space-y-2 overflow-y-auto rounded-xl border border-powder p-3">
          {orgs.filter((o) => o.status !== "disabled").map((o) => (
            <div key={o.id}>
              <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-4 accent-navy" checked={value.org_ids.includes(o.id)} onChange={() => toggle("org_ids", o.id)} />{o.name}<span className="font-normal text-muted">(everyone)</span></label>
              {o.locations.length > 1 && !value.org_ids.includes(o.id) && (
                <div className="ml-6 mt-1 flex flex-wrap gap-x-4 gap-y-1">{o.locations.map((l) => <label key={l.id} className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="size-4 accent-navy" checked={value.location_ids.includes(l.id)} onChange={() => toggle("location_ids", l.id)} />{l.name}</label>)}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </fieldset>
  );
}

type Question = { key: string; label: string; type: "text" | "textarea" | "date" | "number" | "select"; required: boolean; options: string[] };
function Questions({ value, onChange }: { value: Question[]; onChange: (q: Question[]) => void }) {
  const set = (i: number, patch: Partial<Question>) => onChange(value.map((q, n) => (n === i ? { ...q, ...patch } : q)));
  return (
    <fieldset>
      <legend className="mb-2 flex w-full items-center justify-between text-[13px] font-semibold"><span>Questions on the request form</span>
        <Button variant="outline" size="sm" icon={Plus} onClick={() => onChange([...value, { key: "", label: "", type: "text", required: false, options: [] }])}>Add a question</Button></legend>
      {value.length === 0 && <p className="text-[14px] text-muted">No questions: the client only writes a note.</p>}
      <div className="space-y-2">
        {value.map((q, i) => (
          <div key={i} className="grid gap-2 rounded-xl bg-ice p-3 sm:grid-cols-[1.4fr_0.9fr_auto_auto] sm:items-center">
            <label><span className="sr-only">Question</span><Input value={q.label} maxLength={80} placeholder="Question" onChange={(e) => set(i, { label: e.target.value })} /></label>
            <label><span className="sr-only">Answer type</span><Select value={q.type} onChange={(e) => set(i, { type: e.target.value as Question["type"] })}><option value="text">Short text</option><option value="textarea">Long text</option><option value="number">Number</option><option value="date">Date</option><option value="select">Choice</option></Select></label>
            <label className="flex items-center gap-2 text-[13px] font-semibold"><Toggle checked={q.required} onChange={(required) => set(i, { required })} label="Required" />Required</label>
            <button type="button" className="grid size-10 place-items-center rounded-lg text-brick hover:bg-rose" aria-label="Remove this question" onClick={() => onChange(value.filter((_, n) => n !== i))}><Trash2 className="size-4" /></button>
            {q.type === "select" && <label className="sm:col-span-4"><span className="sr-only">Choices</span><Input value={q.options.join(", ")} placeholder="Choices, comma separated" onChange={(e) => set(i, { options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></label>}
          </div>
        ))}
      </div>
    </fieldset>
  );
}

/** How the item will look on a phone. A picture for the author; the app draws the real card. */
function PhonePreview({ kind, values }: { kind: Kind; values: Values }) {
  const title = String(values.title || "Title");
  const steps = String(values.steps ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  let card: ReactNode;
  if (kind === "notices") card = <div className="rounded-xl border border-deepamber/30 bg-peach/50 p-3"><p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-umber"><Megaphone className="size-3" />{values.kind === "maintenance" ? "Planned maintenance" : values.kind === "outage" ? "Service interruption" : "Notice"}</p><p className="mt-1 font-display text-[13px] font-bold leading-tight">{title}</p><p className="mt-1 line-clamp-4 text-[10.5px] leading-snug text-midnight/80">{String(values.body ?? "")}</p></div>;
  else if (kind === "advisories") card = <div className="rounded-xl border border-powder bg-white p-3 shadow-sm"><p className="flex items-center gap-1.5"><ShieldAlert className={cx("size-3.5", values.severity === "urgent" ? "text-brick" : values.severity === "important" ? "text-warning" : "text-navy")} /><span className={cx("rounded-full px-1.5 py-px text-[9px] font-bold", values.severity === "urgent" ? "bg-rose text-brick" : values.severity === "important" ? "bg-peach text-umber" : "bg-sky text-navy")}>{values.severity === "urgent" ? "Urgent" : values.severity === "important" ? "Important" : "Advisory"}</span></p><p className="mt-1.5 font-display text-[13px] font-bold leading-tight text-navy">{title}</p><p className="mt-1 line-clamp-3 text-[10.5px] leading-snug text-muted">{String(values.summary ?? "")}</p></div>;
  else if (kind === "events") { const s = fromLocalInput(String(values.starts_at ?? "")); card = <div className="rounded-xl border border-powder bg-white p-3 shadow-sm"><p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-muted"><CalendarDays className="size-3" />{values.kind === "event" ? "Event" : "Webinar"}</p><p className="mt-1 font-display text-[13px] font-bold leading-tight text-navy">{title}</p><p className="mt-1 text-[10.5px] text-muted">{s ? `${dayLong(s)}, ${time(s)}` : "Date and time"}{values.location ? ` · ${values.location}` : ""}</p><div className="mt-2 rounded-md bg-amber py-1 text-center font-mono text-[9px] font-medium uppercase tracking-widest">Save my seat</div></div>; }
  else if (kind === "catalog") card = <div className="rounded-xl border border-powder bg-white p-3 shadow-sm"><p className="font-display text-[13px] font-bold leading-tight text-navy">{title}</p><p className="mt-1 line-clamp-4 text-[10.5px] leading-snug text-muted">{String(values.description ?? "")}</p><p className="mt-2 text-[10.5px] font-semibold text-navy underline">Ask for this</p></div>;
  else card = <div className="rounded-xl border border-powder bg-white p-3 shadow-sm"><p className="inline-block rounded-full bg-sky px-1.5 py-px text-[9px] font-bold text-navy">{kind === "lessons" ? `${values.minutes || 3} min lesson` : String(values.category || "General")}</p><p className="mt-1.5 font-display text-[13px] font-bold leading-tight text-navy">{title}</p><ol className="mt-1.5 list-decimal space-y-0.5 pl-4 text-[10.5px] leading-snug">{steps.slice(0, 5).map((s, i) => <li key={i}>{s}</li>)}</ol></div>;
  return (
    <aside aria-label="Preview of the phone card" className="hidden lg:block">
      <p className="eyebrow mb-2">On a phone</p>
      <div className="rounded-[26px] border-[5px] border-midnight bg-ice p-2 shadow-(--shadow-lift)">
        <div className="mx-auto mb-2 h-1 w-12 rounded-full bg-midnight/25" />
        <div className="mb-2 rounded-xl bg-royal px-3 py-2.5"><p className="text-[8px] font-bold uppercase tracking-widest text-white/70">Intrinsic Technology Group</p><p className="font-display text-[12px] font-bold text-white">{CONFIG[kind].label}</p></div>
        {card}
        <div className="h-16" />
      </div>
    </aside>
  );
}

// ------------------------------------------------------------------------------ documents
type Doc = { id: string; org_id: string; org_name?: string; category: string; title: string; period?: string | null; min_role?: string | null; created_at: string; kind?: string };

function DocumentsManager() {
  const qc = useQueryClient();
  const orgs = useOrgs();
  const [orgId, setOrgId] = useState("");
  const list = useQuery({ queryKey: ["staff-documents", orgId], queryFn: () => get<{ items: Doc[] }>("/staff/documents", { org_id: orgId }) });
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ org_id: "", category: "reports", title: "", period: "", min_role: "" });
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const add = useMutation({
    mutationFn: async () => {
      const att = await upload(file!, setProgress, f.org_id);
      return post("/staff/documents", { org_id: f.org_id, category: f.category, title: f.title.trim(), period: f.period.trim() || null, min_role: f.min_role || null, attachment_id: att.id });
    },
    onSuccess: () => { toast.success("Added. The organization's managers and executives have been told."); setAdding(false); setFile(null); setProgress(0); setF({ ...f, title: "", period: "" }); qc.invalidateQueries({ queryKey: ["staff-documents"] }); },
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/staff/documents/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["staff-documents"] }), onError: failed });
  const ok = f.org_id && f.title.trim().length >= 3 && file;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
        <label><span className="sr-only">Organization</span><Select value={orgId} onChange={(e) => setOrgId(e.target.value)} className="!w-auto !py-2"><option value="">All organizations</option>{orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></label>
        <Button variant="amber" size="sm" icon={FileUp} onClick={() => { add.reset(); setF({ ...f, org_id: orgId || f.org_id }); setAdding(true); }}>Add a document</Button>
      </div>
      <div className="mt-3">
        <QueryState query={list} isEmpty={(d) => d.items.length === 0} empty={<EmptyState icon={FileText} title="No documents yet" text="Reports, policies and agreements you add appear in the client's Documents." />}>
          {(d) => (
            <ul className="divide-y divide-ice">
              {d.items.map((doc) => (
                <li key={doc.id} className="flex items-center gap-4 px-5 py-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-ice text-navy"><FileText className="size-5" /></span>
                  <div className="min-w-0 flex-1"><p className="truncate font-semibold">{doc.title}</p><p className="truncate text-[13px] text-muted">{doc.org_name} · {{ reports: "Report", policies: "Policy", agreements: "Agreement" }[doc.category]} · {date(doc.created_at)}{doc.kind === "monthly_report" ? " · created by the system" : ""}{doc.min_role === "executive" ? " · executives only" : ""}</p></div>
                  <button type="button" className="grid size-9 place-items-center rounded-lg text-brick hover:bg-rose" aria-label={`Delete ${doc.title}`} onClick={() => { if (window.confirm(`Delete "${doc.title}"? The file is removed for the client too.`)) remove.mutate(doc.id); }}><Trash2 className="size-4" /></button>
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </div>
      <Modal open={adding} onClose={() => setAdding(false)} wide title="Add a document" description="PDF, up to 25 MB. Reports and policies are for managers and executives; agreements for executives only.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) add.mutate(); }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Organization">{(ids) => <Select ids={ids} value={f.org_id} onChange={(e) => setF({ ...f, org_id: e.target.value })}><option value="">Choose</option>{orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select>}</Field>
            <Field label="Kind">{(ids) => <Select ids={ids} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="reports">Report</option><option value="policies">Policy</option><option value="agreements">Agreement</option></Select>}</Field>
            <Field label="Title">{(ids) => <Input ids={ids} value={f.title} maxLength={160} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
            <Field label="Period" optional>{(ids) => <Input ids={ids} value={f.period} maxLength={40} placeholder="For example: Q4 2026" onChange={(e) => setF({ ...f, period: e.target.value })} />}</Field>
            {f.category !== "agreements" && <Field label="Who can see it?">{(ids) => <Select ids={ids} value={f.min_role} onChange={(e) => setF({ ...f, min_role: e.target.value })}><option value="">Managers and executives</option><option value="executive">Executives only</option></Select>}</Field>}
          </div>
          <input ref={fileRef} type="file" accept="application/pdf" className="sr-only" tabIndex={-1} aria-label="Choose a PDF" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-powder bg-ice/60 p-4">
            <Button variant="outline" icon={FileUp} onClick={() => fileRef.current?.click()}>Choose a PDF</Button>
            <p className="text-[14px]">{file ? `${file.name} · ${fileSize(file.size)}` : <span className="text-muted">No file chosen</span>}</p>
            {add.isPending && <div className="h-1.5 w-full overflow-hidden rounded-full bg-white"><div className="h-full bg-navy transition-[width]" style={{ width: `${Math.max(5, progress * 100)}%` }} /></div>}
          </div>
          <FormError error={add.error} />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" variant="navy" loading={add.isPending} disabled={!ok}>Add document</Button></div>
        </form>
      </Modal>
    </Card>
  );
}
