// The small set of building blocks every page uses. Look and motion follow the website.
import * as Dialog from "@radix-ui/react-dialog";
import * as Switch from "@radix-ui/react-switch";
import clsx from "clsx";
import { AlertTriangle, ArrowRight, Inbox, Loader2, Lock, RefreshCw, WifiOff, X } from "lucide-react";
import { animate, motion, useInView, useReducedMotion } from "motion/react";
import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ComponentType,
  type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { ApiError } from "@/lib/api";
import { initials } from "@/lib/format";
import { t } from "@/lib/strings";
import logoIconNavy from "@/assets/logo-icon-navy.png";
import logoIconWhite from "@/assets/logo-icon-white.png";
import logoNavy from "@/assets/logo-navy.webp";
import logoWhite from "@/assets/logo-white.webp";

export const cx = clsx;

// ----------------------------------------------------------------------------------- logo
export function Logo({ tone = "navy", mark = false, className }: { tone?: "navy" | "white"; mark?: boolean; className?: string }) {
  const src = mark ? (tone === "white" ? logoIconWhite : logoIconNavy) : tone === "white" ? logoWhite : logoNavy;
  return <img src={src} alt="Intrinsic Technology Group" className={cx(mark ? "h-9 w-auto" : "h-10 w-auto", className)} />;
}

// --------------------------------------------------------------------------------- buttons
type Variant = "amber" | "navy" | "outline" | "ghost" | "success" | "danger" | "quiet";
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant; size?: "sm" | "md"; loading?: boolean; icon?: ComponentType<{ className?: string }>; arrow?: boolean; block?: boolean;
};

const VARIANTS: Record<Exclude<Variant, "amber">, string> = {
  navy: "bg-navy text-white hover:bg-royal shadow-sm",
  outline: "border border-powder bg-white text-navy hover:border-navy hover:bg-ice",
  ghost: "text-navy hover:bg-navy/8",
  success: "bg-forest text-white hover:brightness-110 shadow-sm",
  danger: "bg-brick text-white hover:brightness-110 shadow-sm",
  quiet: "bg-ice text-midnight hover:bg-powder/60",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "navy", size = "md", loading, icon: Icon, arrow, block, className, children, disabled, type = "button", ...rest }, ref) {
  const base = variant === "amber"
    ? cx("btn-amber", size === "sm" && "!px-3.5 !py-2 !text-[11px]")
    : cx("inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-all duration-150 active:translate-y-px disabled:opacity-55",
      size === "sm" ? "min-h-9 px-3 py-1.5 text-[13px]" : "min-h-11 px-4 py-2.5 text-[14px]", VARIANTS[variant]);
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      className={cx(base, block && "w-full", className)} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : Icon ? <Icon className="size-4 shrink-0" aria-hidden /> : null}
      <span>{children}</span>
      {arrow && !loading && (
        <span className="grid size-5 place-items-center rounded bg-midnight/10" aria-hidden><ArrowRight className="size-3.5" /></span>
      )}
    </button>
  );
});

// ----------------------------------------------------------------------------------- cards
export function Card({ className, children, as: Tag = "section", ...rest }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" | "li" } & Record<string, unknown>) {
  return <Tag className={cx("card", className)} {...rest}>{children}</Tag>;
}

export function CardTitle({ children, action, eyebrow }: { children: ReactNode; action?: ReactNode; eyebrow?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5">
      <div>
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h2 className="text-[19px] font-semibold leading-tight">{children}</h2>
      </div>
      {action}
    </div>
  );
}

