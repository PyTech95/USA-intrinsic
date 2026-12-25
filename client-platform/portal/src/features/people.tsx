// Users (for managers and executives) and Settings (for everyone).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Laptop, MailPlus, MonitorSmartphone, Smartphone, Trash2, UserCog, UserPlus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Avatar, Button, Card, CardTitle, Chip, cx, EmptyState, Field, FormError, Input, Modal, PageHeader, QueryState, Select, Toggle } from "@/components/ui";
import { ApiError, del, get, patch, post, type Me, type S, type User } from "@/lib/api";
import { ago, date } from "@/lib/format";
import { useSession } from "@/lib/session";
import { COMPANY, t } from "@/lib/strings";

const failed = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Please try again.");
const ROLE_HELP: Record<string, string> = {
  employee: "Sends requests and follows their own.",
  manager: "Also sees all requests, approves, manages users, sees reports.",
  executive: "Everything a manager can do, plus agreements, invoices and the roadmap.",
};

// ----------------------------------------------------------------------------------- users
type Draft = { id?: string; email: string; name: string; role: string; scope: string; location_ids: string[]; job_title: string; phone: string };
const EMPTY: Draft = { email: "", name: "", role: "employee", scope: "org", location_ids: [], job_title: "", phone: "" };

export function UserForm({ draft, orgLocations, isExecutive, error, busy, onSubmit, onCancel, allowExecutive = true, canChangeEmail = false }: {
  draft: Draft; orgLocations: S["Location"][]; isExecutive: boolean; error: unknown; busy: boolean; onSubmit: (d: Draft) => void; onCancel: () => void; allowExecutive?: boolean;
  canChangeEmail?: boolean;   // the staff console, for a super administrator: the sign-in email of an existing user
}) {
  const [f, setF] = useState(draft);
  useEffect(() => setF(draft), [draft]);
  const editing = !!draft.id;
  const toggleOffice = (id: string) => setF((v) => ({ ...v, location_ids: v.location_ids.includes(id) ? v.location_ids.filter((x) => x !== id) : [...v.location_ids, id] }));
  const lockedEmail = editing && !canChangeEmail;
  const valid = f.name.trim().length >= 2 && (lockedEmail || /^\S+@\S+\.\S+$/.test(f.email.trim())) && (f.scope === "org" || f.role === "employee" || f.location_ids.length > 0);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) onSubmit(f); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name">{(ids) => <Input ids={ids} value={f.name} maxLength={120} required onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <Field label="Work email" hint={editing && canChangeEmail ? "After a change they are signed out everywhere and sign in again with the new address." : undefined}>{(ids) => <Input ids={ids} type="email" value={f.email} disabled={lockedEmail} required onChange={(e) => setF({ ...f, email: e.target.value })} />}</Field>
        <Field label="Job title" optional>{(ids) => <Input ids={ids} value={f.job_title} maxLength={120} onChange={(e) => setF({ ...f, job_title: e.target.value })} />}</Field>
        <Field label="Phone" optional>{(ids) => <Input ids={ids} type="tel" value={f.phone} maxLength={40} onChange={(e) => setF({ ...f, phone: e.target.value })} />}</Field>
      </div>
      <Field label="Role" hint={ROLE_HELP[f.role]}>
        {(ids) => (
          <Select ids={ids} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value, scope: e.target.value === "employee" ? "org" : f.scope })}>
            <option value="employee">Employee</option><option value="manager">Manager</option>
            {allowExecutive && (isExecutive || f.role === "executive") && <option value="executive">Executive</option>}
          </Select>
        )}
      </Field>
      {orgLocations.length > 1 && (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">{f.role === "employee" ? "Office" : "Which offices does this person look after?"}</legend>
          {f.role !== "employee" && (
            <div className="mb-2 flex gap-2">
              {[["org", "The whole organization"], ["locations", "Only some offices"]].map(([value, label]) => (
                <button key={value} type="button" aria-pressed={f.scope === value} onClick={() => setF({ ...f, scope: value })} className={cx("min-h-10 rounded-full border px-4 text-[14px] font-semibold", f.scope === value ? "border-navy bg-navy text-white" : "border-powder bg-white hover:border-navy")}>{label}</button>
              ))}
            </div>
          )}
          {(f.role === "employee" || f.scope === "locations") && (
            <div className="flex flex-wrap gap-2">
              {orgLocations.map((o) => <button key={o.id} type="button" aria-pressed={f.location_ids.includes(o.id)} onClick={() => toggleOffice(o.id)} className={cx("min-h-10 rounded-full border px-4 text-[14px] font-semibold", f.location_ids.includes(o.id) ? "border-navy bg-sky text-navy" : "border-powder bg-white hover:border-navy")}>{o.name}</button>)}
            </div>
          )}
        </fieldset>
      )}
      <FormError error={error} />
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onCancel}>{t.cancel}</Button><Button type="submit" variant="navy" loading={busy} disabled={!valid}>{editing ? t.save : "Send invitation"}</Button></div>
    </form>
  );
}

