// Pieces shared by the client area and the staff console: timeline, files, chat, ratings, charts.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCheck, FileText, Film, ImageIcon, Mic, Paperclip, Send, Star, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError, fileUrl, get, post, upload, type Attachment, type ChatMessage, type TicketDetail } from "@/lib/api";
import { fileSize, smart, time } from "@/lib/format";
import { sendTyping, useLive, usePollInterval, type LiveEvent } from "@/lib/live";
import { useSession } from "@/lib/session";
import { Avatar, Button, cx, ErrorState, Spinner, useDialogKeys } from "./ui";

// ------------------------------------------------------------------------------- timeline
export function Timeline({ steps }: { steps: NonNullable<TicketDetail["timeline"]> }) {
  return (
    <ol className="relative">
      {steps.map((step, i) => (
        <motion.li key={step.key} className="relative flex gap-4 pb-6 last:pb-0" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.08 * i, duration: 0.35 }}>
          {i < steps.length - 1 && <span className={cx("absolute left-[11px] top-6 h-[calc(100%-18px)] w-0.5", step.state === "done" ? "bg-success" : "bg-powder")} aria-hidden />}
          <span className={cx("relative z-10 mt-0.5 grid size-6 shrink-0 place-items-center rounded-full",
            step.state === "done" ? "bg-success text-white" : step.state === "current" ? "bg-navy animate-(--animate-pulse-node)" : "border-2 border-powder bg-white")}>
            {step.state === "done" ? <Check className="size-3.5" strokeWidth={3} /> : step.state === "current" ? <span className="size-2 rounded-full bg-white" /> : null}
          </span>
          <div className="min-w-0">
            <p className={cx("font-semibold", step.state === "todo" ? "text-muted" : "text-midnight")}>
              {step.label}
              <span className="sr-only">{step.state === "done" ? " (done)" : step.state === "current" ? " (current step)" : " (not yet)"}</span>
            </p>
            <p className="text-[13px] text-muted">{[step.at ? smart(step.at) + (smart(step.at) === time(step.at) ? "" : `, ${time(step.at)}`) : null, step.detail].filter(Boolean).join(" · ")}</p>
          </div>
        </motion.li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------------------------- files
const KIND_ICON = { image: ImageIcon, video: Film, audio: Mic, file: FileText } as const;

function useProtectedUrl(att: Attachment, wanted: boolean) {
  // Files need the session cookie, which <img src> on another origin would not send, so they
  // are read through the API client and shown from memory.
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    let made: string | null = null;
    fetch(fileUrl(att.url), { credentials: "include" })
      .then((r) => (r.ok ? r.blob() : Promise.reject(r)))
      .then((blob) => { if (alive) { made = URL.createObjectURL(blob); setUrl(made); } })
      .catch(() => { /* the tile shows the file name instead */ });
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [att.url, wanted]);
  return url;
}

export function AttachmentTile({ att }: { att: Attachment }) {
  const Icon = KIND_ICON[att.kind];
  const [open, setOpen] = useState(false);
  const viewer = useDialogKeys(open, () => setOpen(false));
  const preview = useProtectedUrl(att, att.kind === "image");
  const full = useProtectedUrl(att, open && att.kind !== "image");
  const src = att.kind === "image" ? preview : full;
  const label = att.name ?? { image: "Photo", video: "Video", audio: "Voice note", file: "Document" }[att.kind];
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="group flex w-40 items-center gap-2.5 overflow-hidden rounded-xl border border-powder bg-white p-2 text-left transition hover:border-navy hover:shadow-(--shadow-card)">
        {att.kind === "image" && preview
          ? <img src={preview} alt="" className="size-11 rounded-lg object-cover" />
          : <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-ice text-navy"><Icon className="size-5" /></span>}
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold text-midnight">{label}</span>
          <span className="block text-[12px] text-muted">{att.duration_seconds ? `${Math.round(att.duration_seconds)} s · ` : ""}{fileSize(att.size)}</span>
        </span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div ref={viewer} className="on-dark fixed inset-0 z-50 grid place-items-center bg-midnight/80 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setOpen(false)} role="dialog" aria-modal aria-label={label}>
            <button type="button" className="absolute right-4 top-4 grid size-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25" aria-label="Close" onClick={() => setOpen(false)}><X /></button>
            <div onClick={(e) => e.stopPropagation()} className="max-h-full max-w-4xl">
              {!src ? <Spinner className="size-8 text-white" />
                : att.kind === "image" ? <img src={src} alt={label} className="max-h-[86dvh] rounded-xl" />
                : att.kind === "video" ? <video src={src} controls autoPlay className="max-h-[86dvh] rounded-xl" />
                : att.kind === "audio" ? <audio src={src} controls autoPlay className="w-80" />
                : <a href={src} download={att.name ?? "document.pdf"} className="btn-amber">Download {label}</a>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export type PendingFile = { key: string; file: File; progress: number; done?: Attachment; error?: string };

/** Choose files, upload them right away with a progress bar, and report the finished ones. */
export function useUploads(orgId?: string) {
  const [files, setFiles] = useState<PendingFile[]>([]);
  const add = useCallback((list: FileList | File[]) => {
    for (const file of Array.from(list).slice(0, 10)) {
      const key = `${file.name}-${file.size}-${Math.random().toString(16).slice(2)}`;
      setFiles((all) => [...all, { key, file, progress: 0 }]);
      upload(file, (p) => setFiles((all) => all.map((f) => (f.key === key ? { ...f, progress: p } : f))), orgId)
        .then((done) => setFiles((all) => all.map((f) => (f.key === key ? { ...f, progress: 1, done } : f))))
        .catch((e: ApiError) => setFiles((all) => all.map((f) => (f.key === key ? { ...f, error: e.message } : f))));
    }
  }, [orgId]);
  const remove = useCallback((key: string) => setFiles((all) => all.filter((f) => f.key !== key)), []);
  const clear = useCallback(() => setFiles([]), []);
  const busy = files.some((f) => !f.done && !f.error);
  const ids = files.filter((f) => f.done).map((f) => f.done!.id);
  return { files, add, remove, clear, busy, ids };
}

export const ACCEPT = "image/jpeg,image/png,image/heic,video/mp4,video/quicktime,audio/mp4,audio/x-m4a,application/pdf";

export function UploadList({ files, onRemove }: { files: PendingFile[]; onRemove: (key: string) => void }) {
  if (!files.length) return null;
  return (
    <ul className="space-y-2">
      {files.map((f) => (
        <li key={f.key} className={cx("flex items-center gap-3 rounded-lg border px-3 py-2", f.error ? "border-brick/40 bg-rose" : "border-powder bg-white")}>
          <Paperclip className="size-4 shrink-0 text-muted" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold">{f.file.name}</p>
            {f.error ? <p className="text-[12px] font-medium text-brick" role="alert">{f.error}</p>
              : f.done ? <p className="text-[12px] text-forest">Ready · {fileSize(f.done.size)}</p>
              : <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ice" role="progressbar" aria-valuenow={Math.round(f.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Uploading ${f.file.name}`}>
                  <div className="h-full rounded-full bg-navy transition-[width] duration-200" style={{ width: `${Math.max(4, f.progress * 100)}%` }} />
                </div>}
          </div>
          <button type="button" className="grid size-8 place-items-center rounded-md text-muted hover:bg-ice" aria-label={`Remove ${f.file.name}`} onClick={() => onRemove(f.key)}><X className="size-4" /></button>
        </li>
      ))}
    </ul>
  );
}

// ----------------------------------------------------------------------------------- chat
export function Chat({ ticketId, closed, orgId, placeholder = "Write a message", seed }: { ticketId: string; closed?: boolean; orgId?: string; placeholder?: string; seed?: { text: string; n: number } }) {
  const qc = useQueryClient();
  const poll = usePollInterval();
  const messages = useQuery({ queryKey: ["messages", ticketId], queryFn: () => get<ChatMessage[]>(`/tickets/${ticketId}/messages`), refetchInterval: poll });
  const [text, setText] = useState(() => sessionStorage.getItem("draft:" + ticketId) ?? "");
  const [typing, setTyping] = useState<string | null>(null);
  const myId = useSession().me?.user.id;
  const uploads = useUploads(orgId);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);

  // A template chosen by staff is put into the box, ready to edit.
  useEffect(() => { if (seed?.n) setText(seed.text); }, [seed?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  // Typed text is never lost: it is kept for this tab until it is sent.
  useEffect(() => { sessionStorage.setItem("draft:" + ticketId, text); }, [text, ticketId]);
  const count = messages.data?.length ?? 0;
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [count, typing]);
  const unreadFromOthers = messages.data?.some((m) => !m.mine) ?? false;
  useEffect(() => {
    if (count && unreadFromOthers) post(`/tickets/${ticketId}/read`).then(() => qc.invalidateQueries({ queryKey: ["tickets"] })).catch(() => {});
  }, [count, unreadFromOthers, ticketId, qc]);
  useLive(useCallback((e: LiveEvent) => {
    if (e.ticket_id !== ticketId) return;
    // Only someone else's typing is shown, never one's own (in this window or in another one).
    if (e.type === "typing" && e.user_id !== myId) { setTyping(e.name ?? "Someone"); window.setTimeout(() => setTyping(null), 3500); }
    if (e.type === "message.new") setTyping(null);
  }, [ticketId, myId]));

  const send = useMutation({
    mutationFn: () => post<ChatMessage>(`/tickets/${ticketId}/messages`, { text: text.trim(), attachment_ids: uploads.ids }),
    onSuccess: () => {
      setText(""); uploads.clear(); sessionStorage.removeItem("draft:" + ticketId);
      qc.invalidateQueries({ queryKey: ["messages", ticketId] }); qc.invalidateQueries({ queryKey: ["ticket", ticketId] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "The message was not sent. Please try again."),
  });
  const canSend = (text.trim().length > 0 || uploads.ids.length > 0) && !uploads.busy && !send.isPending;

  return (
    <div className="flex h-full min-h-80 flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5" aria-live="polite" aria-label="Messages">
        {messages.isPending ? <div className="grid h-full place-items-center"><Spinner /></div>
          : messages.error && !messages.data ? <ErrorState compact error={messages.error} onRetry={() => messages.refetch()} />
          : count === 0 ? <p className="py-10 text-center text-muted">No messages yet. Write to us here and we answer in this chat.</p>
          : messages.data!.map((m) => <Bubble key={m.id} m={m} />)}
        {typing && <p className="text-[13px] italic text-muted">{typing} is typing…</p>}
        <div ref={endRef} />
      </div>
      {closed ? <p className="border-t border-ice px-5 py-4 text-center text-muted">This request is closed. Please send a new request if you need more help.</p> : (
        <form className="border-t border-ice p-3 sm:p-4" onSubmit={(e) => { e.preventDefault(); if (canSend) send.mutate(); }}>
          <UploadList files={uploads.files} onRemove={uploads.remove} />
          <div className="mt-2 flex items-end gap-2">
            <input ref={fileRef} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} aria-label="Add a photo, a video, a voice note or a PDF" onChange={(e) => { if (e.target.files) uploads.add(e.target.files); e.target.value = ""; }} />
            <button type="button" className="grid size-11 shrink-0 place-items-center rounded-lg text-navy hover:bg-ice" aria-label="Add a photo, video, voice note or PDF" onClick={() => fileRef.current?.click()}><Paperclip className="size-5" /></button>
            <textarea value={text} rows={1} placeholder={placeholder} aria-label={placeholder} className="field max-h-40 min-h-11 flex-1 resize-none"
              onChange={(e) => { setText(e.target.value); if (Date.now() - lastTyping.current > 2500) { lastTyping.current = Date.now(); sendTyping(ticketId); } }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (canSend) send.mutate(); } }} />
            <Button type="submit" variant="navy" icon={Send} loading={send.isPending} disabled={!canSend} aria-label="Send message">Send</Button>
          </div>
        </form>
      )}
    </div>
  );
}

function Bubble({ m }: { m: ChatMessage }) {
  return (
    <motion.div className={cx("flex items-end gap-2", m.mine && "flex-row-reverse")} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
      {!m.mine && <Avatar name={m.sender.name} size="sm" tone={m.sender.kind === "staff" ? "navy" : "ice"} />}
      <div className={cx("max-w-[78%]", m.mine && "items-end text-right")}>
        {!m.mine && <p className="mb-0.5 text-[12px] font-semibold text-muted">{m.sender.name}</p>}
        <div className={cx("inline-block rounded-2xl px-3.5 py-2.5 text-left shadow-sm", m.mine ? "rounded-br-md bg-navy text-white" : "rounded-bl-md border border-powder/70 bg-white")}>
          {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
          {!!m.attachments?.length && <div className={cx("flex flex-wrap gap-2", m.text && "mt-2")}>{m.attachments.map((a) => <AttachmentTile key={a.id} att={a} />)}</div>}
        </div>
        <p className="mt-1 flex items-center gap-1 text-[11px] text-muted" style={{ justifyContent: m.mine ? "flex-end" : "flex-start" }}>
          {smart(m.created_at) === time(m.created_at) ? time(m.created_at) : `${smart(m.created_at)}, ${time(m.created_at)}`}
          {m.mine && (m.seen ? <><CheckCheck className="size-3.5 text-success" /><span>Seen</span></> : <><Check className="size-3.5" /><span>Sent</span></>)}
        </p>
      </div>
    </motion.div>
  );
}

// -------------------------------------------------------------------------------- ratings
export function Stars({ value, onChange, size = "lg" }: { value: number; onChange?: (value: number) => void; size?: "sm" | "lg" }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  const labels = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
  if (!onChange) {
    return <span className="inline-flex gap-0.5" role="img" aria-label={`${value} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cx(size === "lg" ? "size-6" : "size-4", n <= value ? "fill-gold text-gold" : "text-powder")} />)}</span>;
  }
  return (
    <div role="radiogroup" aria-label="Your rating" className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <motion.button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} of 5: ${labels[n]}`} whileTap={{ scale: 0.85 }}
          className="grid size-11 place-items-center rounded-lg hover:bg-ice" onMouseEnter={() => setHover(n)} onFocus={() => setHover(n)} onBlur={() => setHover(0)} onClick={() => onChange(n)}>
          <Star className={cx("size-8 transition-colors", n <= shown ? "fill-gold text-gold" : "text-powder")} />
        </motion.button>
      ))}
      <span className="ml-2 min-w-20 text-[14px] font-semibold text-muted" aria-hidden>{labels[shown]}</span>
    </div>
  );
}

// --------------------------------------------------------------------------------- charts
/** Bars in the light blue of the proposal, with the highest (or the marked) bar in navy. */
export function Bars({ data, highlight, height = 150, label }: { data: { label: string; count: number }[]; highlight?: number; height?: number; label: string }) {
  const peak = Math.max(1, ...data.map((d) => d.count));
  const mark = highlight ?? data.findIndex((d) => d.count === peak);
  return (
    <figure aria-label={label}>
      <div className="flex items-end gap-2 sm:gap-3" style={{ height }}>
        {data.map((d, i) => (
          <div key={d.label + i} className="group relative flex h-full flex-1 flex-col justify-end">
            <span className="mb-1 text-center text-[12px] font-bold text-navy opacity-0 transition-opacity group-hover:opacity-100" aria-hidden>{d.count}</span>
            <motion.div className={cx("rounded-t-md", i === mark ? "bg-navy" : "bg-sky group-hover:bg-midblue/50")} initial={{ height: 0 }} whileInView={{ height: `${Math.max(3, (d.count / peak) * 100)}%` }}
              viewport={{ once: true }} transition={{ duration: 0.7, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2 border-t border-powder pt-2 sm:gap-3">
        {data.map((d, i) => <span key={d.label + i} className="flex-1 truncate text-center text-[11px] text-muted">{d.label}</span>)}
      </div>
      <figcaption className="sr-only">{data.map((d) => `${d.label}: ${d.count}`).join(", ")}</figcaption>
    </figure>
  );
}