// ----------------------------------------------------------------------------------- chips
export type Tone = "blue" | "amber" | "green" | "red" | "grey" | "navy";
const TONES: Record<Tone, string> = {
  blue: "bg-sky text-navy", amber: "bg-peach text-umber", green: "bg-mint text-forest", red: "bg-rose text-crimson",
  grey: "bg-ice text-muted ring-1 ring-inset ring-powder", navy: "bg-navy text-white",
};
export function Chip({ tone = "grey", children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold", TONES[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

const STATUS_TONE: Record<string, Tone> = {
  received: "grey", assigned: "blue", in_progress: "blue", waiting_on_client: "amber", resolved: "green", closed: "green",
  cancelled: "grey", waiting: "amber", approved: "green", declined: "red",
};
export function StatusChip({ status, label }: { status: string; label: string }) {
  return <Chip tone={label === "Waiting for approval" ? "amber" : STATUS_TONE[status] ?? "grey"}>{label}</Chip>;
}
export const UrgentChip = () => <Chip tone="amber" dot>Urgent</Chip>;
export const SampleBadge = ({ className }: { className?: string }) => <Chip tone="amber" className={className}>{t.sampleData}</Chip>;

// ---------------------------------------------------------------------------------- fields
export function Field({ label, hint, error, children, optional }: { label: string; hint?: string; error?: string | null; children: (ids: { id: string; describedBy?: string; invalid?: boolean }) => ReactNode; optional?: boolean }) {
  const id = useId();
  const noteId = id + "-note";
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between text-[13px] font-semibold text-midnight">
        <span>{label}</span>
        {optional && <span className="font-normal text-muted">Optional</span>}
      </label>
      {children({ id, describedBy: hint || error ? noteId : undefined, invalid: !!error })}
      {(error || hint) && (
        <p id={noteId} className={cx("mt-1.5 text-[13px]", error ? "font-medium text-brick" : "text-muted")} role={error ? "alert" : undefined}>
          {error || hint}
        </p>
      )}
    </div>
  );
}
type Ids = { id?: string; describedBy?: string; invalid?: boolean };
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { ids?: Ids }>(function Input({ ids, className, ...rest }, ref) {
  return <input ref={ref} id={ids?.id} aria-describedby={ids?.describedBy} aria-invalid={ids?.invalid || undefined} className={cx("field", className)} {...rest} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { ids?: Ids }>(function Textarea({ ids, className, ...rest }, ref) {
  return <textarea ref={ref} id={ids?.id} aria-describedby={ids?.describedBy} aria-invalid={ids?.invalid || undefined} className={cx("field min-h-28 resize-y", className)} {...rest} />;
});
export function Select({ ids, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { ids?: Ids }) {
  return <select id={ids?.id} aria-describedby={ids?.describedBy} className={cx("field appearance-auto pr-8", className)} {...rest}>{children}</select>;
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <Switch.Root checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label}
      className="relative h-7 w-12 shrink-0 rounded-full bg-powder transition-colors data-[state=checked]:bg-forest disabled:opacity-50">
      <Switch.Thumb className="block size-5.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[23px]" />
    </Switch.Root>
  );
}

// ---------------------------------------------------------------------------------- states
export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cx("size-5 animate-spin text-navy", className)} aria-label={t.loading} />;
export const Skeleton = ({ className }: { className?: string }) => <div className={cx("skeleton", className)} aria-hidden />;
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-ice" role="status" aria-label={t.loading}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-3 w-3/5" /></div>
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, text, action }: { icon?: ComponentType<{ className?: string }>; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-ice text-navy animate-(--animate-float)"><Icon className="size-6" /></div>
      <h3 className="text-[17px] font-semibold">{title}</h3>
      {text && <p className="mt-1 max-w-sm text-muted">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const offline = error instanceof ApiError && error.status === 0;
  // "No access" and "not found" are answers, not faults: asking again cannot change them, so no "Try again" and no red.
  const final = error instanceof ApiError && (error.status === 403 || error.status === 404);
  const calm = offline || final;
  const message = error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
  const Icon = offline ? WifiOff : final ? Lock : AlertTriangle;
  return (
    <div className={cx("flex flex-col items-center text-center", compact ? "px-4 py-6" : "px-6 py-12")} role="alert">
      <div className={cx("mb-3 grid size-12 place-items-center rounded-2xl", calm ? "bg-ice text-navy" : "bg-rose text-brick")}><Icon className="size-5" /></div>
      <p className="max-w-sm font-medium text-midnight">{message}</p>
      {onRetry && !final && <Button variant="outline" size="sm" icon={RefreshCw} className="mt-4" onClick={onRetry}>{t.tryAgain}</Button>}
    </div>
  );
}

/** Loading, error and empty handling for one query, so every list shows all four states. */
export function QueryState<T>({ query, children, empty, skeleton, isEmpty }: {
  query: { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown };
  children: (data: T) => ReactNode; empty?: ReactNode; skeleton?: ReactNode; isEmpty?: (data: T) => boolean;
}) {
  if (query.isPending) return <>{skeleton ?? <ListSkeleton />}</>;
  if (query.error && query.data === undefined) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  const data = query.data as T;
  const nothing = isEmpty ? isEmpty(data) : Array.isArray(data) && data.length === 0;
  if (nothing && empty) return <>{empty}</>;
  return <>{children(data)}</>;
}

export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
  return <p role="alert" className="flex items-start gap-2 rounded-lg bg-rose px-3.5 py-2.5 text-[14px] font-medium text-crimson"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{message}</p>;
}

