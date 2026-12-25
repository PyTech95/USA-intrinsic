// Staff console: client organizations, their offices, switches and records typed in by staff.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Button, Card, CardTitle, Chip, EmptyState, ErrorState, Field, FormError, Input, Modal, PageHeader, QueryState, SampleBadge, Select, Skeleton, Tabs, Toggle } from "@/components/ui";
import { ApiError, del, get, patch, post, put, type User } from "@/lib/api";
import { date, money } from "@/lib/format";
import { useSession } from "@/lib/session";
import { AutoFields, clean, missing, toForm, type FieldDef, type Values } from "./forms";
import { useOrgs, useTeam, type Org } from "./queue";
import { UsersTable } from "./users";

const failed = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Please try again.");
const ZONES: [string, string][] = [["America/New_York", "Eastern (New York)"], ["America/Chicago", "Central (Chicago)"], ["America/Denver", "Mountain (Denver)"], ["America/Phoenix", "Arizona (Phoenix)"],
  ["America/Los_Angeles", "Pacific (Los Angeles)"], ["America/Anchorage", "Alaska"], ["Pacific/Honolulu", "Hawaii"]];
export const FEATURES: [string, string, string][] = [
  ["caller_verification", "Caller identity check", "Staff can ask a caller to confirm in their own app that it is them."],
  ["call_me_back", "Call me back", "A phone number and a preferred time on the request form."],
  ["book_visit", "Book a visit", "Clients can ask for a technician on site."],
  ["assets", "Devices, warranties and licenses", "Next release. From the records staff type in below."],
  ["roadmap", "Roadmap and budget", "Next release. For executives, from the records below."],
  ["lessons", "Security lessons", "Next release. Short lessons published under Publish."],
  ["assistant", "Instant answers", "Next release. Search of the knowledge base; no language model is used."],
  ["security_score", "Security status score", "Next release. Shows only with a connected monitoring provider; otherwise the page stays hidden."],
  ["backup_status", "Backup and update status", "Next release. Shows only with a connected monitoring provider."],
  ["invoices", "Invoices", "Next release. Shows only with a connected billing provider."],
];

