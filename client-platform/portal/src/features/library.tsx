// Things to read: documents, devices and licenses, the knowledge base and news.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BookOpen, CalendarCheck, CalendarDays, CalendarPlus, Download, ExternalLink, FileText, FolderOpen, Laptop, Lightbulb, MapPin, Megaphone,
  Newspaper, Receipt, Search, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { motion } from "motion/react";
import { useDeferredValue, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Button, Card, CardTitle, Chip, cx, EmptyState, ErrorState, Input, ListSkeleton, PageHeader, QueryState, Reveal, SampleBadge, Skeleton, Tabs,
  type Tone } from "@/components/ui";
import { ApiError, del, download, get, post, type DocumentItem, type EventItem, type KbArticle, type Notice } from "@/lib/api";
import { date, dateTime, dayLong, fileSize, money, time } from "@/lib/format";
import { useSession } from "@/lib/session";
import { t } from "@/lib/strings";

const failed = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Please try again.");

// ------------------------------------------------------------------------------ documents
type Invoice = { id: string; number: number; period?: string; status: string; status_label: string; issued_at?: string; due_at?: string; has_file: boolean; url: string };
type Roadmap = { quarters: { quarter: string; total: number; items: { id: string; title: string; description?: string; estimated_cost?: number | null; status: string }[] }[]; is_demo: boolean };