// ---------------------------------------------------------------------------------- layout
export function PageHeader({ eyebrow, title, subtitle, actions, sample }: { eyebrow?: string; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; sample?: boolean }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4 animate-(--animate-rise)">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="flex flex-wrap items-center gap-3 text-[28px] font-bold leading-tight sm:text-[32px]">{title}{sample && <SampleBadge />}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Avatar({ name, tone = "navy", size = "md" }: { name?: string | null; tone?: "navy" | "amber" | "ice"; size?: "sm" | "md" | "lg" }) {
  const tones = { navy: "bg-navy text-white", amber: "bg-peach text-umber", ice: "bg-sky text-navy" };
  const sizes = { sm: "size-7 text-[11px]", md: "size-9 text-[13px]", lg: "size-12 text-[16px]" };
  return <span className={cx("grid shrink-0 place-items-center rounded-full font-bold", tones[tone], sizes[size])} aria-hidden>{initials(name)}</span>;
}

// Where the keyboard focus was before a dialog took it, so that closing the dialog can give it back.
// (Asking "what has the focus now" when the dialog opens is too late: a field with autoFocus has it by then.)
let focusOutsideDialogs: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener("focusin", (e) => {
    if (e.target instanceof HTMLElement && !e.target.closest('[role="dialog"]')) focusOutsideDialogs = e.target;
  }, true);
}
function giveFocusBack() {
  if (focusOutsideDialogs?.isConnected) focusOutsideDialogs.focus();
}

/** For a dialog drawn by hand (the picture viewer, the menu on a narrow screen): Escape closes it, Tab stays inside
 *  it, the focus moves in when it opens and goes back to where it was when it closes. Put the returned ref on the dialog. */
export function useDialogKeys<T extends HTMLElement = HTMLDivElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T | null>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const stops = () => Array.from(ref.current?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), video[controls], audio[controls], [tabindex]:not([tabindex="-1"])') ?? [])
      .filter((el) => !el.hidden && el.getAttribute("aria-hidden") !== "true");
    const moveIn = window.setTimeout(() => { if (!ref.current?.contains(document.activeElement)) stops()[0]?.focus(); }, 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); return; }
      if (e.key !== "Tab") return;
      const list = stops();
      if (!list.length) { e.preventDefault(); return; }
      const first = list[0], last = list[list.length - 1], active = document.activeElement;
      if (!ref.current?.contains(active)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => { window.clearTimeout(moveIn); document.removeEventListener("keydown", onKey, true); giveFocusBack(); };
  }, [open]);
  return ref;
}

