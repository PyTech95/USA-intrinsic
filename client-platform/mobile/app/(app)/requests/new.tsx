// Get help: the request form, plus the other kinds of request (purchase, visit, new employee, leaver).
import { useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { useLocalSearchParams, useRouter } from "expo-router";
import { HelpCircle, KeyRound, Mail, Monitor, Phone, Printer, Send, Wifi } from "lucide-react-native";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { View } from "react-native";
import { AttachBar, FileList, useAttach } from "@/components/blocks";
import { Choices } from "@/components/forms";
import { Button, Card, Field, Input, Page, Tap, Toggle, toast, TopBar, Txt } from "@/components/ui";
import { ApiError, type LocalFile } from "@/api";
import { keepForLater, sendRequest, useOnline, useSaved, type Pending } from "@/data";
import { LeaverForm, NewEmployeeForm, OfficeChoice, PrivacyNote, Problem, PurchaseForm, VisitForm } from "@/screens/request-forms";
import { useSession } from "@/session";
import { store } from "@/storage";
import { t } from "@/strings";
import { c, font, space } from "@/theme";

type Kind = "help" | "purchase" | "visit" | "new-employee" | "leaver";
const ICONS: Record<string, ComponentType<{ size?: number; color?: string }>> = { email: Mail, computer: Monitor, network: Wifi, access: KeyRound, printer: Printer, other: HelpCircle };
const DRAFT = "draft:new-request";

export default function NewRequest() {
  const router = useRouter();
  const params = useLocalSearchParams<{ type?: string; article?: string }>();
  const { can, feature } = useSession();
  const kinds = ([
    { value: "help", label: "Something is not working", show: true },
    { value: "purchase", label: "Software, equipment or access", show: true },
    { value: "visit", label: "Book a visit", show: feature("book_visit") },
    { value: "new-employee", label: "New employee", show: can("onboarding.request") },
    { value: "leaver", label: "Leaver", show: can("onboarding.request") },
  ] as { value: Kind; label: string; show: boolean }[]).filter((k) => k.show);
  const wanted = (params.type ?? "help") as Kind;
  const [kind, setKind] = useState<Kind>(kinds.some((k) => k.value === wanted) ? wanted : "help");
  const title = kind === "help" ? t.getHelpNow : kinds.find((k) => k.value === kind)!.label;
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title={title} onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      <View style={{ backgroundColor: c.white, paddingHorizontal: space.lg, paddingBottom: 10 }}>
        <Choices scroll label="What do you need?" value={kind} onChange={setKind} options={kinds} />
      </View>
      {kind === "help" && <HelpForm article={params.article} />}
      {kind === "purchase" && <PurchaseForm />}
      {kind === "visit" && <VisitForm />}
      {kind === "new-employee" && <NewEmployeeForm />}
      {kind === "leaver" && <LeaverForm />}
    </View>
  );
}