export function UsersPage() {
  const qc = useQueryClient();
  const { me } = useSession();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<User | null>(null);
  const users = useQuery({ queryKey: ["users"], queryFn: () => get<User[]>("/users") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["users"] });
  const save = useMutation({
    mutationFn: (d: Draft) => {
      const body = { name: d.name.trim(), role: d.role, scope: d.scope, location_ids: d.location_ids, job_title: d.job_title.trim() || null, phone: d.phone.trim() || null };
      return d.id ? patch<User>(`/users/${d.id}`, d.id === me?.user.id ? { ...body, role: undefined } : body) : post<User>("/users", { ...body, email: d.email.trim().toLowerCase() });
    },
    onSuccess: (_, d) => { toast.success(d.id ? t.saved : "Invitation sent."); setDraft(null); refresh(); },
  });
  const act = useMutation({
    mutationFn: ({ user, action }: { user: User; action: "disable" | "enable" | "resend-invitation" | "reset-second-factor" }) => post(`/users/${user.id}/${action}`),
    onSuccess: (_, { action }) => { toast.success({ disable: "The user is disabled and signed out.", enable: "The user can sign in again.", "resend-invitation": "The invitation was sent again.", "reset-second-factor": "Done. They set up the authenticator app again at the next sign-in." }[action]); refresh(); },
    onError: failed,
  });
  const remove = useMutation({ mutationFn: (user: User) => del(`/users/${user.id}`), onSuccess: () => { toast.success("The user was removed."); setRemoving(null); refresh(); }, onError: failed });
  const offices = me?.org?.locations ?? [];
  const officeName = (id: string) => offices.find((o) => o.id === id)?.name ?? "";
  return (
    <>
      <PageHeader eyebrow={me?.org?.name} title={t.nav.users} subtitle="Invite people by email, set what they can do, and remove them when they leave."
        actions={<Button variant="amber" icon={UserPlus} onClick={() => { save.reset(); setDraft(EMPTY); }}>Add a user</Button>} />
      <Card>
        <QueryState query={users} empty={<EmptyState icon={Users} title="No users yet" />}>
          {(items) => (
            <ul className="divide-y divide-ice">
              {items.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                  <Avatar name={u.name} tone={u.status === "disabled" ? "ice" : "navy"} />
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">{u.name}{u.id === me?.user.id && <Chip>You</Chip>}</p>
                    <p className="truncate text-[13px] text-muted">{u.email}{u.job_title ? ` · ${u.job_title}` : ""}</p>
                    <p className="text-[12.5px] text-muted">{u.scope === "locations" || u.role === "employee" ? (u.location_ids ?? []).map(officeName).filter(Boolean).join(", ") || "No office set" : "Whole organization"}{u.last_login_at ? ` · Last sign-in ${ago(u.last_login_at)}` : ""}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tone={u.role === "executive" ? "navy" : u.role === "manager" ? "blue" : "grey"}>{u.role_label}</Chip>
                    {u.status === "invited" && <Chip tone="amber">Invited</Chip>}
                    {u.status === "disabled" && <Chip tone="red">Disabled</Chip>}
                    {u.second_factor && <Chip tone="green">Multi-factor on</Chip>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button variant="outline" size="sm" icon={UserCog} onClick={() => { save.reset(); setDraft({ id: u.id, email: u.email, name: u.name, role: u.role, scope: u.scope ?? "org", location_ids: u.location_ids ?? [], job_title: u.job_title ?? "", phone: u.phone ?? "" }); }}>Edit</Button>
                    {u.status === "invited" && <Button variant="ghost" size="sm" icon={MailPlus} onClick={() => act.mutate({ user: u, action: "resend-invitation" })}>Send again</Button>}
                    {u.second_factor && u.id !== me?.user.id && <Button variant="ghost" size="sm" icon={Smartphone} onClick={() => act.mutate({ user: u, action: "reset-second-factor" })}>Lost phone</Button>}
                    {u.id !== me?.user.id && (u.status === "disabled"
                      ? <Button variant="ghost" size="sm" onClick={() => act.mutate({ user: u, action: "enable" })}>Enable</Button>
                      : <Button variant="ghost" size="sm" onClick={() => act.mutate({ user: u, action: "disable" })}>Disable</Button>)}
                    {u.id !== me?.user.id && <Button variant="ghost" size="sm" icon={Trash2} className="!text-brick" onClick={() => setRemoving(u)}>Remove</Button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </Card>
      <Modal open={!!draft} onClose={() => setDraft(null)} wide title={draft?.id ? "Edit user" : "Add a user"} description={draft?.id ? undefined : "We send an invitation by email. They sign in with a 6-digit code, so there is no password."}>
        {draft && <UserForm draft={draft} orgLocations={offices} isExecutive={me?.user.role === "executive"} error={save.error} busy={save.isPending} onSubmit={(d) => save.mutate(d)} onCancel={() => setDraft(null)} />}
      </Modal>
      <Modal open={!!removing} onClose={() => setRemoving(null)} title={`Remove ${removing?.name}?`} description="They are signed out everywhere and cannot sign in again. Their past requests stay, shown as from a former user.">
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setRemoving(null)}>{t.cancel}</Button><Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(removing!)}>Remove user</Button></div>
      </Modal>
    </>
  );
}

// -------------------------------------------------------------------------------- settings
type SessionItem = S["SessionOut"] & { device: { name?: string; platform?: string; model?: string } };
const PREFS: [string, string, string][] = [
  ["requests", "My requests", "Updates when a request is assigned, in progress or resolved"],
  ["messages", "Chat messages", "A new message from the service desk"],
  ["approvals", "Approvals", "Something waits for your decision, or yours was decided"],
  ["notices", "Notices", "Planned maintenance and other news"],
  ["advisories", "Security advisories", "Urgent advisories always reach you"],
  ["events", "Webinars and events", "Invitations and confirmations"],
  ["documents", "Documents", "A new report or document was added"],
];

export function SettingsPage({ staff = false }: { staff?: boolean }) {
  const qc = useQueryClient();
  const { me, signOut } = useSession();
  const [name, setName] = useState(me?.user.name ?? "");
  const [phone, setPhone] = useState(me?.user.phone ?? "");
  const [deleting, setDeleting] = useState(false);
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: () => get<SessionItem[]>("/auth/sessions") });
  const setMe = (data: Me) => qc.setQueryData(["me"], data);
  const profile = useMutation({ mutationFn: () => patch<Me>("/me", { name: name.trim(), phone: phone.trim() }), onSuccess: (d) => { setMe(d); toast.success(t.saved); } });
  const pref = useMutation({ mutationFn: (p: Record<string, boolean>) => patch<Me>("/me", { notification_prefs: p }), onSuccess: setMe, onError: failed });
  const signOutOne = useMutation({ mutationFn: (id: string) => del(`/auth/sessions/${id}`), onSuccess: () => { toast.success("That device is signed out."); qc.invalidateQueries({ queryKey: ["sessions"] }); }, onError: failed });
  const signOutOthers = useMutation({ mutationFn: () => post("/auth/sessions/sign-out-all", {}, { keep_current: true }), onSuccess: () => { toast.success("All other devices are signed out."); qc.invalidateQueries({ queryKey: ["sessions"] }); }, onError: failed });
  const deletion = useMutation({ mutationFn: () => post<{ detail: string }>("/me/deletion-request"), onSuccess: (r) => { toast.success(r.detail); setDeleting(false); qc.invalidateQueries({ queryKey: ["me"] }); }, onError: failed });
  const prefs = (me?.notification_prefs ?? {}) as Record<string, boolean>;
  const askBrowser = async () => {
    if (!("Notification" in window)) return toast.error("This browser cannot show notifications.");
    const result = await Notification.requestPermission();
    toast(result === "granted" ? "Browser notifications are on." : "Browser notifications stay off. You can allow them in your browser settings.");
  };
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow={staff ? "Your account" : me?.org?.name} title={staff ? "My account" : t.nav.settings} />
      <div className="grid gap-6">
        <Card as="div">
          <CardTitle>Profile</CardTitle>
          <form className="space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); if (name.trim().length >= 2) profile.mutate(); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name">{(ids) => <Input ids={ids} value={name} maxLength={120} autoComplete="name" onChange={(e) => setName(e.target.value)} />}</Field>
              <Field label="Phone" optional>{(ids) => <Input ids={ids} type="tel" value={phone} maxLength={40} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} />}</Field>
              <Field label="Email" hint="Ask your manager or the service desk to change it.">{(ids) => <Input ids={ids} value={me?.user.email ?? ""} disabled />}</Field>
              <Field label="Role">{(ids) => <Input ids={ids} value={me?.user.role_label ?? ""} disabled />}</Field>
            </div>
            <FormError error={profile.error} />
            <div className="flex justify-end"><Button type="submit" variant="navy" loading={profile.isPending} disabled={name.trim().length < 2}>{t.save}</Button></div>
          </form>
        </Card>

        {!staff && (
          <Card>
            <CardTitle eyebrow="Phone and email">Notifications</CardTitle>
            <ul className="mt-3 divide-y divide-ice">
              {PREFS.map(([key, label, hint]) => (
                <li key={key} className="flex items-center gap-4 px-5 py-3.5">
                  <Bell className="size-5 shrink-0 text-muted" aria-hidden />
                  <div className="min-w-0 flex-1"><p className="font-semibold">{label}</p><p className="text-[13px] text-muted">{hint}</p></div>
                  <Toggle checked={prefs[key] !== false} label={label} onChange={(value) => pref.mutate({ [key]: value })} />
                </li>
              ))}
            </ul>
          </Card>
        )}
        {staff && (
          <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div><h2 className="text-[19px] font-semibold">Browser notifications</h2><p className="text-muted">A sound and a notification for new requests and client messages while the console is open.</p></div>
            <Button variant="outline" icon={Bell} onClick={askBrowser}>Allow notifications</Button>
          </Card>
        )}

        <Card>
          <CardTitle eyebrow="Security" action={(sessions.data?.length ?? 0) > 1 ? <Button variant="outline" size="sm" loading={signOutOthers.isPending} onClick={() => signOutOthers.mutate()}>Sign out all others</Button> : undefined}>Devices signed in</CardTitle>
          <div className="mt-3">
            <QueryState query={sessions} empty={<EmptyState icon={MonitorSmartphone} title="No devices" />}>
              {(items) => (
                <ul className="divide-y divide-ice">
                  {items.map((s) => {
                    const Icon = ["ios", "android"].includes(s.device.platform ?? "") ? Smartphone : Laptop;
                    return (
                      <li key={s.id} className="flex items-center gap-4 px-5 py-3.5">
                        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-ice text-navy"><Icon className="size-5" /></span>
                        <div className="min-w-0 flex-1"><p className="flex items-center gap-2 font-semibold">{s.device.name || s.device.model || "Device"}{s.current && <Chip tone="green">This device</Chip>}</p><p className="text-[13px] text-muted">Signed in {date(s.created_at)}{s.last_seen_at ? ` · Last used ${ago(s.last_seen_at)}` : ""}</p></div>
                        {s.current ? <Button variant="outline" size="sm" onClick={() => void signOut()}>{t.signOut}</Button> : <Button variant="ghost" size="sm" loading={signOutOne.isPending && signOutOne.variables === s.id} onClick={() => signOutOne.mutate(s.id)}>{t.signOut}</Button>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </QueryState>
          </div>
          <p className="border-t border-ice px-5 py-3 text-[13px] text-muted">Multi-factor sign-in is {me?.user.second_factor ? "on" : "off"} for your account.{me?.user.second_factor ? " Lost your phone? Ask your manager or the service desk to reset it." : ""}</p>
        </Card>

        {!staff && (
          <Card className="p-5">
            <h2 className="text-[19px] font-semibold">Delete my account</h2>
            <p className="mt-1 text-muted">{me?.user.deletion_requested ? `We have your request. ${COMPANY} will delete your account and confirm by email.` : `Ask ${COMPANY} to delete your account. Your name is removed from past requests.`}</p>
            {!me?.user.deletion_requested && <Button className="mt-4" variant="outline" icon={Trash2} onClick={() => setDeleting(true)}>Ask to delete my account</Button>}
          </Card>
        )}
      </div>
      <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete your account?" description="We delete your account and remove your name from past requests. This cannot be undone. Your organization keeps its requests.">
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDeleting(false)}>{t.cancel}</Button><Button variant="danger" loading={deletion.isPending} onClick={() => deletion.mutate()}>Yes, delete my account</Button></div>
      </Modal>
    </div>
  );
}
