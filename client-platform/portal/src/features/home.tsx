// Home: what needs attention right now.
import { useQuery } from "@tanstack/react-query";
import { BookOpen, CalendarClock, ChevronRight, FileText, LifeBuoy, MailWarning, Megaphone, MessageCircle, Phone, ShieldCheck, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import type { ComponentType, ReactNode } from "react";
import { Link } from "react-router-dom";
import { Bars } from "@/components/requests";
import { Card, CardTitle, Chip, CountUp, cx, EmptyState, ErrorState, HeroBands, QueryState, Reveal, Skeleton, StatusChip, UrgentChip } from "@/components/ui";
import { get, type Dashboard, type DocumentItem, type Home, type Page, type Ticket } from "@/lib/api";
import { date, firstName, greeting, minutes, smart } from "@/lib/format";
import { usePollInterval } from "@/lib/live";
import { useSession } from "@/lib/session";
import { t } from "@/lib/strings";
import { ApprovalCard } from "./approvals";

export function RequestRow({ ticket, showRequester, to }: { ticket: Ticket; showRequester?: boolean; to?: string }) {
  return (
    <Link to={to ?? `/requests/${ticket.id}`} className="group flex items-center gap-3 px-5 py-3.5 no-underline transition-colors hover:bg-ice/70">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate font-semibold text-midnight">
          <span className="truncate">{ticket.subject}</span>
          {!!ticket.unread && <span className="grid min-w-5 shrink-0 place-items-center rounded-full bg-brick px-1.5 text-[11px] font-bold leading-5 text-white" aria-label={`${ticket.unread} new messages`}>{ticket.unread}</span>}
        </p>
        <p className="truncate text-[13px] text-muted">
          #{ticket.number} · {ticket.category_label}{showRequester ? ` · ${ticket.requester.name}` : ""}{ticket.location_name && showRequester ? ` · ${ticket.location_name}` : ""} · {smart(ticket.created_at)}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
        {ticket.urgent && <UrgentChip />}
        <StatusChip status={ticket.status} label={ticket.status_label} />
      </div>
      <ChevronRight className="size-4 shrink-0 text-powder transition-transform group-hover:translate-x-0.5 group-hover:text-navy" aria-hidden />
    </Link>
  );
}

function Stat({ label, children, hint, to, delay }: { label: string; children: ReactNode; hint?: string; to?: string; delay: number }) {
  const body = (
    <Card className="h-full p-5 transition-shadow hover:shadow-(--shadow-lift)">
      <p className="font-display text-[34px] font-bold leading-none text-navy">{children}</p>
      <p className="mt-2 text-[14px] font-semibold text-midnight">{label}</p>
      {hint && <p className="text-[12.5px] text-muted">{hint}</p>}
    </Card>
  );
  return <Reveal delay={delay}>{to ? <Link to={to} className="block h-full no-underline">{body}</Link> : body}</Reveal>;
}

function QuickTile({ to, icon: Icon, title, text, tone }: { to: string; icon: ComponentType<{ className?: string }>; title: string; text: string; tone: string }) {
  return (
    <Link to={to} className="group flex items-center gap-3.5 rounded-[14px] border border-powder/70 bg-white p-4 no-underline shadow-(--shadow-card) transition hover:-translate-y-0.5 hover:shadow-(--shadow-lift)">
      <span className={cx("grid size-11 shrink-0 place-items-center rounded-xl transition-transform group-hover:scale-105", tone)}><Icon className="size-5" /></span>
      <span className="min-w-0"><span className="block font-semibold text-midnight">{title}</span><span className="block truncate text-[13px] text-muted">{text}</span></span>
    </Link>
  );
}

export function HomePage() {
  const { me, can, feature, office } = useSession();
  const poll = usePollInterval(20_000);
  const lead = can("dashboard.view");
  const home = useQuery({ queryKey: ["home"], queryFn: () => get<Home>("/me/home"), refetchInterval: poll });
  const dash = useQuery({ queryKey: ["dashboard", "", office], queryFn: () => get<Dashboard>("/dashboard", { location_id: office }), enabled: lead });
  const docs = useQuery({ queryKey: ["documents", "latest"], queryFn: () => get<DocumentItem[]>("/documents"), enabled: can("documents.reports") });
  // Managers and executives see the organization's open requests; everyone else their own.
  const orgOpen = useQuery({ queryKey: ["tickets", "open", "home", office], queryFn: () => get<Page<Ticket>>("/tickets", { status: "open", location_id: office, limit: 6 }), enabled: lead, refetchInterval: poll });
  const h = home.data;
  const openCount = lead ? dash.data?.open_now : h?.open_count;
  const nothingOpen = <EmptyState icon={Sparkles} title="Nothing open" text="When you need help, send a request. You can follow every step here." action={<Link to="/requests/new" className="btn-amber no-underline">{t.getHelpNow}</Link>} />;
  const support = me?.support;

  return (
    <>
      <section className="on-dark relative mb-6 overflow-hidden rounded-[18px] bg-royal px-6 py-7 text-white shadow-(--shadow-lift) sm:px-9 sm:py-9">
        <HeroBands />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <motion.p className="eyebrow eyebrow-light mb-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{me?.org?.name}</motion.p>
            <motion.h1 className="!text-white text-[30px] font-bold leading-tight sm:text-[38px]" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              {greeting()}, {firstName(me?.user.name)}
            </motion.h1>
            <p className="mt-2 max-w-xl text-white/85">
              {openCount == null ? "\u00a0" : lead
                ? (openCount ? `${openCount} open ${openCount === 1 ? "request is" : "requests are"} with the service desk.` : "No open requests right now.")
                : (openCount ? `You have ${openCount} open ${openCount === 1 ? "request" : "requests"}.` : "You have no open requests.")}
              {!!h?.approvals_waiting?.length && ` ${h.approvals_waiting.length} ${h.approvals_waiting.length === 1 ? "approval is" : "approvals are"} waiting for you.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/requests/new" className="btn-amber !px-6 !py-3.5 !text-[13px] no-underline">
              <LifeBuoy className="size-4" aria-hidden />{t.getHelpNow}
            </Link>
            {support?.phone && (
              <a href={`tel:${support.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/35 px-4 py-2.5 font-semibold text-white no-underline hover:bg-white/10">
                <Phone className="size-4" aria-hidden />{support.phone_label} {support.phone}
              </a>
            )}
          </div>
        </div>
      </section>

      {home.error && !h && <Card className="mb-6"><ErrorState error={home.error} onRetry={() => home.refetch()} /></Card>}

      {lead && (
        <div className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
          {dash.isPending ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[116px] rounded-[14px]" />) : dash.data ? (
            <>
              <Stat delay={0} label="Open requests" hint="With the service desk right now" to="/requests"><CountUp value={dash.data.open_now} /></Stat>
              <Stat delay={0.05} label="Resolved" hint={dash.data.month_label} to="/overview"><CountUp value={dash.data.resolved} /></Stat>
              <Stat delay={0.1} label="Median first reply" hint={dash.data.month_label} to="/overview">
                {dash.data.median_first_reply_minutes == null ? "–" : minutes(dash.data.median_first_reply_minutes)}
              </Stat>
              {feature("security_score") && h?.security?.score != null
                ? <Stat delay={0.15} label="Security status" hint={h.security.label ?? "From your monitoring"} to="/security"><CountUp value={h.security.score} /><span className="text-[18px] text-muted"> / 100</span></Stat>
                : <Stat delay={0.15} label="Average rating" hint={dash.data.ratings ? `${dash.data.ratings} ratings, ${dash.data.month_label}` : "No ratings yet this month"} to="/overview">
                    {dash.data.average_rating == null ? "–" : <><CountUp value={dash.data.average_rating} decimals={1} /><span className="text-[18px] text-muted"> / 5</span></>}
                  </Stat>}
            </>
          ) : <Card className="col-span-full"><ErrorState compact error={dash.error} onRetry={() => dash.refetch()} /></Card>}
        </div>
      )}

      {h?.notice && (
        <Reveal className="mb-6">
          <Link to={`/news/notices/${h.notice.id}`} className="flex items-start gap-4 rounded-[14px] border border-deepamber/30 bg-peach/45 p-5 no-underline transition hover:bg-peach/60">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/70 text-umber"><Megaphone className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="eyebrow !text-umber">Notice</span>
              <span className="mt-1 block font-display text-[19px] font-bold text-midnight">{h.notice.title}</span>
              {h.notice.body && <span className="mt-0.5 line-clamp-2 block text-midnight/80">{h.notice.body}</span>}
            </span>
            <ChevronRight className="mt-3 size-5 shrink-0 text-umber" aria-hidden />
          </Link>
        </Reveal>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[1.55fr_1fr]">
        <div className="grid gap-6">
          <Card>
            <CardTitle action={<Link to="/requests" className="text-[14px] font-semibold">See all</Link>}>Open requests</CardTitle>
            <div className="mt-3 divide-y divide-ice">
              {lead
                ? <QueryState query={orgOpen} isEmpty={(d) => d.items.length === 0} empty={nothingOpen}>{(d) => <>{d.items.map((tk) => <RequestRow key={tk.id} ticket={tk} showRequester />)}</>}</QueryState>
                : <QueryState query={home} isEmpty={(d) => !d.open_requests?.length} empty={nothingOpen}>{(d) => <>{d.open_requests!.map((tk) => <RequestRow key={tk.id} ticket={tk} />)}</>}</QueryState>}
            </div>
          </Card>

          {lead && dash.data && (
            <Reveal>
              <Card className="p-5">
                <div className="mb-5 flex items-start justify-between gap-3">
                  <div><p className="eyebrow mb-1.5">Last 8 weeks</p><h2 className="text-[19px] font-semibold">Requests per week</h2></div>
                  {dash.data.is_demo && <Chip tone="amber">{t.sampleData}</Chip>}
                </div>
                <Bars label="Requests per week" data={dash.data.weeks ?? []} highlight={(dash.data.weeks?.length ?? 1) - 1} />
              </Card>
            </Reveal>
          )}
        </div>

        <div className="grid gap-6">
          {!!h?.approvals_waiting?.length && (
            <section aria-label="Approvals waiting">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[19px] font-semibold">Waiting for your approval</h2>
                <Link to="/approvals" className="text-[14px] font-semibold">See all</Link>
              </div>
              <div className="grid gap-3">{h.approvals_waiting.slice(0, 3).map((a) => <ApprovalCard key={a.id} approval={a} compact />)}</div>
            </section>
          )}

          {h?.advisory && (
            <Reveal>
              <Link to={`/security/advisories/${h.advisory.id}`} className="card block p-5 no-underline transition hover:shadow-(--shadow-lift)">
                <div className="flex items-center gap-2">
                  <Chip tone={h.advisory.severity === "urgent" ? "red" : h.advisory.severity === "important" ? "amber" : "blue"}>
                    {h.advisory.severity === "urgent" ? "Urgent advisory" : "Security advisory"}
                  </Chip>
                  {!h.advisory.read && <Chip tone="navy">New</Chip>}
                </div>
                <p className="mt-2 font-display text-[18px] font-bold leading-snug text-navy">{h.advisory.title}</p>
                {h.advisory.summary && <p className="mt-1 text-muted">{h.advisory.summary}</p>}
              </Link>
            </Reveal>
          )}

          <section aria-label="Shortcuts" className="grid gap-3">
            <QuickTile to="/security/report" icon={MailWarning} title={t.reportSuspiciousEmail} text="Not sure about an email? Tell us." tone="bg-rose text-brick" />
            <QuickTile to="/kb" icon={BookOpen} title={t.nav.kb} text="Short guides for common questions" tone="bg-sky text-navy" />
            {feature("book_visit") && <QuickTile to="/requests/new?type=visit" icon={CalendarClock} title="Book a visit" text="Ask for a technician on site" tone="bg-mint text-forest" />}
            {can("catalog.request") && <QuickTile to="/requests/new?type=service" icon={MessageCircle} title="Ask for a new service" text="A quote or a call with your account manager" tone="bg-peach/70 text-umber" />}
            {!lead && <QuickTile to="/security" icon={ShieldCheck} title="Security center" text="Advisories and what to look for" tone="bg-ice text-navy" />}
          </section>

          {can("documents.reports") && !!docs.data?.length && (
            <Card>
              <CardTitle action={<Link to="/documents" className="text-[14px] font-semibold">See all</Link>}>Latest documents</CardTitle>
              <ul className="mt-3 divide-y divide-ice">
                {docs.data.slice(0, 3).map((d) => (
                  <li key={d.id}>
                    <Link to="/documents" className="flex items-center gap-3 px-5 py-3 no-underline hover:bg-ice/70">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-ice text-navy"><FileText className="size-4" /></span>
                      <span className="min-w-0"><span className="block truncate font-semibold text-midnight">{d.title}</span><span className="block text-[13px] text-muted">{date(d.created_at)}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
