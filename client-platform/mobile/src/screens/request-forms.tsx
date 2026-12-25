// The other kinds of request: software or equipment, a visit, a new employee, a leaver.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Send } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { ApiError, post, type TicketDetail } from "../api";
import { Choices, DateField, dayKey } from "../components/forms";
import { Button, Field, Input, Page, toast, Txt } from "../components/ui";
import { useSession } from "../session";
import { t } from "../strings";
import { c, font, space } from "../theme";

export const PrivacyNote = () => <Txt v="small">{t.noPatientData}</Txt>;

export function Problem({ error }: { error: unknown }) {
  if (!error) return null;
  return <View accessibilityRole="alert" style={{ backgroundColor: c.rose, borderRadius: 10, padding: 12 }}><Txt color={c.danger} style={{ fontFamily: font.medium, fontSize: 14.5 }}>{error instanceof ApiError ? error.message : "Something went wrong. Please try again."}</Txt></View>;
}

/** Shown only to people who belong to more than one office. */
export function OfficeChoice({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { me } = useSession();
  const all = me?.org?.locations ?? [];
  const mine = me?.user.role === "employee" || me?.user.scope === "locations" ? all.filter((o) => me.user.location_ids?.includes(o.id)) : all;
  if (mine.length < 2) return null;
  return (
    <View style={{ gap: 8 }}>
      <Txt v="label">Office</Txt>
      <Choices label="Office" value={value} onChange={(v) => onChange(v === value ? "" : v)} options={mine.map((o) => ({ value: o.id, label: o.name }))} />
    </View>
  );
}

/** Sends a form, then opens the new request. */
function useCreate(path: string, done = "We have your request.") {
  const qc = useQueryClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async (body: Record<string, unknown>, to = path) => {
    setBusy(true); setError(null);
    try {
      const ticket = await post<TicketDetail>(to, body);
      toast(ticket.approval && (ticket.approval as { status?: string }).status === "waiting" ? "Sent. A manager approves it before work starts." : done);
      for (const key of ["tickets", "home", "approvals", "dashboard"]) void qc.invalidateQueries({ queryKey: [key] });
      router.replace(`/requests/${ticket.id}`);
    } catch (e) { setError(e); }
    finally { setBusy(false); }
  };
  return { run, busy, error };
}

function FormPage({ children, onSend, busy, disabled }: { children: ReactNode; onSend: () => void; busy: boolean; disabled?: boolean }) {
  return (
    <Page keyboard footer={<Button title={t.sendRequest} kind="amber" icon={Send} loading={busy} disabled={disabled} onPress={onSend} testID="send-request" />}>
      <View style={{ gap: space.lg }}>{children}</View>
    </Page>
  );
}

export function PurchaseForm() {
  const { can } = useSession();
  const [type, setType] = useState<"software" | "hardware" | "access">("software");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [office, setOffice] = useState("");
  const create = useCreate("/approvals/requests");
  const ok = title.trim().length >= 3;
  return (
    <FormPage busy={create.busy} disabled={!ok} onSend={() => void create.run({ type, title: title.trim(), details: details.trim(), location_id: office || null })}>
      {!can("approval.decide") && <View style={{ backgroundColor: c.sky, borderRadius: 10, padding: 12 }}><Txt color={c.navy} style={{ fontSize: 14.5 }}>A manager of your organization approves this before the service desk starts.</Txt></View>}
      <View style={{ gap: 8 }}>
        <Txt v="label">What do you need?</Txt>
        <Choices label="What do you need?" value={type} onChange={setType} options={[{ value: "software", label: "Software" }, { value: "hardware", label: "Equipment" }, { value: "access", label: "Access to a folder or a system" }]} />
      </View>
      <Field label="Name" hint="For example: PDF editor, second monitor, access to the Finance folder."><Input value={title} onChangeText={setTitle} maxLength={160} accessibilityLabel="Name" testID="purchase-title" /></Field>
      <Field label="Why do you need it?" optional><Input value={details} onChangeText={setDetails} multiline maxLength={2000} accessibilityLabel="Why do you need it?" style={{ minHeight: 90, textAlignVertical: "top", paddingTop: 12 }} /></Field>
      <OfficeChoice value={office} onChange={setOffice} />
      <Problem error={create.error} />
    </FormPage>
  );
}

const WINDOWS = ["Morning, 9 AM to 12 PM", "Afternoon, 12 PM to 5 PM", "Any time during office hours"];
export function VisitForm() {
  const [day, setDay] = useState("");
  const [window_, setWindow] = useState(WINDOWS[0]);
  const [notes, setNotes] = useState("");
  const [office, setOffice] = useState("");
  const create = useCreate("/visits", "Sent. We will confirm the day and time in the chat.");
  return (
    <FormPage busy={create.busy} disabled={!day} onSend={() => void create.run({ preferred_date: day, time_window: window_, notes: notes.trim(), location_id: office || null })}>
      <DateField label="Preferred date" value={day} onChange={setDay} min={dayKey(new Date())} />
      <View style={{ gap: 8 }}>
        <Txt v="label">Time window</Txt>
        <Choices label="Time window" value={window_} onChange={setWindow} options={WINDOWS.map((w) => ({ value: w, label: w }))} />
      </View>
      <OfficeChoice value={office} onChange={setOffice} />
      <Field label="What should we look at?" optional><Input value={notes} onChangeText={setNotes} multiline maxLength={2000} accessibilityLabel="What should we look at?" style={{ minHeight: 90, textAlignVertical: "top", paddingTop: 12 }} /></Field>
      <Txt v="small">This is a request for a visit. The service desk confirms the day and time with you.</Txt>
      <Problem error={create.error} />
    </FormPage>
  );
}

const LICENSES = ["Microsoft 365", "Adobe Acrobat", "Teams Phone"];
const DEVICES = ["Laptop", "Desktop", "No new device"];
export function NewEmployeeForm() {
  const [f, setF] = useState({ name: "", job_title: "", department: "", start_date: "", manager_name: "", device_needed: "Laptop", access_needed: "", notes: "" });
  const [licenses, setLicenses] = useState<string[]>(["Microsoft 365"]);
  const [office, setOffice] = useState("");
  const create = useCreate("/onboarding/new-employee", "Sent. We will have everything ready for the first day.");
  const set = (key: keyof typeof f) => (value: string) => setF((v) => ({ ...v, [key]: value }));
  const ok = f.name.trim().length >= 2 && !!f.start_date;
  return (
    <FormPage busy={create.busy} disabled={!ok} onSend={() => void create.run({ ...f, licenses, location_id: office || null })}>
      <Field label="Full name"><Input value={f.name} onChangeText={set("name")} maxLength={120} autoCapitalize="words" accessibilityLabel="Full name" testID="employee-name" /></Field>
      <DateField label="Start date" value={f.start_date} onChange={set("start_date")} />
      <Field label="Job title" optional><Input value={f.job_title} onChangeText={set("job_title")} maxLength={120} accessibilityLabel="Job title" /></Field>
      <Field label="Department" optional><Input value={f.department} onChangeText={set("department")} maxLength={120} accessibilityLabel="Department" /></Field>
      <Field label="Manager" optional><Input value={f.manager_name} onChangeText={set("manager_name")} maxLength={120} autoCapitalize="words" accessibilityLabel="Manager" /></Field>
      <OfficeChoice value={office} onChange={setOffice} />
      <View style={{ gap: 8 }}>
        <Txt v="label">Device needed</Txt>
        <Choices label="Device needed" value={f.device_needed} onChange={set("device_needed")} options={DEVICES.map((d) => ({ value: d, label: d }))} />
      </View>
      <View style={{ gap: 8 }}>
        <Txt v="label">Licenses</Txt>
        <Choices label="Licenses" value={licenses} onChange={(name) => setLicenses((all) => (all.includes(name) ? all.filter((x) => x !== name) : [...all, name]))} options={LICENSES.map((l) => ({ value: l, label: l }))} />
      </View>
      <Field label="Access needed" optional hint="Folders, systems or groups."><Input value={f.access_needed} onChangeText={set("access_needed")} maxLength={500} accessibilityLabel="Access needed" /></Field>
      <Field label="Notes" optional><Input value={f.notes} onChangeText={set("notes")} multiline maxLength={2000} accessibilityLabel="Notes" style={{ minHeight: 80, textAlignVertical: "top", paddingTop: 12 }} /></Field>
      <PrivacyNote />
      <Problem error={create.error} />
    </FormPage>
  );
}

export function LeaverForm() {
  const [f, setF] = useState({ name: "", last_day: "", last_time: "", forward_email_to: "", device_return: "", notes: "" });
  const [office, setOffice] = useState("");
  const create = useCreate("/onboarding/leaver", "Sent. We will close the accounts on the last day.");
  const set = (key: keyof typeof f) => (value: string) => setF((v) => ({ ...v, [key]: value }));
  const ok = f.name.trim().length >= 2 && !!f.last_day;
  return (
    <FormPage busy={create.busy} disabled={!ok} onSend={() => void create.run({ ...f, forward_email_to: f.forward_email_to.trim() || null, location_id: office || null })}>
      <Field label="Full name"><Input value={f.name} onChangeText={set("name")} maxLength={120} autoCapitalize="words" accessibilityLabel="Full name" testID="leaver-name" /></Field>
      <DateField label="Last day" value={f.last_day} onChange={set("last_day")} />
      <Field label="Time access should end" optional><Input value={f.last_time} onChangeText={set("last_time")} maxLength={40} placeholder="For example: 5:00 PM" accessibilityLabel="Time access should end" /></Field>
      <Field label="Forward email to" optional><Input value={f.forward_email_to} onChangeText={set("forward_email_to")} keyboardType="email-address" autoCapitalize="none" accessibilityLabel="Forward email to" /></Field>
      <OfficeChoice value={office} onChange={setOffice} />
      <Field label="Devices to return" optional><Input value={f.device_return} onChangeText={set("device_return")} maxLength={300} placeholder="For example: laptop and badge to the front desk" accessibilityLabel="Devices to return" /></Field>
      <Field label="Notes" optional><Input value={f.notes} onChangeText={set("notes")} multiline maxLength={2000} accessibilityLabel="Notes" style={{ minHeight: 80, textAlignVertical: "top", paddingTop: 12 }} /></Field>
      <PrivacyNote />
      <Problem error={create.error} />
    </FormPage>
  );
}
