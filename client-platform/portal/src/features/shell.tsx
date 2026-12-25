// The frame around every signed-in page: left menu, header, office switcher, inbox, user menu.
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Bell, BookOpen, Building2, CheckSquare, ChevronDown, FileBarChart, FolderOpen, Home, Inbox, Laptop, LifeBuoy,
  ListChecks, LogOut, Megaphone, Menu, MessagesSquare, Newspaper, Plus, ScrollText, Settings, ShieldAlert, ShieldCheck, Users, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Avatar, Button, Chip, cx, Logo, Modal, SampleBadge, useDialogKeys } from "@/components/ui";
import { ApiError, get, post, type Notification, type Page } from "@/lib/api";
import { ago } from "@/lib/format";
import { refreshFor, startLive, stopLive, useLive, usePollInterval, type LiveEvent } from "@/lib/live";
import { desktopBadge, desktopNotify, onDesktopNavigate } from "@/lib/desktop";
import { useSession } from "@/lib/session";
import { COMPANY, t } from "@/lib/strings";

type NavItem = { to: string; label: string; icon: ComponentType<{ className?: string }>; show?: boolean; badge?: number; end?: boolean; next?: boolean };

function useClientNav(): NavItem[] {
  const { can, feature, me } = useSession();
  return [
    { to: "/", label: t.nav.home, icon: Home, end: true },
    { to: "/requests", label: t.nav.requests, icon: LifeBuoy },
    { to: "/approvals", label: t.nav.approvals, icon: CheckSquare, badge: me?.approvals_waiting ?? 0 },
    { to: "/security", label: t.nav.security, icon: ShieldCheck },
    { to: "/documents", label: t.nav.documents, icon: FolderOpen, show: can("documents.reports") },
    { to: "/devices", label: t.nav.devices, icon: Laptop, show: can("assets.view") && feature("assets") },
    { to: "/overview", label: t.nav.overview, icon: BarChart3, show: can("dashboard.view") },
    { to: "/kb", label: t.nav.kb, icon: BookOpen },
    { to: "/news", label: t.nav.news, icon: Newspaper },
    { to: "/users", label: t.nav.users, icon: Users, show: can("users.manage") },
    { to: "/settings", label: t.nav.settings, icon: Settings },
  ].filter((i) => i.show !== false);
}

function useStaffNav(counts?: { open?: number; security?: number }): NavItem[] {
  const { can } = useSession();
  return [
    { to: "/staff", label: t.staffNav.queue, icon: ListChecks, end: true, badge: counts?.open },
    { to: "/staff/inbox", label: t.staffNav.inbox, icon: MessagesSquare },
    { to: "/staff/security", label: t.staffNav.security, icon: ShieldAlert, badge: counts?.security },
    { to: "/staff/orgs", label: t.staffNav.orgs, icon: Building2 },
    { to: "/staff/users", label: t.staffNav.users, icon: Users },
    { to: "/staff/publish", label: t.staffNav.publish, icon: Megaphone, show: can("staff.publish") || can("staff.kb") },
    { to: "/staff/approvals", label: t.staffNav.approvals, icon: CheckSquare },
    { to: "/staff/reports", label: t.staffNav.reports, icon: FileBarChart, show: can("staff.reports") },
    { to: "/staff/audit", label: t.staffNav.audit, icon: ScrollText, show: can("staff.audit") },
    { to: "/staff/settings", label: t.staffNav.settings, icon: Settings },
  ].filter((i) => i.show !== false);
}

