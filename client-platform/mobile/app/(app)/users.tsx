// Users (managers and executives): invite people, set their role and offices, disable or remove them.
import { useQueryClient } from "@tanstack/react-query";
import { MailPlus, Smartphone, Trash2, UserCog, UserPlus, Users } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Choices, Sheet } from "@/components/forms";
import { Avatar, Button, Card, Chip, EmptyState, fail, Field, Input, Load, Page, Rise, Tap, toast, TopBar, Txt } from "@/components/ui";
import { del, patch, post, type User } from "@/api";
import { useSaved } from "@/data";
import { ago } from "@/format";
import { Problem } from "@/screens/request-forms";
import { useSession } from "@/session";
import { t } from "@/strings";
import { c, space } from "@/theme";

type Draft = { id?: string; email: string; name: string; role: string; scope: string; location_ids: string[]; job_title: string; phone: string };
const EMPTY: Draft = { email: "", name: "", role: "employee", scope: "org", location_ids: [], job_title: "", phone: "" };
const ROLE_HELP: Record<string, string> = {
  employee: "Sends requests and follows their own.",
  manager: "Also sees all requests, approves, manages users, sees reports.",
  executive: "Everything a manager can do, plus agreements, invoices and the roadmap.",
};

export default function UsersScreen() {
  const qc = useQueryClient();
  const { me } = useSession();
  const users = useSaved<User[]>(["users"], "/users");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [f, setF] = useState<Draft>(EMPTY);
  const [picked, setPicked] = useState<User | null>(null);
  const [removing, setRemoving] = useState<User | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const openForm = (d: Draft) => { setF(d); setError(null); setDraft(d); };
  const offices = me?.org?.locations ?? [];
  const officeName = (id: string) => offices.find((o) => o.id === id)?.name ?? "";
  const refresh = () => qc.invalidateQueries({ queryKey: ["users"] });
  const editing = !!f.id;
  const self = f.id === me?.user.id;
  const valid = f.name.trim().length >= 2 && (editing || /^\S+@\S+\.\S+$/.test(f.email.trim())) && (f.scope === "org" || f.role === "employee" || f.location_ids.length > 0);

  const save = async () => {
    setBusy("save"); setError(null);
    const body = { name: f.name.trim(), role: f.role, scope: f.scope, location_ids: f.location_ids, job_title: f.job_title.trim() || null, phone: f.phone.trim() || null };
    try {
      if (f.id) await patch(`/users/${f.id}`, self ? { ...body, role: undefined } : body);
      else await post("/users", { ...body, email: f.email.trim().toLowerCase() });
      toast(f.id ? "Saved." : "Invitation sent.");
      setDraft(null); void refresh();
    } catch (e) { setError(e); }
    finally { setBusy(null); }
  };
  const act = async (user: User, action: "disable" | "enable" | "resend-invitation" | "reset-second-factor") => {
    setBusy(action);
    try {
      await post(`/users/${user.id}/${action}`);
      toast({ disable: "The user is disabled and signed out.", enable: "The user can sign in again.", "resend-invitation": "The invitation was sent again.", "reset-second-factor": "Done. They set up the authenticator app again at the next sign-in." }[action]);
      setPicked(null); void refresh();
    } catch (e) { fail(e); }
    finally { setBusy(null); }
  };
  const remove = async () => {
    setBusy("remove");
    try { await del(`/users/${removing!.id}`); toast("The user was removed."); setRemoving(null); void refresh(); }
    catch (e) { fail(e); }
    finally { setBusy(null); }
  };
  const edit = (u: User) => { setPicked(null); openForm({ id: u.id, email: u.email, name: u.name, role: u.role, scope: u.scope ?? "org", location_ids: u.location_ids ?? [], job_title: u.job_title ?? "", phone: u.phone ?? "" }); };

  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Users" right={<Tap label="Add a user" onPress={() => openForm({ ...EMPTY })} testID="add-user" style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, paddingHorizontal: 12, marginRight: 6, borderRadius: 10, backgroundColor: c.amber }}><UserPlus size={17} color={c.midnight} /><Txt v="label">Add</Txt></Tap>} />
      <Page onRefresh={() => users.refetch()} refreshing={users.isRefetching}>
        <Txt v="small" style={{ marginBottom: space.md }}>Invite people by email, set what they can do, and remove them when they leave.</Txt>
        <Load q={users} empty={<Card><EmptyState icon={Users} title="No users yet" action="Add a user" onAction={() => openForm({ ...EMPTY })} /></Card>}>
          {(items) => (
            <View style={{ gap: space.md }}>
              {items.map((u, i) => (
                <Rise key={u.id} i={Math.min(i, 6)}><Card onPress={() => setPicked(u)} hint="Opens the actions for this user" style={{ padding: space.lg, gap: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                    <Avatar name={u.name} tone={u.status === "disabled" ? "ice" : "navy"} />
                    <View style={{ flex: 1 }}>
                      <Txt v="heading" numberOfLines={1}>{u.name}{u.id === me?.user.id ? " (you)" : ""}</Txt>
                      <Txt v="small" numberOfLines={1}>{u.email}</Txt>
                    </View>
                  </View>
                  <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                    <Chip tone={u.role === "executive" ? "navy" : u.role === "manager" ? "blue" : "grey"}>{u.role_label}</Chip>
                    {u.status === "invited" && <Chip tone="amber">Invited</Chip>}
                    {u.status === "disabled" && <Chip tone="red">Disabled</Chip>}
                    {u.second_factor && <Chip tone="green">Multi-factor on</Chip>}
                  </View>
                  <Txt v="small" style={{ fontSize: 12.5 }}>{u.scope === "locations" || u.role === "employee" ? (u.location_ids ?? []).map(officeName).filter(Boolean).join(", ") || "No office set" : "Whole organization"}{u.last_login_at ? ` · Last sign-in ${ago(u.last_login_at)}` : ""}</Txt>
                </Card></Rise>
              ))}
            </View>
          )}
        </Load>
      </Page>

      <Sheet open={!!picked} onClose={() => setPicked(null)} title={picked?.name ?? ""} text={picked?.email}>
        {picked && (
          <>
            <Button title="Edit" kind="outline" icon={UserCog} onPress={() => edit(picked)} />
            {picked.status === "invited" && <Button title="Send the invitation again" kind="outline" icon={MailPlus} loading={busy === "resend-invitation"} onPress={() => void act(picked, "resend-invitation")} />}
            {picked.second_factor && picked.id !== me?.user.id && <Button title="Lost phone: reset multi-factor sign-in" kind="outline" icon={Smartphone} loading={busy === "reset-second-factor"} onPress={() => void act(picked, "reset-second-factor")} />}
            {picked.id !== me?.user.id && (picked.status === "disabled"
              ? <Button title="Enable" kind="outline" loading={busy === "enable"} onPress={() => void act(picked, "enable")} />
              : <Button title="Disable" kind="outline" loading={busy === "disable"} onPress={() => void act(picked, "disable")} />)}
            {picked.id !== me?.user.id && <Button title="Remove" kind="danger" icon={Trash2} onPress={() => { setRemoving(picked); setPicked(null); }} />}
          </>
        )}
      </Sheet>

      <Sheet open={!!removing} onClose={() => setRemoving(null)} title={`Remove ${removing?.name ?? ""}?`} text="They are signed out everywhere and cannot sign in again. Their past requests stay, shown as from a former user.">
        <Button title="Remove user" kind="danger" loading={busy === "remove"} onPress={() => void remove()} />
        <Button title={t.cancel} kind="outline" onPress={() => setRemoving(null)} />
      </Sheet>

      <Sheet open={!!draft} onClose={() => setDraft(null)} title={editing ? "Edit user" : "Add a user"} text={editing ? undefined : "We send an invitation by email. They sign in with a 6-digit code, so there is no password."}>
        <Field label="Full name"><Input value={f.name} onChangeText={(name) => setF({ ...f, name })} maxLength={120} autoCapitalize="words" accessibilityLabel="Full name" testID="user-name" /></Field>
        <Field label="Work email"><Input value={f.email} onChangeText={(email) => setF({ ...f, email })} editable={!editing} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} accessibilityLabel="Work email" testID="user-email" style={editing ? { opacity: 0.6 } : undefined} /></Field>
        <Field label="Job title" optional><Input value={f.job_title} onChangeText={(job_title) => setF({ ...f, job_title })} maxLength={120} accessibilityLabel="Job title" /></Field>
        <Field label="Phone" optional><Input value={f.phone} onChangeText={(phone) => setF({ ...f, phone })} keyboardType="phone-pad" maxLength={40} accessibilityLabel="Phone" /></Field>
        {!self && (
          <View style={{ gap: 8 }}>
            <Txt v="label">Role</Txt>
            <Choices label="Role" value={f.role} onChange={(role) => setF({ ...f, role, scope: role === "employee" ? "org" : f.scope })}
              options={[{ value: "employee", label: "Employee" }, { value: "manager", label: "Manager" }, ...(me?.user.role === "executive" || f.role === "executive" ? [{ value: "executive", label: "Executive" }] : [])]} />
            <Txt v="small">{ROLE_HELP[f.role]}</Txt>
          </View>
        )}
        {offices.length > 1 && (
          <View style={{ gap: 8 }}>
            <Txt v="label">{f.role === "employee" ? "Office" : "Which offices does this person look after?"}</Txt>
            {f.role !== "employee" && <Choices label="Scope" value={f.scope} onChange={(scope) => setF({ ...f, scope })} options={[{ value: "org", label: "The whole organization" }, { value: "locations", label: "Only some offices" }]} />}
            {(f.role === "employee" || f.scope === "locations") && <Choices label="Offices" value={f.location_ids} onChange={(id) => setF({ ...f, location_ids: f.location_ids.includes(id) ? f.location_ids.filter((x) => x !== id) : [...f.location_ids, id] })} options={offices.map((o) => ({ value: o.id, label: o.name }))} />}
          </View>
        )}
        <Problem error={error} />
        <Button title={editing ? t.save : "Send invitation"} kind="navy" loading={busy === "save"} disabled={!valid} onPress={() => void save()} testID="save-user" />
      </Sheet>
    </View>
  );
}
