// Staff console: client users and staff users.
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Search, UserPlus, Users } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { toast } from "sonner";
import { Avatar, Button, Card, Chip, EmptyState, Field, FormError, Input, Modal, PageHeader, QueryState, Select, Tabs } from "@/components/ui";
import { ApiError, del, get, patch, post, type User } from "@/lib/api";
import { ago } from "@/lib/format";
import { useSession } from "@/lib/session";
import { UserForm } from "../people";
import { useOrgs, type Org } from "./queue";

const failed = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Please try again.");
const STAFF_ROLES: [string, string, string][] = [
  ["technician", "Service Desk", "Works requests and chat, writes internal notes and knowledge base articles."],
  ["account_manager", "Account manager", "Also publishes notices, advisories, events and documents, manages client users, sees reports."],
  ["administrator", "Administrator", "Also organizations, switches, settings, the audit log, and the accounts of the service desk and the account managers."],
  ["super_administrator", "Super administrator", "Everything. Only a super administrator makes or changes administrators, and changes the email a person signs in with."],
];
const SENIOR = ["administrator", "super_administrator"];
// The roles the signed-in person may give: administrators and above come from a super administrator only.
const rolesFor = (senior: boolean) => STAFF_ROLES.filter(([value]) => senior || !SENIOR.includes(value));
type Draft = { id?: string; email: string; name: string; role: string; scope: string; location_ids: string[]; job_title: string; phone: string };