function Menu_({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main menu" className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} onClick={onNavigate}
          className={({ isActive }) => cx("group relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-[14.5px] font-medium no-underline transition-colors",
            isActive ? "bg-white/14 text-white" : "text-white/75 hover:bg-white/8 hover:text-white")}>
          {({ isActive }) => (
            <>
              {isActive && <motion.span layoutId="nav-mark" className="absolute left-0 top-2 h-[calc(100%-16px)] w-1 rounded-r bg-amber" />}
              <item.icon className="size-[18px] shrink-0" aria-hidden />
              <span className="flex-1">{item.label}</span>
              {!!item.badge && <span className="rounded-full bg-amber px-2 text-[12px] font-bold text-midnight" aria-label={`${item.badge} waiting`}>{item.badge}</span>}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function Sidebar({ items, staff, onNavigate }: { items: NavItem[]; staff: boolean; onNavigate?: () => void }) {
  const { me } = useSession();
  return (
    <div className="on-dark relative flex h-full flex-col overflow-hidden bg-royal text-white">
      <div className="pointer-events-none absolute -right-24 -top-16 size-56 rotate-12 rounded bg-midblue/40" aria-hidden />
      <div className="pointer-events-none absolute -bottom-24 -left-20 size-56 -rotate-12 rounded bg-navy/70" aria-hidden />
      <Link to={staff ? "/staff" : "/"} className="relative px-5 pb-3 pt-6" onClick={onNavigate} aria-label={`${COMPANY}, ${staff ? "staff console" : "home"}`}>
        <Logo tone="white" className="h-9" />
      </Link>
      <p className="eyebrow eyebrow-light relative px-5 pb-3">{staff ? "Staff console" : "Client portal"}</p>
      <div className="relative flex min-h-0 flex-1 flex-col"><Menu_ items={items} onNavigate={onNavigate} /></div>
      <div className="relative border-t border-white/12 px-5 py-4 text-[13px] text-white/70">
        <p className="truncate font-semibold text-white">{staff ? COMPANY : me?.org?.name}</p>
        <p className="truncate">{me?.user.role_label}</p>
      </div>
    </div>
  );
}

function InboxBell() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { me } = useSession();
  const poll = usePollInterval(30_000);
  const [open, setOpen] = useState(false);
  const inbox = useQuery({ queryKey: ["notifications"], queryFn: () => get<Page<Notification> & { unread: number }>("/notifications", { limit: 15 }), refetchInterval: poll });
  const unread = inbox.data?.unread ?? me?.unread_notifications ?? 0;
  const markAll = useMutation({ mutationFn: () => post("/notifications/read", {}), onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }) });
  const openItem = (n: Notification) => {
    if (!n.read_at) post("/notifications/read", { ids: [n.id] }).then(() => qc.invalidateQueries({ queryKey: ["notifications"] })).catch(() => {});
    setOpen(false);
    navigate(n.link);
  };
  return (
    <Dropdown.Root open={open} onOpenChange={setOpen}>
      <Dropdown.Trigger className="relative grid size-11 place-items-center rounded-lg text-navy hover:bg-ice" aria-label={unread ? `Inbox, ${unread} unread` : "Inbox"}>
        <Bell className="size-5" />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 grid min-w-[18px] place-items-center rounded-full bg-brick px-1 text-[11px] font-bold leading-[18px] text-white animate-(--animate-pop)">{unread > 9 ? "9+" : unread}</span>}
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={8} className="z-40 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-powder bg-white shadow-(--shadow-lift) animate-(--animate-rise)">
          <div className="flex items-center justify-between px-4 py-3">
            <p className="font-display text-[17px] font-bold text-navy">Inbox</p>
            {unread > 0 && <button type="button" className="text-[13px] font-semibold text-navy underline" onClick={() => markAll.mutate()}>Mark all as read</button>}
          </div>
          <div className="max-h-[60dvh] overflow-y-auto border-t border-ice">
            {!inbox.data?.items.length ? <p className="px-4 py-8 text-center text-muted">Nothing new. Updates on your requests appear here.</p>
              : inbox.data.items.map((n) => (
                <Dropdown.Item key={n.id} onSelect={() => openItem(n)} className={cx("flex cursor-pointer gap-3 px-4 py-3 outline-none data-[highlighted]:bg-ice", !n.read_at && "bg-sky/35")}>
                  <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-amber")} aria-hidden />
                  <span className="min-w-0">
                    <span className="block font-semibold text-midnight">{n.title}</span>
                    {n.body && <span className="block truncate text-[13px] text-muted">{n.body}</span>}
                    <span className="block text-[12px] text-muted">{ago(n.created_at)}</span>
                  </span>
                </Dropdown.Item>
              ))}
          </div>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

function UserMenu({ staff }: { staff: boolean }) {
  const { me, signOut } = useSession();
  const navigate = useNavigate();
  return (
    <Dropdown.Root>
      <Dropdown.Trigger className="flex min-h-11 items-center gap-2 rounded-lg px-1.5 hover:bg-ice">
        <Avatar name={me?.user.name} />
        {/* The name a screen reader says holds the text a sighted person sees (their name and role) and then says what the button is. */}
        <span className="sr-only md:hidden">{me?.user.name}</span>
        <span className="hidden text-left leading-tight md:block">
          <span className="block max-w-36 truncate text-[14px] font-semibold text-midnight">{me?.user.name}</span>
          <span className="block max-w-36 truncate text-[12px] text-muted">{me?.user.role_label}</span>
        </span>
        <span className="sr-only">Account menu</span>
        <ChevronDown className="hidden size-4 text-muted md:block" aria-hidden />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={8} className="z-40 w-60 rounded-xl border border-powder bg-white p-1.5 shadow-(--shadow-lift) animate-(--animate-rise)">
          <div className="px-3 py-2">
            <p className="truncate font-semibold">{me?.user.name}</p>
            <p className="truncate text-[13px] text-muted">{me?.user.email}</p>
          </div>
          <Dropdown.Separator className="my-1 h-px bg-ice" />
          <Dropdown.Item onSelect={() => navigate(staff ? "/staff/settings" : "/settings")} className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-3 outline-none data-[highlighted]:bg-ice"><Settings className="size-4" />{t.nav.settings}</Dropdown.Item>
          <Dropdown.Item onSelect={() => { void signOut(); }} className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-crimson outline-none data-[highlighted]:bg-rose"><LogOut className="size-4" />{t.signOut}</Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

function OfficeSwitcher() {
  const { me, office, setOffice, can } = useSession();
  const offices = me?.org?.locations ?? [];
  const mine = me?.user.scope === "locations" ? offices.filter((o) => me.user.location_ids?.includes(o.id)) : offices;
  if (!can("ticket.org") || mine.length < 2) return null;
  return (
    <label className="hidden items-center gap-2 sm:flex">
      <Building2 className="size-4 text-muted" aria-hidden />
      <span className="sr-only">Office</span>
      <select value={office} onChange={(e) => setOffice(e.target.value)} className="field !w-auto !py-2 pr-8 text-[14px] font-semibold">
        <option value="">{t.allOffices}</option>
        {mine.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  );
}

/** Caller identity check: the service desk asks this person to confirm that it is them. */
function IdentityCheck() {
  const qc = useQueryClient();
  const poll = usePollInterval(15_000);
  const q = useQuery({ queryKey: ["verification"], queryFn: () => get<{ items: { id: string; requested_by: string; ticket_number?: number | null }[] }>("/verifications"), refetchInterval: poll });
  const item = q.data?.items[0];
  const answer = useMutation({
    mutationFn: (confirm: boolean) => post<{ detail: string }>(`/verifications/${item!.id}/answer`, { confirm }),
    onSuccess: (r) => { toast.success(r.detail); qc.invalidateQueries({ queryKey: ["verification"] }); },
    onError: (e) => { toast.error(e instanceof ApiError ? e.message : "Please try again."); qc.invalidateQueries({ queryKey: ["verification"] }); },
  });
  return (
    <Modal open={!!item} onClose={() => qc.setQueryData(["verification"], { items: [] })} title="Is this really you?"
      description={`${item?.requested_by ?? "The service desk"} is on a call${item?.ticket_number ? ` about request #${item.ticket_number}` : ""} and asks you to confirm that it is you.`}>
      <p className="mb-5 text-muted">Confirm only if you are talking to the service desk right now.</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="success" block loading={answer.isPending && answer.variables === true} onClick={() => answer.mutate(true)}>Yes, it is me</Button>
        <Button variant="outline" block loading={answer.isPending && answer.variables === false} onClick={() => answer.mutate(false)}>This is not me</Button>
      </div>
    </Modal>
  );
}

export function Shell({ staff = false }: { staff?: boolean }) {
  const qc = useQueryClient();
  const { me } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawer, setDrawer] = useState(false);
  const menu = useDialogKeys(drawer, () => setDrawer(false));
  const counts = useQuery({ queryKey: ["queue-counts"], queryFn: () => get<{ open: number; security: number }>("/staff/queue/counts"), enabled: staff, refetchInterval: usePollInterval(20_000) });
  const clientItems = useClientNav();
  const staffItems = useStaffNav(counts.data);
  const items = staff ? staffItems : clientItems;

  useEffect(() => { startLive(); return stopLive; }, []);
  useEffect(() => { setDrawer(false); }, [location.pathname]);
  useLive(useCallback((e: LiveEvent) => {
    refreshFor(qc, e);
    if (e.type === "notification.new" && e.title) {
      toast(e.title, { description: e.body || undefined, action: e.link ? { label: "Open", onClick: () => navigate(e.link!) } : undefined });
      if (staff) staffAlert(e);
      else desktopNotify(e.title, e.body ?? "", e.link ?? "/");       // the desktop app shows it when its window is closed
    }
  }, [qc, navigate, staff]));
  // Desktop app: the tray menu, the Get help shortcut and a clicked notification open a screen here.
  useEffect(() => onDesktopNavigate((path) => navigate(path)), [navigate]);
  const waitingForMe = (me?.unread_notifications ?? 0) + (me?.approvals_waiting ?? 0);
  useEffect(() => { desktopBadge(waitingForMe); }, [waitingForMe]);

  return (
    <div className="min-h-dvh lg:pl-64">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:font-semibold">Skip to the content</a>
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 lg:block"><Sidebar items={items} staff={staff} /></aside>
      <AnimatePresence>
        {drawer && (
          <motion.div className="no-print fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-midnight/50" onClick={() => setDrawer(false)} aria-hidden />
            <motion.div ref={menu} className="absolute inset-y-0 left-0 w-[min(84vw,300px)] shadow-(--shadow-lift)" initial={{ x: -320 }} animate={{ x: 0 }} exit={{ x: -320 }} transition={{ type: "spring", stiffness: 360, damping: 36 }} role="dialog" aria-modal aria-label="Menu">
              <Sidebar items={items} staff={staff} onNavigate={() => setDrawer(false)} />
              <button type="button" className="absolute right-3 top-4 grid size-10 place-items-center rounded-lg text-white hover:bg-white/15" aria-label="Close the menu" onClick={() => setDrawer(false)}><X /></button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-powder/70 bg-white/92 px-3 backdrop-blur sm:px-6">
        <button type="button" className="grid size-11 place-items-center rounded-lg text-navy hover:bg-ice lg:hidden" aria-label="Open the menu" onClick={() => setDrawer(true)}><Menu className="size-5" /></button>
        <Link to={staff ? "/staff" : "/"} className="lg:hidden" aria-label={COMPANY}><Logo mark className="h-8" /></Link>
        {!staff && <OfficeSwitcher />}
        {/* On a narrow screen the label is on the strip below instead (a plain "hidden" would lose against the chip's own display). */}
        {me?.org?.is_demo && <SampleBadge className="max-sm:hidden" />}
        {staff && me?.demo_mode && <Chip tone="amber" className="max-sm:hidden">Demo</Chip>}
        <div className="flex-1" />
        {!staff && (
          <Link to="/requests/new" className="btn-amber !px-3.5 !py-2.5 no-underline sm:!px-5" aria-label={t.newRequest}>
            <Plus className="size-4" aria-hidden /><span className="hidden sm:inline">{t.newRequest}</span>
          </Link>
        )}
        <InboxBell />
        <UserMenu staff={staff} />
      </header>
      {/* On a narrow screen the label has no room in the bar, so it gets a line of its own: sample data is always labelled. */}
      {(me?.org?.is_demo || (staff && me?.demo_mode)) && (
        <p className="no-print border-b border-peach bg-peach/60 px-3 py-1 text-center text-[12px] font-bold tracking-wide text-umber sm:hidden" data-testid="sample-strip">
          {me?.org?.is_demo ? t.sampleData : "Demo"}
        </p>
      )}

      <main id="main" className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <PageMotion key={location.pathname}><Outlet /></PageMotion>
      </main>
      {!staff && <IdentityCheck />}
    </div>
  );
}

function PageMotion({ children }: { children: ReactNode }) {
  return <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: "easeOut" }}>{children}</motion.div>;
}

/** Staff console: a short sound and a browser notification for new requests and messages. */
let audio: AudioContext | null = null;
function staffAlert(e: LiveEvent) {
  try {
    audio ??= new AudioContext();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, audio.currentTime);
    osc.frequency.setValueAtTime(1175, audio.currentTime + 0.12);
    gain.gain.setValueAtTime(0.0001, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, audio.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.4);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.42);
  } catch { /* sound is a nicety; the toast and the badge still show */ }
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    new Notification(e.title ?? COMPANY, { body: e.body, tag: e.link, icon: "/icons/icon-192.png" });
  }
}

export function NotFound() {
  return (
    <div className="grid min-h-[50dvh] place-items-center text-center">
      <div>
        <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-white text-navy shadow-(--shadow-card)"><Inbox className="size-7" /></div>
        <h1 className="text-[28px] font-bold">We could not find that page</h1>
        <p className="mt-2 text-muted">It may have moved, or you may not have access to it.</p>
        <Link to="/" className="btn-amber mt-6 no-underline">Back to Home</Link>
      </div>
    </div>
  );
}