export function OrgsPage() {
  const { can } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const orgs = useOrgs();
  const [creating, setCreating] = useState(false);
  const [f, setF] = useState({ name: "", time_zone: "America/New_York", office: "Main office" });
  const create = useMutation({ mutationFn: () => post<Org>("/staff/orgs", { name: f.name.trim(), time_zone: f.time_zone, locations: f.office.trim() ? [{ name: f.office.trim() }] : [] }),
    onSuccess: (org) => { toast.success("The organization was created."); qc.invalidateQueries({ queryKey: ["staff-orgs"] }); setCreating(false); navigate(`/staff/orgs/${org.id}`); } });
  return (
    <>
      <PageHeader eyebrow="Clients" title="Organizations" subtitle="Each client is one organization. Its users only ever see their own organization's data."
        actions={can("staff.admin") && <Button variant="amber" icon={Plus} onClick={() => { create.reset(); setCreating(true); }}>New organization</Button>} />
      <Card>
        <QueryState query={orgs} isEmpty={(d) => d.items.length === 0} empty={<EmptyState icon={Building2} title="No organizations yet" text="An administrator creates the first one." />}>
          {(d) => (
            <ul className="divide-y divide-ice">
              {d.items.map((o) => (
                <li key={o.id}>
                  <Link to={`/staff/orgs/${o.id}`} className="flex items-center gap-4 px-5 py-4 no-underline hover:bg-ice/70">
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky text-navy"><Building2 className="size-5" /></span>
                    <div className="min-w-0 flex-1"><p className="truncate text-[16px] font-semibold text-midnight">{o.name}</p><p className="text-[13px] text-muted">{o.users ?? 0} users · {o.locations.length} {o.locations.length === 1 ? "office" : "offices"} · {o.time_zone.replace("America/", "").replace("_", " ")}</p></div>
                    {o.is_demo && <SampleBadge />}
                    {o.status === "disabled" ? <Chip tone="red">Disabled</Chip> : <Chip tone="green">Active</Chip>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </Card>
      <Modal open={creating} onClose={() => setCreating(false)} title="New organization" description="You can add offices, users and the rest on the next page.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (f.name.trim().length >= 2) create.mutate(); }}>
          <Field label="Name">{(ids) => <Input ids={ids} value={f.name} maxLength={160} autoFocus onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
          <Field label="Time zone">{(ids) => <Select ids={ids} value={f.time_zone} onChange={(e) => setF({ ...f, time_zone: e.target.value })}>{ZONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
          <Field label="First office" optional>{(ids) => <Input ids={ids} value={f.office} maxLength={120} onChange={(e) => setF({ ...f, office: e.target.value })} />}</Field>
          <FormError error={create.error} />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button><Button type="submit" variant="navy" loading={create.isPending} disabled={f.name.trim().length < 2}>Create</Button></div>
        </form>
      </Modal>
    </>
  );
}

type Tab = "details" | "users" | "features" | "assets" | "licenses" | "roadmap";

export function OrgPage() {
  const { id = "" } = useParams();
  const { can } = useSession();
  const [tab, setTab] = useState<Tab>("details");
  const q = useQuery({ queryKey: ["staff-org", id], queryFn: () => get<Org>(`/staff/orgs/${id}`) });
  if (q.isPending) return <Skeleton className="h-96 rounded-[14px]" />;
  if (!q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  const org = q.data;
  const edit = can("staff.users.manage");
  return (
    <>
      <Link to="/staff/orgs" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold no-underline hover:underline"><ArrowLeft className="size-4" />Organizations</Link>
      <PageHeader eyebrow="Organization" title={org.name} sample={org.is_demo} subtitle={org.status === "disabled" ? "Disabled: nobody of this organization can sign in." : undefined} />
      <div className="mb-5"><Tabs label="Organization" value={tab} onChange={setTab} items={[{ value: "details", label: "Details" }, { value: "users", label: "Users" }, { value: "features", label: "Switches" },
        ...(edit ? [{ value: "assets" as Tab, label: "Devices" }, { value: "licenses" as Tab, label: "Licenses" }, { value: "roadmap" as Tab, label: "Roadmap" }] : [])]} /></div>
      {tab === "details" && <OrgDetails org={org} />}
      {tab === "users" && <UsersTable orgId={org.id} org={org} />}
      {tab === "features" && <OrgFeatures org={org} />}
      {tab === "assets" && <Records org={org} path="assets" title="Devices" fields={ASSET_FIELDS(org)} columns={(r) => [String(r.label), String(r.os ?? r.kind ?? ""), r.warranty_end ? `Warranty to ${date(String(r.warranty_end))}` : r.support_end ? `Support to ${date(String(r.support_end))}` : ""]} />}
      {tab === "licenses" && <Records org={org} path="licenses" title="Licenses" fields={LICENSE_FIELDS} columns={(r) => [String(r.name), r.seats != null ? `${r.in_use ?? 0} of ${r.seats} in use` : "", r.renews_at ? `Renews ${date(String(r.renews_at))}` : ""]} />}
      {tab === "roadmap" && <Records org={org} path="roadmap" title="Roadmap and budget" fields={ROADMAP_FIELDS} columns={(r) => [String(r.title), String(r.quarter).replace("-", " "), money(r.estimated_cost as number | null)]} />}
    </>
  );
}

function OrgDetails({ org }: { org: Org }) {
  const qc = useQueryClient();
  const { can } = useSession();
  const team = useTeam();
  const editable = can("staff.users.manage");
  const members = useQuery({ queryKey: ["staff-users", "client", org.id], queryFn: () => get<User[]>("/staff/users", { org_id: org.id, kind: "client" }) });
  const [f, setF] = useState(() => initial(org));
  useEffect(() => setF(initial(org)), [org]);
  const save = useMutation({
    mutationFn: (extra?: Record<string, unknown>) => patch<Org>(`/staff/orgs/${org.id}`, extra ?? {
      name: f.name.trim(), time_zone: f.time_zone, require_second_factor: f.require_second_factor, account_manager_id: f.account_manager_id || null, approver_ids: f.approver_ids,
      locations: f.locations.filter((l) => l.name.trim()).map((l) => ({ id: l.id || null, name: l.name.trim(), address: l.address?.trim() || null, phone: l.phone?.trim() || null })),
      allowed_email_domains: f.domains.split(",").map((x) => x.trim()).filter(Boolean), entra_tenant_ids: f.tenants.split(",").map((x) => x.trim()).filter(Boolean) }),
    onSuccess: () => { toast.success("Saved."); qc.invalidateQueries({ queryKey: ["staff-org", org.id] }); qc.invalidateQueries({ queryKey: ["staff-orgs"] }); },
  });
  const leads = (members.data ?? []).filter((u) => ["manager", "executive"].includes(u.role) && u.status !== "disabled");
  const setLoc = (i: number, key: "name" | "address" | "phone", value: string) => setF((v) => ({ ...v, locations: v.locations.map((l, n) => (n === i ? { ...l, [key]: value } : l)) }));
  return (
    <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); if (editable && f.name.trim().length >= 2) save.mutate(undefined); }}>
      <Card as="div" className="p-5">
        <fieldset disabled={!editable} className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">{(ids) => <Input ids={ids} value={f.name} maxLength={160} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
          <Field label="Time zone" hint="Dates and the monthly report use this time zone.">{(ids) => <Select ids={ids} value={f.time_zone} onChange={(e) => setF({ ...f, time_zone: e.target.value })}>{!ZONES.some(([v]) => v === f.time_zone) && <option value={f.time_zone}>{f.time_zone}</option>}{ZONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
          <Field label="Account manager" optional hint="Gets requests for new services and event registrations.">{(ids) => <Select ids={ids} value={f.account_manager_id} onChange={(e) => setF({ ...f, account_manager_id: e.target.value })}><option value="">None</option>{team.data?.items.filter((m) => m.role !== "technician").map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}</Field>
          <Field label="Allowed email domains" optional hint="Comma separated. Empty: any address can be invited.">{(ids) => <Input ids={ids} value={f.domains} placeholder="company.com" onChange={(e) => setF({ ...f, domains: e.target.value })} />}</Field>
          <Field label="Microsoft tenant IDs" optional hint="For Sign in with Microsoft. Comma separated.">{(ids) => <Input ids={ids} value={f.tenants} onChange={(e) => setF({ ...f, tenants: e.target.value })} />}</Field>
          <label className="flex items-center gap-3 self-end pb-2 font-semibold"><Toggle checked={f.require_second_factor} onChange={(v) => setF({ ...f, require_second_factor: v })} label="Require multi-factor sign-in" />Require multi-factor sign-in</label>
        </fieldset>
      </Card>
      <Card as="div">
        <CardTitle action={editable && <Button variant="outline" size="sm" icon={Plus} onClick={() => setF((v) => ({ ...v, locations: [...v.locations, { id: "", name: "", address: "", phone: "" }] }))}>Add an office</Button>}>Offices</CardTitle>
        <fieldset disabled={!editable} className="space-y-3 p-5">
          {f.locations.length === 0 && <p className="text-muted">No offices yet.</p>}
          {f.locations.map((l, i) => (
            <div key={l.id || `new-${i}`} className="grid gap-3 rounded-xl bg-ice p-3 sm:grid-cols-[1fr_1.4fr_0.8fr_auto]">
              <label><span className="sr-only">Office name</span><Input value={l.name} placeholder="Name" maxLength={120} onChange={(e) => setLoc(i, "name", e.target.value)} /></label>
              <label><span className="sr-only">Address</span><Input value={l.address ?? ""} placeholder="Address" maxLength={300} onChange={(e) => setLoc(i, "address", e.target.value)} /></label>
              <label><span className="sr-only">Phone</span><Input value={l.phone ?? ""} placeholder="Phone" maxLength={40} onChange={(e) => setLoc(i, "phone", e.target.value)} /></label>
              <button type="button" className="grid size-11 place-items-center rounded-lg text-brick hover:bg-rose" aria-label={`Remove ${l.name || "this office"}`} onClick={() => setF((v) => ({ ...v, locations: v.locations.filter((_, n) => n !== i) }))}><Trash2 className="size-4" /></button>
            </div>
          ))}
        </fieldset>
      </Card>
      <Card as="div" className="p-5">
        <h2 className="text-[19px] font-semibold">Who approves requests?</h2>
        <p className="mb-3 text-muted">Leave empty and every manager and executive who covers the office of a request can approve it.</p>
        {leads.length === 0 ? <p className="text-muted">This organization has no manager or executive yet.</p> : (
          <div className="flex flex-wrap gap-2">
            {leads.map((u) => {
              const on = f.approver_ids.includes(u.id);
              return <button key={u.id} type="button" disabled={!editable} aria-pressed={on} onClick={() => setF((v) => ({ ...v, approver_ids: on ? v.approver_ids.filter((x) => x !== u.id) : [...v.approver_ids, u.id] }))}
                className={`min-h-10 rounded-full border px-4 text-[14px] font-semibold ${on ? "border-navy bg-navy text-white" : "border-powder bg-white hover:border-navy"}`}>{u.name} · {u.role_label}</button>;
            })}
          </div>
        )}
      </Card>
      <FormError error={save.error} />
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {can("staff.admin") ? (org.status === "disabled"
            ? <Button variant="outline" onClick={() => save.mutate({ status: "active" })}>Enable this organization</Button>
            : <Button variant="ghost" className="!text-brick" onClick={() => { if (window.confirm(`Disable ${org.name}? Everyone of this organization is signed out and cannot sign in.`)) save.mutate({ status: "disabled" }); }}>Disable this organization</Button>) : <span />}
          <Button type="submit" variant="navy" loading={save.isPending} disabled={f.name.trim().length < 2}>Save changes</Button>
        </div>
      )}
    </form>
  );
}

function initial(org: Org) {
  return { name: org.name, time_zone: org.time_zone, require_second_factor: org.require_second_factor, account_manager_id: org.account_manager_id ?? "", approver_ids: org.approver_ids ?? [],
    locations: org.locations.map((l) => ({ id: l.id, name: l.name, address: l.address ?? "", phone: l.phone ?? "" })), domains: org.allowed_email_domains.join(", "), tenants: org.entra_tenant_ids.join(", ") };
}

function OrgFeatures({ org }: { org: Org }) {
  const qc = useQueryClient();
  const { can } = useSession();
  const set = useMutation({ mutationFn: (body: Record<string, boolean>) => patch<Org>(`/staff/orgs/${org.id}/features`, body), onError: failed,
    onSuccess: (updated) => { qc.setQueryData(["staff-org", org.id], (old: Org | undefined) => ({ ...old, ...updated })); qc.invalidateQueries({ queryKey: ["staff-orgs"] }); } });
  return (
    <Card>
      <CardTitle eyebrow={can("staff.admin") ? "Changes are written to the audit log" : "Only an administrator can change these"}>Switches</CardTitle>
      <ul className="mt-3 divide-y divide-ice">
        {FEATURES.map(([key, label, hint]) => (
          <li key={key} className="flex items-center gap-4 px-5 py-3.5">
            <div className="min-w-0 flex-1"><p className="font-semibold">{label}</p><p className="text-[13px] text-muted">{hint}</p></div>
            <Toggle checked={!!org.features[key]} disabled={!can("staff.admin") || set.isPending} label={label} onChange={(value) => set.mutate({ [key]: value })} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ------------------------------------------------------------ records typed in by staff
const ASSET_FIELDS = (org: Org): FieldDef[] => [
  { key: "label", label: "Name or tag", required: true, max: 80, half: true },
  { key: "kind", label: "Kind", type: "select", half: true, options: [["laptop", "Laptop"], ["desktop", "Desktop"], ["server", "Server"], ["network", "Network device"], ["phone", "Phone"], ["other", "Other"]] },
  { key: "os", label: "Operating system", max: 80, half: true },
  { key: "location_id", label: "Office", type: "select", half: true, options: [["", "Not set"], ...org.locations.map((l) => [l.id, l.name] as [string, string])] },
  { key: "purchased_at", label: "Bought on", type: "date", half: true },
  { key: "warranty_end", label: "Warranty ends", type: "date", half: true },
  { key: "support_end", label: "Support ends", type: "date", half: true, hint: "For example the end of security updates." },
  { key: "note", label: "Note", max: 200, half: true },
];
const LICENSE_FIELDS: FieldDef[] = [
  { key: "name", label: "Name", required: true, max: 120 },
  { key: "seats", label: "Seats", type: "number", half: true }, { key: "in_use", label: "In use", type: "number", half: true },
  { key: "renews_at", label: "Renews on", type: "date", half: true }, { key: "note", label: "Note", max: 200, half: true },
];
const ROADMAP_FIELDS: FieldDef[] = [
  { key: "quarter", label: "Quarter", required: true, placeholder: "2027-Q1", hint: "Written as 2027-Q1.", half: true },
  { key: "status", label: "Status", type: "select", half: true, options: [["planned", "Planned"], ["approved", "Approved"], ["done", "Done"]] },
  { key: "title", label: "Title", required: true, max: 160 },
  { key: "description", label: "Description", type: "textarea", max: 600, rows: 3 },
  { key: "estimated_cost", label: "Estimated cost (USD)", type: "number", half: true }, { key: "order", label: "Order in the list", type: "number", half: true },
];

function Records({ org, path, title, fields, columns }: { org: Org; path: string; title: string; fields: FieldDef[]; columns: (r: Values) => string[] }) {
  const qc = useQueryClient();
  const key = ["staff-records", org.id, path];
  const list = useQuery({ queryKey: key, queryFn: () => get<{ items: (Values & { id: string })[] }>(`/staff/orgs/${org.id}/${path}`) });
  const users = useQuery({ queryKey: ["staff-users", "client", org.id], queryFn: () => get<User[]>("/staff/users", { org_id: org.id, kind: "client" }), enabled: path === "assets" });
  const [editing, setEditing] = useState<{ id?: string; values: Values } | null>(null);
  const all: FieldDef[] = path === "assets" ? [...fields.slice(0, 3), { key: "assigned_user_id", label: "Used by", type: "select", half: true, options: [["", "Shared or not assigned"], ...(users.data ?? []).map((u) => [u.id, u.name] as [string, string])] }, ...fields.slice(3)] : fields;
  const save = useMutation({
    mutationFn: () => { const body = { ...clean(all, editing!.values) }; if ("order" in body && body.order == null) body.order = 0; return editing!.id ? put(`/staff/orgs/${org.id}/${path}/${editing!.id}`, body) : post(`/staff/orgs/${org.id}/${path}`, body); },
    onSuccess: () => { toast.success("Saved."); setEditing(null); qc.invalidateQueries({ queryKey: key }); },
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/staff/orgs/${org.id}/${path}/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: key }), onError: failed });
  return (
    <Card>
      <CardTitle eyebrow={org.is_demo ? "Sample data" : "Typed in by staff"} action={<Button variant="outline" size="sm" icon={Plus} onClick={() => { save.reset(); setEditing({ values: toForm(all) }); }}>Add</Button>}>{title}</CardTitle>
      <div className="mt-3">
        <QueryState query={list} isEmpty={(d) => d.items.length === 0} empty={<EmptyState title={`No ${title.toLowerCase()} on record`} text="Clients see this list once its switch is on." />}>
          {(d) => (
            <ul className="divide-y divide-ice">
              {d.items.map((r) => {
                const [main, ...rest] = columns(r);
                return (
                  <li key={r.id} className="flex items-center gap-4 px-5 py-3">
                    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{main}</p><p className="truncate text-[13px] text-muted">{rest.filter(Boolean).join(" · ")}</p></div>
                    <Button variant="ghost" size="sm" icon={Pencil} onClick={() => { save.reset(); setEditing({ id: r.id, values: toForm(all, r) }); }}>Edit</Button>
                    <button type="button" className="grid size-9 place-items-center rounded-lg text-brick hover:bg-rose" aria-label={`Delete ${main}`} onClick={() => { if (window.confirm(`Delete ${main}?`)) remove.mutate(r.id); }}><Trash2 className="size-4" /></button>
                  </li>
                );
              })}
            </ul>
          )}
        </QueryState>
      </div>
      <Modal open={!!editing} onClose={() => setEditing(null)} wide title={editing?.id ? `Edit ${title.toLowerCase()}` : `Add to ${title.toLowerCase()}`}>
        {editing && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!missing(all, editing.values)) save.mutate(); }}>
            <AutoFields fields={all} values={editing.values} onChange={(values) => setEditing({ ...editing, values })} />
            <FormError error={save.error} />
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" variant="navy" loading={save.isPending} disabled={missing(all, editing.values)}>Save</Button></div>
          </form>
        )}
      </Modal>
    </Card>
  );
}