export function DocumentsPage() {
  const { can, feature } = useSession();
  const tabs = [
    { value: "reports", label: "Reports", show: can("documents.reports") },
    { value: "policies", label: "Policies", show: can("documents.policies") },
    { value: "agreements", label: "Agreements", show: can("documents.agreements") },
    { value: "invoices", label: "Invoices", show: can("invoices.view") && feature("invoices") },
    { value: "roadmap", label: "Roadmap and budget", show: can("roadmap.view") && feature("roadmap") },
  ].filter((x) => x.show);
  const [tab, setTab] = useState(tabs[0]?.value ?? "reports");
  const docs = useQuery({ queryKey: ["documents", tab], queryFn: () => get<DocumentItem[]>("/documents", { category: tab }), enabled: ["reports", "policies", "agreements"].includes(tab) });
  const invoices = useQuery({ queryKey: ["invoices"], queryFn: () => get<{ items: Invoice[]; is_demo: boolean }>("/invoices"), enabled: tab === "invoices", retry: false });
  const roadmap = useQuery({ queryKey: ["roadmap"], queryFn: () => get<Roadmap>("/roadmap"), enabled: tab === "roadmap" });
  const [busy, setBusy] = useState<string | null>(null);
  const save = async (id: string, url: string, name: string) => { setBusy(id); try { await download(url, name); } catch (e) { failed(e); } finally { setBusy(null); } };
  return (
    <>
      <PageHeader eyebrow="Vault" title={t.nav.documents} subtitle="Reports, policies and agreements for your organization. Every download is recorded." />
      <div className="mb-5"><Tabs label="Documents" value={tab} onChange={setTab} items={tabs} /></div>
      {["reports", "policies", "agreements"].includes(tab) && (
        <Card>
          <QueryState query={docs} empty={<EmptyState icon={FolderOpen} title="Nothing here yet" text={tab === "reports" ? "Your monthly service report appears here at the start of each month." : "Documents your account manager adds appear here."} />}>
            {(items) => (
              <ul className="divide-y divide-ice">
                {items.map((d) => (
                  <li key={d.id} className="flex items-center gap-4 px-5 py-3.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-ice text-navy"><FileText className="size-5" /></span>
                    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{d.title}</p><p className="text-[13px] text-muted">{date(d.created_at)}{d.size ? ` · PDF, ${fileSize(d.size)}` : ""}{d.min_role === "executive" ? " · Executives only" : ""}</p></div>
                    <Button variant="outline" size="sm" icon={Download} loading={busy === d.id} onClick={() => save(d.id, d.url, d.title + ".pdf")}>{t.download}</Button>
                  </li>
                ))}
              </ul>
            )}
          </QueryState>
        </Card>
      )}
      {tab === "invoices" && (
        <Card>
          <QueryState query={invoices} isEmpty={(d) => d.items.length === 0} empty={<EmptyState icon={Receipt} title="No invoices to show" />}>
            {(d) => (
              <>
                {d.is_demo && <div className="px-5 pt-4"><SampleBadge /></div>}
                <ul className="divide-y divide-ice">
                  {d.items.map((inv) => (
                    <li key={inv.id} className="flex items-center gap-4 px-5 py-3.5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-ice text-navy"><Receipt className="size-5" /></span>
                      <div className="min-w-0 flex-1"><p className="font-semibold">Invoice {inv.number}</p><p className="text-[13px] text-muted">{inv.period ?? date(inv.issued_at)}{inv.status !== "paid" && inv.due_at ? ` · Due ${date(inv.due_at)}` : ""}</p></div>
                      <Chip tone={inv.status === "paid" ? "green" : "amber"}>{inv.status_label}</Chip>
                      {inv.has_file && <Button variant="outline" size="sm" icon={Download} loading={busy === inv.id} onClick={() => save(inv.id, inv.url, `invoice-${inv.number}.pdf`)}>{t.download}</Button>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </QueryState>
        </Card>
      )}
      {tab === "roadmap" && (
        <QueryState query={roadmap} skeleton={<Skeleton className="h-64 rounded-[14px]" />} isEmpty={(d) => d.quarters.length === 0} empty={<Card><EmptyState icon={CalendarDays} title="No roadmap yet" text="Your account manager adds the plan and the budget here." /></Card>}>
          {(d) => (
            <div className="grid gap-4 lg:grid-cols-2">
              {d.quarters.map((q, i) => (
                <Reveal key={q.quarter} delay={i * 0.05}>
                  <Card className="h-full p-5">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h2 className="text-[19px] font-semibold">{q.quarter.replace("-", " ")}</h2>
                      <div className="flex items-center gap-2">{d.is_demo && <SampleBadge />}<span className="font-display text-[18px] font-bold text-navy">{money(q.total)}</span></div>
                    </div>
                    <ul className="space-y-3">
                      {q.items.map((it) => (
                        <li key={it.id} className="flex items-start justify-between gap-3 rounded-xl bg-ice p-3.5">
                          <div className="min-w-0"><p className="font-semibold">{it.title}</p>{it.description && <p className="text-[13px] text-muted">{it.description}</p>}<Chip className="mt-1.5" tone={it.status === "done" ? "green" : it.status === "approved" ? "blue" : "grey"}>{it.status === "done" ? "Done" : it.status === "approved" ? "Approved" : "Planned"}</Chip></div>
                          <span className="shrink-0 font-semibold">{money(it.estimated_cost)}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-3 text-[12.5px] text-muted">Costs are estimates for planning.</p>
                  </Card>
                </Reveal>
              ))}
            </div>
          )}
        </QueryState>
      )}
    </>
  );
}

// -------------------------------------------------------------------- devices and licenses
type Assets = { items: { id: string; label: string; kind: string; os?: string; assigned_to?: string; warranty_end?: string; health: string; health_label: string; reason: string }[];
  licenses: { id: string; name: string; seats?: number | null; in_use?: number | null; renews_at?: string | null; note?: string | null }[]; total: number; locations: number; is_demo: boolean; counts: Record<string, number> };
const HEALTH: Record<string, Tone> = { healthy: "green", replace_soon: "amber", act_now: "red" };

export function DevicesPage() {
  const [q, setQ] = useState("");
  const [health, setHealth] = useState("all");
  const needle = useDeferredValue(q);
  const assets = useQuery({ queryKey: ["assets"], queryFn: () => get<Assets>("/assets") });
  const d = assets.data;
  const shown = (d?.items ?? []).filter((a) => (health === "all" || a.health === health) && (!needle.trim() || `${a.label} ${a.assigned_to ?? ""} ${a.os ?? ""}`.toLowerCase().includes(needle.trim().toLowerCase())));
  return (
    <>
      <PageHeader eyebrow="Inventory" title={t.nav.devices} sample={d?.is_demo} subtitle="From the records your service desk keeps. Tell us if something is missing or wrong." />
      {assets.isPending ? <Skeleton className="h-80 rounded-[14px]" /> : !d ? <Card><ErrorState error={assets.error} onRetry={() => assets.refetch()} /></Card> : (
        <div className="grid items-start gap-6 xl:grid-cols-[1.7fr_1fr]">
          <Card>
            <div className="flex flex-wrap items-center gap-3 px-5 pt-5">
              <h2 className="mr-auto text-[19px] font-semibold">{d.total} devices</h2>
              <label className="relative"><span className="sr-only">Search devices</span><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="!w-44 !py-2 pl-9" /></label>
            </div>
            <div className="flex flex-wrap gap-2 px-5 pt-3">
              {[["all", `All ${d.total}`], ["healthy", `Healthy ${d.counts.healthy ?? 0}`], ["replace_soon", `Replace soon ${d.counts.replace_soon ?? 0}`], ["act_now", `Act now ${d.counts.act_now ?? 0}`]].map(([value, label]) => (
                <button key={value} type="button" aria-pressed={health === value} onClick={() => setHealth(value)} className={cx("min-h-9 rounded-full border px-3.5 text-[13px] font-semibold transition", health === value ? "border-navy bg-navy text-white" : "border-powder bg-white hover:border-navy")}>{label}</button>
              ))}
            </div>
            {shown.length === 0 ? <EmptyState icon={Laptop} title="No devices match" text="Try another search or filter." /> : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-[14px]">
                  <thead><tr className="border-y border-ice text-[12px] uppercase tracking-wider text-muted"><th className="px-5 py-2.5 font-semibold">Device</th><th className="px-3 py-2.5 font-semibold">Used by</th><th className="px-3 py-2.5 font-semibold">Status</th><th className="px-5 py-2.5 font-semibold">Why</th></tr></thead>
                  <tbody className="divide-y divide-ice">
                    {shown.slice(0, 200).map((a) => (
                      <tr key={a.id} className="hover:bg-ice/60">
                        <td className="px-5 py-3"><p className="font-semibold">{a.label}</p><p className="text-[12.5px] text-muted">{a.os ?? a.kind}</p></td>
                        <td className="px-3 py-3">{a.assigned_to ?? <span className="text-muted">Shared</span>}</td>
                        <td className="px-3 py-3"><Chip tone={HEALTH[a.health]} dot>{a.health_label}</Chip></td>
                        <td className="px-5 py-3 text-muted">{a.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card>
            <CardTitle eyebrow="Subscriptions">Licenses</CardTitle>
            {d.licenses.length === 0 ? <EmptyState icon={FileText} title="No licenses on record" /> : (
              <ul className="mt-3 divide-y divide-ice">
                {d.licenses.map((l) => {
                  const pct = l.seats ? Math.min(100, Math.round(((l.in_use ?? 0) / l.seats) * 100)) : 0;
                  return (
                    <li key={l.id} className="px-5 py-3.5">
                      <div className="flex items-baseline justify-between gap-3"><p className="font-semibold">{l.name}</p>{l.seats != null && <p className="text-[13px] text-muted">{l.in_use ?? 0} of {l.seats} in use</p>}</div>
                      {l.seats != null && <div className="mt-2 h-2 overflow-hidden rounded-full bg-ice" role="img" aria-label={`${pct}% in use`}><motion.div className={cx("h-full rounded-full", pct >= 95 ? "bg-warning" : "bg-navy")} initial={{ width: 0 }} whileInView={{ width: `${pct}%` }} viewport={{ once: true }} transition={{ duration: 0.8 }} /></div>}
                      {(l.renews_at || l.note) && <p className="mt-1.5 text-[13px] text-muted">{[l.renews_at ? `Renews ${date(l.renews_at)}` : null, l.note].filter(Boolean).join(" · ")}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

// --------------------------------------------------------------------------- knowledge base
type Answer = { conversation_id: string; answer: KbArticle | null; source_label?: string | null; related: { id: string; title: string }[] };

export function KnowledgeBasePage() {
  const { feature } = useSession();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [category, setCategory] = useState("");
  const query = useDeferredValue(q.trim());
  const cats = useQuery({ queryKey: ["kb-categories"], queryFn: () => get<{ items: string[] }>("/kb/categories") });
  const list = useQuery({ queryKey: ["kb", query, category], queryFn: () => get<KbArticle[]>("/kb", { query, category }), placeholderData: (prev) => prev });
  const ask = useMutation({ mutationFn: (question: string) => post<Answer>("/assistant/ask", { question }), onError: failed });
  const solved = useMutation({ mutationFn: (ok: boolean) => post(`/assistant/${ask.data!.conversation_id}/feedback`, { solved: ok }), onSuccess: (_, ok) => { if (ok) toast.success("Good to hear."); } });
  return (
    <>
      <PageHeader eyebrow="Help yourself" title={t.nav.kb} subtitle="Short step-by-step guides for the questions we hear most." />
      <form className="mb-5 flex flex-wrap gap-2" role="search" onSubmit={(e) => { e.preventDefault(); setParams(q.trim() ? { q: q.trim() } : {}, { replace: true }); if (feature("assistant") && q.trim().length >= 3) ask.mutate(q.trim()); }}>
        <label className="relative min-w-0 flex-1"><span className="sr-only">Search the knowledge base</span><Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => { setQ(e.target.value); ask.reset(); }} placeholder="What do you need help with?" className="!py-3.5 pl-12 !text-[16px]" /></label>
        {feature("assistant") && <Button type="submit" variant="navy" icon={Sparkles} loading={ask.isPending} disabled={q.trim().length < 3}>Get an answer</Button>}
      </form>

      {ask.data && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
          <Card className="border-navy/30 p-5 sm:p-6" aria-live="polite">
            {ask.data.answer ? (
              <>
                <p className="eyebrow mb-2">{ask.data.source_label}</p>
                <h2 className="text-[21px] font-bold">{ask.data.answer.title}</h2>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-[16px]">{(ask.data.answer.steps ?? []).map((s, i) => <li key={i}>{s}</li>)}</ol>
                {ask.data.answer.body && <p className="mt-3 whitespace-pre-wrap text-muted">{ask.data.answer.body}</p>}
                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ice pt-4">
                  {solved.isSuccess ? <p className="font-semibold text-forest">Thank you for telling us.</p> : (
                    <>
                      <Button variant="success" size="sm" icon={ThumbsUp} onClick={() => solved.mutate(true)}>{t.thatSolvedIt}</Button>
                      <Link to={`/requests/new?article=${encodeURIComponent(ask.data.answer.title)}`} onClick={() => solved.mutate(false)} className="inline-flex min-h-9 items-center rounded-lg border border-powder bg-white px-3 text-[13px] font-semibold no-underline hover:border-navy">{t.talkToAPerson}</Link>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div><h2 className="text-[19px] font-semibold">We do not have a guide for that yet</h2><p className="text-muted">Send us a request and a person will help you.</p></div>
                <Link to="/requests/new" className="btn-amber no-underline">{t.talkToAPerson}</Link>
              </div>
            )}
          </Card>
        </motion.div>
      )}

      {!!cats.data?.items.length && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Topics">
          {["", ...cats.data.items].map((c) => (
            <button key={c || "all"} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={cx("min-h-9 rounded-full border px-3.5 text-[13px] font-semibold transition", category === c ? "border-navy bg-navy text-white" : "border-powder bg-white hover:border-navy")}>{c || "All topics"}</button>
          ))}
        </div>
      )}
      <QueryState query={list} skeleton={<Card><ListSkeleton /></Card>}
        empty={<Card><EmptyState icon={BookOpen} title={query ? "No guide matches that" : "No guides yet"} text={query ? "Try other words, or send us a request." : undefined} action={<Link to="/requests/new" className="btn-amber no-underline">{t.getHelpNow}</Link>} /></Card>}>
        {(items) => (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((a, i) => (
              <Reveal key={a.id} delay={Math.min(i, 8) * 0.03}>
                <Link to={`/kb/${a.id}`} className="card block h-full p-5 no-underline transition hover:-translate-y-0.5 hover:shadow-(--shadow-lift)">
                  <div className="flex flex-wrap gap-2"><Chip tone="blue">{a.category}</Chip>{a.for_org && <Chip>For your organization</Chip>}</div>
                  <h3 className="mt-2.5 text-[17px] font-semibold leading-snug">{a.title}</h3>
                  <p className="mt-1 text-[13px] text-muted">{a.steps?.length ? `${a.steps.length} steps` : "Guide"}</p>
                </Link>
              </Reveal>
            ))}
          </div>
        )}
      </QueryState>
    </>
  );
}

export function ArticlePage() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: ["kb-article", id], queryFn: () => get<KbArticle>(`/kb/${id}`) });
  const feedback = useMutation({ mutationFn: (helpful: boolean) => post(`/kb/${id}/feedback`, { helpful }), onError: failed });
  if (q.isPending) return <Skeleton className="mx-auto h-80 max-w-3xl rounded-[14px]" />;
  if (!q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  const a = q.data;
  return (
    <article className="mx-auto max-w-3xl">
      <Link to="/kb" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold no-underline hover:underline"><ArrowLeft className="size-4" />{t.nav.kb}</Link>
      <Card className="p-6 sm:p-8">
        <Chip tone="blue">{a.category}</Chip>
        <h1 className="mt-3 text-[28px] font-bold leading-tight">{a.title}</h1>
        {!!a.steps?.length && (
          <ol className="mt-6 space-y-4">
            {a.steps.map((s, i) => (
              <motion.li key={i} className="flex gap-4" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }}>
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-navy font-display font-bold text-white" aria-hidden>{i + 1}</span>
                <p className="pt-0.5 text-[16px] leading-relaxed"><span className="sr-only">Step {i + 1}: </span>{s}</p>
              </motion.li>
            ))}
          </ol>
        )}
        {a.body && <p className="mt-5 whitespace-pre-wrap text-[16px] leading-relaxed">{a.body}</p>}
        <div className="mt-8 border-t border-ice pt-5">
          {feedback.isSuccess ? <p className="font-semibold text-forest">Thank you for telling us.</p> : (
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-semibold">Did this help?</p>
              <Button variant="success" size="sm" icon={ThumbsUp} onClick={() => feedback.mutate(true)}>{t.thatSolvedIt}</Button>
              <Button variant="outline" size="sm" icon={ThumbsDown} onClick={() => feedback.mutate(false)}>Not really</Button>
            </div>
          )}
          <p className="mt-4 text-muted">Still need help? <Link to={`/requests/new?article=${encodeURIComponent(a.title)}`} className="font-semibold">Get help</Link></p>
        </div>
      </Card>
    </article>
  );
}

// ------------------------------------------------------------------------------------ news
type Articles = { items: { id: string; title: string; excerpt?: string; category?: string; date?: string; reading_time?: string; image?: string; url: string }[]; stale: boolean };
const NOTICE: Record<string, { tone: Tone; label: string }> = { maintenance: { tone: "amber", label: "Planned maintenance" }, outage: { tone: "red", label: "Service interruption" }, general: { tone: "blue", label: "Notice" } };

export function NewsPage() {
  const [tab, setTab] = useState<"notices" | "events" | "articles">("notices");
  const notices = useQuery({ queryKey: ["notices"], queryFn: () => get<Notice[]>("/notices") });
  const events = useQuery({ queryKey: ["events"], queryFn: () => get<EventItem[]>("/events") });
  const articles = useQuery({ queryKey: ["articles"], queryFn: () => get<Articles>("/articles"), enabled: tab === "articles", staleTime: 10 * 60_000 });
  const tip = useQuery({ queryKey: ["security-tip"], queryFn: () => get<{ tip: string | null }>("/security-tip"), staleTime: 60 * 60_000 });
  return (
    <>
      <PageHeader eyebrow="Keep up to date" title={t.nav.news} subtitle="Notices from your service desk, upcoming webinars and events, and articles from our website." />
      {tip.data?.tip && (
        <Reveal className="mb-5">
          <div className="flex items-start gap-3.5 rounded-[14px] border border-success/30 bg-mint/70 p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/80 text-forest"><Lightbulb className="size-5" aria-hidden /></span>
            <p className="min-w-0 flex-1"><span className="eyebrow !text-forest">Security tip of the week</span><span className="mt-0.5 block font-medium text-midnight">{tip.data.tip}</span></p>
            <Link to="/security/report" className="hidden shrink-0 self-center text-[14px] font-semibold sm:block">{t.reportSuspiciousEmail}</Link>
          </div>
        </Reveal>
      )}
      <div className="mb-5"><Tabs label="News" value={tab} onChange={setTab} items={[{ value: "notices", label: "Notices", count: 0 }, { value: "events", label: "Webinars and events", count: events.data?.filter((e) => !e.registered).length }, { value: "articles", label: "Articles" }]} /></div>
      {tab === "notices" && (
        <QueryState query={notices} skeleton={<Card><ListSkeleton /></Card>} empty={<Card><EmptyState icon={Megaphone} title="No notices" text="Planned maintenance and other news from your service desk appear here." /></Card>}>
          {(items) => (
            <div className="grid gap-3">
              {items.map((n, i) => (
                <Reveal key={n.id} delay={Math.min(i, 6) * 0.04}>
                  <Link to={`/news/notices/${n.id}`} className="card block p-5 no-underline transition hover:shadow-(--shadow-lift)">
                    <div className="flex flex-wrap items-center gap-2"><Chip tone={NOTICE[n.kind].tone}>{NOTICE[n.kind].label}</Chip><span className="text-[13px] text-muted">{date(n.publish_at)}</span></div>
                    <h2 className="mt-2 text-[19px] font-semibold">{n.title}</h2>
                    {n.body && <p className="mt-1 line-clamp-2 text-muted">{n.body}</p>}
                  </Link>
                </Reveal>
              ))}
            </div>
          )}
        </QueryState>
      )}
      {tab === "events" && (
        <QueryState query={events} skeleton={<Card><ListSkeleton /></Card>} empty={<Card><EmptyState icon={CalendarDays} title="No upcoming webinars or events" text="We will invite you here when there is something new." /></Card>}>
          {(items) => <div className="grid gap-4 md:grid-cols-2">{items.map((e, i) => <Reveal key={e.id} delay={Math.min(i, 6) * 0.04}><EventCard event={e} /></Reveal>)}</div>}
        </QueryState>
      )}
      {tab === "articles" && (
        <QueryState query={articles} skeleton={<Card><ListSkeleton /></Card>} isEmpty={(d) => d.items.length === 0} empty={<Card><EmptyState icon={Newspaper} title="Articles cannot be shown right now" text="Please try again later." /></Card>}>
          {(d) => (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {d.items.map((a, i) => (
                <Reveal key={a.id} delay={Math.min(i, 8) * 0.03}>
                  <a href={a.url} target="_blank" rel="noreferrer" className="card group flex h-full flex-col overflow-hidden no-underline transition hover:-translate-y-0.5 hover:shadow-(--shadow-lift)">
                    {a.image ? <img src={a.image} alt="" loading="lazy" className="h-40 w-full object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} /> : <div className="h-2 bg-navy" />}
                    <div className="flex flex-1 flex-col p-5">
                      {a.category && <p className="eyebrow mb-2">{a.category}</p>}
                      <h2 className="text-[18px] font-semibold leading-snug">{a.title}</h2>
                      {a.excerpt && <p className="mt-1.5 line-clamp-3 text-[14px] text-muted">{a.excerpt}</p>}
                      <p className="mt-auto flex items-center gap-1.5 pt-4 text-[13px] font-semibold text-navy">{[a.date, a.reading_time].filter(Boolean).join(" · ") || "Read on our website"}<ExternalLink className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-label="Opens on our website" /></p>
                    </div>
                  </a>
                </Reveal>
              ))}
            </div>
          )}
        </QueryState>
      )}
    </>
  );
}

function EventCard({ event, full }: { event: EventItem; full?: boolean }) {
  const qc = useQueryClient();
  const refresh = () => { qc.invalidateQueries({ queryKey: ["events"] }); qc.invalidateQueries({ queryKey: ["event", event.id] }); };
  const save = useMutation({ mutationFn: () => post<EventItem>(`/events/${event.id}/register`), onError: failed, onSuccess: () => { toast.success("Your seat is saved."); refresh(); } });
  const leave = useMutation({ mutationFn: () => del(`/events/${event.id}/register`), onError: failed, onSuccess: () => { toast("Your seat is released."); refresh(); } });
  const [saving, setSaving] = useState(false);
  const calendar = async () => { setSaving(true); try { await download(`/events/${event.id}/calendar.ics`, "event.ics"); } catch (e) { failed(e); } finally { setSaving(false); } };
  return (
    <Card as="article" className="flex h-full flex-col p-5">
      <div className="flex items-start gap-4">
        <div className="grid w-16 shrink-0 overflow-hidden rounded-xl border border-powder text-center" aria-hidden>
          <span className="bg-navy py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">{date(event.starts_at).split(" ")[0]}</span>
          <span className="font-display text-[24px] font-bold leading-9 text-navy">{date(event.starts_at).split(" ")[1]?.replace(",", "")}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><Chip tone="blue">{event.kind === "webinar" ? "Webinar" : "Event"}</Chip>{event.registered && <Chip tone="green" dot>Your seat is saved</Chip>}</div>
          <h2 className="mt-1.5 text-[19px] font-semibold leading-snug">{full ? event.title : <Link to={`/news/events/${event.id}`} className="no-underline hover:underline">{event.title}</Link>}</h2>
          <p className="text-[14px] text-muted">{dayLong(event.starts_at)}, {time(event.starts_at)}{event.ends_at ? ` to ${time(event.ends_at)}` : ""}</p>
          {event.location && <p className="flex items-center gap-1.5 text-[14px] text-muted"><MapPin className="size-3.5" aria-hidden />{event.location}</p>}
        </div>
      </div>
      {event.description && <p className={cx("mt-3 whitespace-pre-wrap text-midnight/85", !full && "line-clamp-3")}>{event.description}</p>}
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        {event.registered ? (
          <>
            <Button variant="outline" size="sm" icon={CalendarPlus} loading={saving} onClick={calendar}>Add to calendar</Button>
            <Button variant="ghost" size="sm" loading={leave.isPending} onClick={() => leave.mutate()}>Give up my seat</Button>
          </>
        ) : <Button variant="amber" size="sm" icon={CalendarCheck} loading={save.isPending} onClick={() => save.mutate()}>{t.saveMySeat}</Button>}
      </div>
    </Card>
  );
}

export function NoticePage() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: ["notice", id], queryFn: () => get<Notice>(`/notices/${id}`) });
  if (q.isPending) return <Skeleton className="mx-auto h-64 max-w-3xl rounded-[14px]" />;
  if (!q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  const n = q.data;
  return (
    <article className="mx-auto max-w-3xl">
      <Link to="/news" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold no-underline hover:underline"><ArrowLeft className="size-4" />{t.nav.news}</Link>
      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2"><Chip tone={NOTICE[n.kind].tone}>{NOTICE[n.kind].label}</Chip><span className="text-[13px] text-muted">{dateTime(n.publish_at)}</span></div>
        <h1 className="mt-3 text-[28px] font-bold leading-tight">{n.title}</h1>
        {(n.starts_at || n.ends_at) && <p className="mt-3 inline-flex items-center gap-2 rounded-lg bg-peach/50 px-3.5 py-2 font-semibold text-umber"><CalendarDays className="size-4" />{n.starts_at ? `${dayLong(n.starts_at)}, ${time(n.starts_at)}` : ""}{n.ends_at ? ` to ${time(n.ends_at)}` : ""}</p>}
        <p className="mt-5 whitespace-pre-wrap text-[16px] leading-relaxed">{n.body}</p>
      </Card>
    </article>
  );
}

export function EventPage() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: ["event", id], queryFn: () => get<EventItem>(`/events/${id}`) });
  if (q.isPending) return <Skeleton className="mx-auto h-64 max-w-3xl rounded-[14px]" />;
  if (!q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/news" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold no-underline hover:underline"><ArrowLeft className="size-4" />{t.nav.news}</Link>
      <EventCard event={q.data} full />
    </div>
  );
}