export function UsersTable({ orgId, org, kind = "client", q = "", deletion = false }: { orgId?: string; org?: Org; kind?: "client" | "staff"; q?: string; deletion?: boolean }) {
  const qc = useQueryClient();
  const { can, me } = useSession();
  const orgs = useOrgs();
  const manage = kind === "staff" ? can("staff.admin") : can("staff.users.manage");
  const senior = can("staff.accounts");
  const mayChange = (u: User) => manage && (u.kind !== "staff" || senior || !SENIOR.includes(u.role));
  const key = ["staff-users", kind, orgId ?? "", q, deletion];
  const users = useQuery({ queryKey: key, queryFn: () => get<User[]>("/staff/users", { kind, org_id: orgId, q, deletion: deletion || undefined }) });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [inviting, setInviting] = useState(false);
  const [staffEdit, setStaffEdit] = useState<User | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["staff-users"] });
  const save = useMutation({
    mutationFn: (d: Draft) => patch<User>(`/staff/users/${d.id}`, { name: d.name.trim(), role: d.role, scope: d.scope, location_ids: d.location_ids, job_title: d.job_title.trim(), phone: d.phone.trim(), ...(senior ? { email: d.email.trim().toLowerCase() } : {}) }),
    onSuccess: () => { toast.success("Saved."); setDraft(null); refresh(); },
  });
  const act = useMutation({
    mutationFn: ({ user, action }: { user: User; action: string }) => (action === "remove" || action === "delete-account"
      ? del(`/staff/users/${user.id}`, { reason: action === "delete-account" ? "deletion_request" : "removed" }) : post(`/staff/users/${user.id}/${action}`)),
    onSuccess: (_, { action }) => {
      toast.success({ disable: "Disabled and signed out.", enable: "Enabled.", "sign-out-everywhere": "Signed out on every device.", "reset-second-factor": "Done. They set up the authenticator app again at the next sign-in.",
        remove: "The user was removed.", "delete-account": "The account was deleted and the person was told by email." }[action] ?? "Done.");
      refresh();
    },
    onError: failed,
  });
  const orgOf = (u: User) => org ?? orgs.data?.items.find((o) => o.id === u.org_id);
  const confirmAct = (user: User, action: string, question: string) => { if (window.confirm(question)) act.mutate({ user, action }); };
  return (
    <Card>
      {(orgId || kind === "staff") && manage && <div className="flex justify-end px-5 pt-4"><Button variant="amber" size="sm" icon={UserPlus} onClick={() => setInviting(true)}>{kind === "staff" ? "Add a staff user" : "Add a user"}</Button></div>}
      <QueryState query={users} empty={<EmptyState icon={Users} title={deletion ? "No account deletion requests" : "No users found"} />}>
        {(items) => (
          <ul className="divide-y divide-ice">
            {items.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                <Avatar name={u.name} tone={u.kind === "staff" ? "navy" : "ice"} />
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{u.name}{u.id === me?.user.id && <Chip>You</Chip>}</p>
                  <p className="truncate text-[13px] text-muted">{u.email}{u.org_name && !orgId ? ` · ${u.org_name}` : ""}{u.last_login_at ? ` · Last sign-in ${ago(u.last_login_at)}` : " · Never signed in"}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={u.kind === "staff" ? "navy" : u.role === "employee" ? "grey" : "blue"}>{u.role_label}</Chip>
                  {u.status === "invited" && <Chip tone="amber">Invited</Chip>}
                  {u.status === "disabled" && <Chip tone="red">Disabled</Chip>}
                  {u.second_factor && <Chip tone="green">Multi-factor on</Chip>}
                  {u.deletion_requested && <Chip tone="red">Asked to be deleted</Chip>}
                </div>
                {mayChange(u) && (
                  <Dropdown.Root>
                    <Dropdown.Trigger className="grid size-10 place-items-center rounded-lg text-navy hover:bg-ice" aria-label={`Actions for ${u.name}`}><MoreHorizontal className="size-5" /></Dropdown.Trigger>
                    <Dropdown.Portal>
                      <Dropdown.Content align="end" className="z-40 w-64 rounded-xl border border-powder bg-white p-1.5 shadow-(--shadow-lift)">
                        {[
                          ["Edit", () => (u.kind === "staff" ? setStaffEdit(u) : (save.reset(), setDraft({ id: u.id, email: u.email, name: u.name, role: u.role, scope: u.scope ?? "org", location_ids: u.location_ids ?? [], job_title: u.job_title ?? "", phone: u.phone ?? "" }))), true],
                          ["Sign out everywhere", () => act.mutate({ user: u, action: "sign-out-everywhere" }), true],
                          ["Reset multi-factor sign-in", () => confirmAct(u, "reset-second-factor", `Reset multi-factor sign-in for ${u.name}? Use this when they lost their phone.`), !!u.second_factor],
                          [u.status === "disabled" ? "Enable" : "Disable", () => act.mutate({ user: u, action: u.status === "disabled" ? "enable" : "disable" }), u.id !== me?.user.id],
                          ["Delete the account (their request)", () => confirmAct(u, "delete-account", `Delete the account of ${u.name}? Their name is removed from past requests and they are told by email.`), !!u.deletion_requested],
                          ["Remove", () => confirmAct(u, "remove", `Remove ${u.name}? They cannot sign in again.`), u.id !== me?.user.id],
                        ].filter((x) => x[2]).map(([label, run]) => (
                          <Dropdown.Item key={label as string} onSelect={run as () => void} className="flex min-h-10 cursor-pointer items-center rounded-lg px-3 text-[14px] outline-none data-[highlighted]:bg-ice">{label as string}</Dropdown.Item>
                        ))}
                      </Dropdown.Content>
                    </Dropdown.Portal>
                  </Dropdown.Root>
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      <Modal open={!!draft} onClose={() => setDraft(null)} wide title="Edit user">
        {draft && <UserForm draft={draft} orgLocations={orgOf({ org_id: users.data?.find((x) => x.id === draft.id)?.org_id } as User)?.locations ?? []} isExecutive canChangeEmail={senior} error={save.error} busy={save.isPending} onSubmit={(d) => save.mutate(d)} onCancel={() => setDraft(null)} />}
      </Modal>
      <Invite open={inviting} onClose={() => setInviting(false)} kind={kind} org={org ?? orgs.data?.items.find((o) => o.id === orgId)} onDone={refresh} />
      <StaffEdit user={staffEdit} onClose={() => setStaffEdit(null)} onDone={refresh} />
    </Card>
  );
}

function Invite({ open, onClose, kind, org, onDone }: { open: boolean; onClose: () => void; kind: "client" | "staff"; org?: Org; onDone: () => void }) {
  const { can } = useSession();
  const roles = rolesFor(can("staff.accounts"));
  const [staff, setStaff] = useState({ name: "", email: "", role: "technician" });
  const invite = useMutation({
    mutationFn: (body: Record<string, unknown>) => post<User>("/staff/users", body),
    onSuccess: () => { toast.success("Invitation sent."); onDone(); onClose(); setStaff({ name: "", email: "", role: "technician" }); },
  });
  if (kind === "client") {
    return (
      <Modal open={open} onClose={onClose} wide title={`Add a user to ${org?.name ?? "the organization"}`} description="They get an invitation by email and sign in with a 6-digit code.">
        <UserForm draft={{ email: "", name: "", role: "employee", scope: "org", location_ids: [], job_title: "", phone: "" }} orgLocations={org?.locations ?? []} isExecutive error={invite.error} busy={invite.isPending} onCancel={onClose}
          onSubmit={(d) => invite.mutate({ kind: "client", org_id: org?.id, email: d.email.trim().toLowerCase(), name: d.name.trim(), role: d.role, scope: d.scope, location_ids: d.location_ids, job_title: d.job_title.trim() || null, phone: d.phone.trim() || null })} />
      </Modal>
    );
  }
  const ok = staff.name.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(staff.email.trim());
  return (
    <Modal open={open} onClose={onClose} title="Add a staff user" description="Staff always sign in with the authenticator app.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) invite.mutate({ kind: "staff", email: staff.email.trim().toLowerCase(), name: staff.name.trim(), role: staff.role }); }}>
        <Field label="Full name">{(ids) => <Input ids={ids} value={staff.name} maxLength={120} onChange={(e) => setStaff({ ...staff, name: e.target.value })} />}</Field>
        <Field label="Work email">{(ids) => <Input ids={ids} type="email" value={staff.email} onChange={(e) => setStaff({ ...staff, email: e.target.value })} />}</Field>
        <Field label="Role" hint={STAFF_ROLES.find((r) => r[0] === staff.role)?.[2]}>{(ids) => <Select ids={ids} value={staff.role} onChange={(e) => setStaff({ ...staff, role: e.target.value })}>{roles.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
        <FormError error={invite.error} />
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" variant="navy" loading={invite.isPending} disabled={!ok}>Send invitation</Button></div>
      </form>
    </Modal>
  );
}

function StaffEdit({ user, onClose, onDone }: { user: User | null; onClose: () => void; onDone: () => void }) {
  const { can, me } = useSession();
  const senior = can("staff.accounts");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  const [seen, setSeen] = useState<string | null>(null);
  if (user && seen !== user.id) { setSeen(user.id); setName(user.name); setEmail(user.email); setRole(user.role); }
  const address = email.trim().toLowerCase();
  const ok = name.trim().length >= 2 && (!senior || /^\S+@\S+\.\S+$/.test(address));
  const save = useMutation({
    mutationFn: () => patch<User>(`/staff/users/${user!.id}`, { name: name.trim(), role: user!.id === me?.user.id ? undefined : role, ...(senior ? { email: address } : {}) }),
    onSuccess: () => { toast.success(senior && address !== user!.email ? "Saved. They sign in again with the new address." : "Saved."); onDone(); onClose(); },
  });
  return (
    <Modal open={!!user} onClose={() => { save.reset(); setSeen(null); onClose(); }} title="Edit staff user">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) save.mutate(); }}>
        <Field label="Full name">{(ids) => <Input ids={ids} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />}</Field>
        {senior && <Field label="Sign-in email" hint="After a change they are signed out everywhere and sign in again with the new address.">{(ids) => <Input ids={ids} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>}
        <Field label="Role" hint={user?.id === me?.user.id ? "You cannot change your own role." : STAFF_ROLES.find((r) => r[0] === role)?.[2]}>
          {(ids) => <Select ids={ids} value={role} disabled={user?.id === me?.user.id} onChange={(e) => setRole(e.target.value)}>{(user?.id === me?.user.id ? STAFF_ROLES : rolesFor(senior)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}
        </Field>
        <FormError error={save.error} />
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => { save.reset(); setSeen(null); onClose(); }}>Cancel</Button><Button type="submit" variant="navy" loading={save.isPending} disabled={!ok}>Save</Button></div>
      </form>
    </Modal>
  );
}

export function StaffUsersPage() {
  const { can } = useSession();
  const orgs = useOrgs();
  const [tab, setTab] = useState<"client" | "staff" | "deletion">("client");
  const [q, setQ] = useState("");
  const [orgId, setOrgId] = useState("");
  const needle = useDeferredValue(q.trim());
  return (
    <>
      <PageHeader eyebrow="People" title="Users" subtitle="Client users of every organization, and the staff of the service desk." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs label="Users" value={tab} onChange={setTab} items={[{ value: "client", label: "Client users" }, ...(can("staff.admin") ? [{ value: "staff" as const, label: "Staff users" }] : []), { value: "deletion", label: "Deletion requests" }]} />
        <label className="relative ml-auto"><span className="sr-only">Search by name or email</span><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or email" className="!w-56 !py-2 pl-9" /></label>
        {tab === "client" && <label><span className="sr-only">Organization</span><Select value={orgId} onChange={(e) => setOrgId(e.target.value)} className="!w-auto !py-2"><option value="">All organizations</option>{orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></label>}
      </div>
      {tab === "client" && !orgId && can("staff.users.manage") && <p className="mb-3 text-[14px] text-muted">Choose an organization to add a user to it.</p>}
      <UsersTable key={tab + orgId} kind={tab === "staff" ? "staff" : "client"} orgId={tab === "client" ? orgId || undefined : undefined} q={needle} deletion={tab === "deletion"} />
    </>
  );
}