export function Modal({ open, onClose, title, description, children, wide }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-midnight/45 backdrop-blur-[2px] data-[state=open]:animate-(--animate-pop)" />
        <Dialog.Content aria-describedby={description ? undefined : undefined}
          onOpenAutoFocus={(e) => {
            // Start in the first field when there is one; otherwise the default applies (the Close button).
            const first = (e.currentTarget as HTMLElement).querySelector<HTMLElement>("input:not([type=hidden]):not([type=file]):not([disabled]), select:not([disabled]), textarea:not([disabled])");
            if (first) { e.preventDefault(); first.focus(); }
          }}
          onCloseAutoFocus={(e) => { e.preventDefault(); giveFocusBack(); }}
          className={cx("fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-6 shadow-(--shadow-lift) data-[state=open]:animate-(--animate-rise)", wide ? "max-w-2xl" : "max-w-md")}>
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="font-display text-[22px] font-bold text-navy">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-1 text-muted">{description}</Dialog.Description> : <Dialog.Description className="sr-only">{title}</Dialog.Description>}
            </div>
            <Dialog.Close className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-ice" aria-label={t.close}><X className="size-5" /></Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (value: T) => void; items: { value: T; label: string; count?: number }[]; label: string }) {
  // The usual keyboard rules for tabs: Tab reaches the chosen tab, the arrow keys (and Home, End) move between tabs.
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const at = Math.max(0, items.findIndex((item) => item.value === value));
    const to = e.key === "ArrowRight" ? (at + 1) % items.length : e.key === "ArrowLeft" ? (at - 1 + items.length) % items.length
      : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : -1;
    if (to < 0 || !items.length) return;
    e.preventDefault();
    onChange(items[to].value);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-powder/70">
      {items.map((item) => (
        <button key={item.value} role="tab" type="button" aria-selected={value === item.value} tabIndex={value === item.value ? 0 : -1} onClick={() => onChange(item.value)}
          className={cx("relative whitespace-nowrap rounded-lg px-3.5 py-2 text-[14px] font-semibold transition-colors", value === item.value ? "text-white" : "text-muted hover:text-navy")}>
          {value === item.value && <motion.span layoutId={label} className="absolute inset-0 rounded-lg bg-navy" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          <span className="relative">{item.label}{item.count ? <span className={cx("ml-1.5 rounded-full px-1.5 text-[11px]", value === item.value ? "bg-white/20" : "bg-peach text-umber")}>{item.count}</span> : null}</span>
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------- motion
/** Fades and lifts its children into place when they scroll into view (the website's reveal). */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

/** Counts up to a number once it is on screen (the website's count-up). */
export function CountUp({ value, decimals = 0, suffix = "" }: { value: number; decimals?: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  useEffect(() => {
    if (!inView || reduce) { if (reduce) setShown(value); return; }
    const controls = animate(0, value, { duration: 0.9, ease: [0.22, 1, 0.36, 1], onUpdate: setShown });
    return () => controls.stop();
  }, [inView, value, reduce]);
  return <span ref={ref}>{shown.toFixed(decimals)}{suffix}</span>;
}

/** The website's hero background: translucent bands, an amber square and small crosses. */
export function HeroBands({ dense }: { dense?: boolean }) {
  return (
    <div className="hero-bands" aria-hidden>
      <i className="animate-(--animate-drift)" style={{ right: "-6%", top: "-18%", width: "46%", height: "62%", background: "rgb(26 95 168 / 0.55)", transform: "rotate(18deg)" }} />
      <i className="animate-(--animate-drift)" style={{ right: "12%", bottom: "-30%", width: "34%", height: "70%", background: "rgb(144 169 153 / 0.28)", animationDelay: "-6s" }} />
      <i style={{ left: "-10%", bottom: "-34%", width: "40%", height: "60%", background: "rgb(8 76 152 / 0.7)", transform: "rotate(-14deg)" }} />
      <i className="animate-(--animate-float)" style={{ right: "9%", top: "16%", width: 22, height: 22, background: "#faaf6a" }} />
      {dense && <i className="animate-(--animate-float)" style={{ left: "14%", top: "58%", width: 12, height: 12, background: "#f2a91c", animationDelay: "-3s" }} />}
      <span className="sparkle" style={{ right: "31%", top: "13%" }} />
      <span className="sparkle" style={{ right: "3%", bottom: "14%", opacity: 0.45 }} />
      {dense && <span className="sparkle" style={{ left: "44%", top: "9%", opacity: 0.35 }} />}
    </div>
  );
}