function HelpForm({ article }: { article?: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { feature, me } = useSession();
  const online = useOnline();
  const [category, setCategory] = useState("email");
  const [description, setDescription] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  const [deviceLabel, setDeviceLabel] = useState("");
  const [office, setOffice] = useState("");
  const [callback, setCallback] = useState(false);
  const [phone, setPhone] = useState(me?.user.phone ?? "");
  const [when, setWhen] = useState("");
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const ref = useRef(`app-${Crypto.randomUUID()}`);
  const devices = useSaved<{ items: { id: string; label: string; os?: string | null }[] }>(["my-devices"], "/tickets/devices");
  const attach = useAttach((added) => setFiles((all) => [...all, ...added].slice(0, 8)));

  // The text is never lost: it is kept on the phone until the request is sent.
  useEffect(() => { void store.get<string>(DRAFT).then((v) => { if (v) setDescription((cur) => cur || v); }); }, []);
  useEffect(() => { const timer = setTimeout(() => { void (description ? store.set(DRAFT, description) : store.remove(DRAFT)); }, 400); return () => clearTimeout(timer); }, [description]);

  const short = description.trim().length < 3;
  const onFile = devices.data?.items ?? [];
  const send = async () => {
    setTried(true);
    if (short || busy) return;
    const text = description.trim();
    const item: Pending = {
      ref: ref.current, files, created_at: new Date().toISOString(), subject: text.split(/[\n.!?]/)[0].slice(0, 80) || "Request",
      body: {
        category, description: text, urgent, location_id: office || null, about_article: article ?? null,
        device_asset_id: deviceId && deviceId !== "other" ? deviceId : null, device_label: deviceId === "other" || !onFile.length ? deviceLabel.trim() || null : null,
        callback_phone: callback && phone.trim() ? phone.trim() : null, callback_when: callback ? when.trim() || null : null,
      },
    };
    const later = async () => { await keepForLater(item); await store.remove(DRAFT); toast(`Saved. ${t.willSend}.`, "info"); router.replace("/requests"); };
    setBusy(true); setError(null);
    try {
      if (!online) return await later();
      setProgress(files.length ? 0 : null);
      const ticket = await sendRequest(item, setProgress);
      await store.remove(DRAFT);
      for (const key of ["tickets", "home", "dashboard"]) void qc.invalidateQueries({ queryKey: [key] });
      toast("We have your request.");
      router.replace(`/requests/${ticket.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.offline) await later();
      else setError(e);                                  // the text and the files stay on the screen
    } finally { setBusy(false); setProgress(null); }
  };

  return (
    <Page keyboard footer={<Button title={t.sendRequest} kind="amber" icon={Send} loading={busy} onPress={() => void send()} testID="send-request" />}>
      <View style={{ gap: space.lg }}>
        {!online && <View accessibilityRole="alert" style={{ backgroundColor: c.peach, borderRadius: 10, padding: 10 }}><Txt v="small" color={c.umber} style={{ fontFamily: font.medium }}>You are offline. Write your request now. {t.willSend}.</Txt></View>}
        <View accessibilityRole="radiogroup" accessibilityLabel="What is it about?">
          <Txt v="label" style={{ marginBottom: 8 }}>What is it about?</Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {Object.entries(t.categories).map(([value, label]) => {
              const Icon = ICONS[value];
              const on = category === value;
              return (
                <Tap key={value} role="radio" selected={on} onPress={() => setCategory(value)} label={`${label}. ${t.categoryHints[value]}`} testID={`category-${value}`}
                  style={{ width: "31.4%", minHeight: 74, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? c.navy : c.powder, backgroundColor: on ? c.sky : c.white, alignItems: "center", justifyContent: "center", gap: 5, padding: 6 }}>
                  <Icon size={21} color={on ? c.navy : c.muted} />
                  <Txt maxFontSizeMultiplier={1.3} style={{ fontFamily: font.semibold, fontSize: 13.5, color: c.midnight }}>{label}</Txt>
                </Tap>
              );
            })}
          </View>
        </View>

        <Field label="What is happening?" error={tried && short ? "Please describe the problem in a few words." : null} hint="The first sentence becomes the title of your request.">
          <Input value={description} onChangeText={setDescription} multiline maxLength={5000} invalid={tried && short} placeholder="For example: Outlook closes when I open an attachment. It started this morning."
            accessibilityLabel="What is happening?" testID="description" style={{ minHeight: 120, textAlignVertical: "top", paddingTop: 12 }} />
        </Field>
        <PrivacyNote />

        <Card style={{ padding: 14, borderColor: urgent ? c.deepamber : c.line, backgroundColor: urgent ? "#fdeede" : c.white }}>
          <Toggle value={urgent} onChange={setUrgent} label={t.workStopped} hint="We treat the request as urgent." />
        </Card>

        <View style={{ gap: 8 }}>
          <Txt v="label">Photo, video or voice note <Txt v="small">(optional)</Txt></Txt>
          <AttachBar attach={attach} />
          <FileList files={files} onRemove={(uri) => setFiles((all) => all.filter((f) => f.uri !== uri))} progress={progress} />
          <Txt v="small" style={{ fontSize: 12.5 }}>A photo of the screen helps a lot. Videos up to 60 seconds, voice notes up to 5 minutes.</Txt>
        </View>

        {onFile.length > 0 ? (
          <View style={{ gap: 8 }}>
            <Txt v="label">Device <Txt v="small">(optional)</Txt></Txt>
            <Choices label="Device" value={deviceId} onChange={(v) => setDeviceId(v === deviceId ? "" : v)} options={[...onFile.map((d) => ({ value: d.id, label: d.label, hint: "on file" })), { value: "other", label: "Another device" }]} />
            {deviceId === "other" && <Input value={deviceLabel} onChangeText={setDeviceLabel} maxLength={80} placeholder="Which device?" accessibilityLabel="Which device?" />}
          </View>
        ) : (
          <Field label="Device" optional hint="For example the name on the sticker, or 'front desk PC'."><Input value={deviceLabel} onChangeText={setDeviceLabel} maxLength={80} accessibilityLabel="Device" /></Field>
        )}
        <OfficeChoice value={office} onChange={setOffice} />

        {feature("call_me_back") && (
          <Card style={{ padding: 14, gap: 12 }}>
            <Toggle value={callback} onChange={setCallback} label="Call me back" hint="The service desk phones you about this request." />
            {callback && (
              <>
                <Field label="Phone number"><Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" maxLength={40} accessibilityLabel="Phone number" /></Field>
                <Field label="Best time" optional><Input value={when} onChangeText={setWhen} maxLength={80} placeholder="For example: after 2 PM" accessibilityLabel="Best time" /></Field>
              </>
            )}
          </Card>
        )}
        {!!me?.support?.phone && urgent && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Phone size={15} color={c.muted} /><Txt v="small" style={{ flex: 1 }}>If nothing works at all, you can also phone us: {me.support.phone}.</Txt></View>
        )}
        <Problem error={error} />
      </View>
    </Page>
  );
}
