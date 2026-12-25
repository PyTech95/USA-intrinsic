// Need something new? A service or a quote, or a call with the account manager.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Briefcase, Phone } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Choices, DateField, Sheet } from "@/components/forms";
import { Button, Card, EmptyState, Field, Input, Load, Page, Rise, toast, TopBar, Txt } from "@/components/ui";
import { ApiError, post, type CatalogItem, type TicketDetail } from "@/api";
import { useSaved } from "@/data";
import { Problem } from "@/screens/request-forms";
import { t } from "@/strings";
import { c, space } from "@/theme";

export default function ServicesScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const catalog = useSaved<CatalogItem[]>(["catalog"], "/catalog");
  const [item, setItem] = useState<CatalogItem | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [call, setCall] = useState(false);
  const [times, setTimes] = useState("");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const send = async (path: string, body: Record<string, unknown>, done: string) => {
    setBusy(true); setError(null);
    try {
      const ticket = await post<TicketDetail>(path, body);
      for (const key of ["tickets", "home"]) void qc.invalidateQueries({ queryKey: [key] });
      setItem(null); setCall(false);
      toast(done);
      router.replace(`/requests/${ticket.id}`);
    } catch (e) { setError(e); }
    finally { setBusy(false); }
  };
  const missing = (item?.form_fields ?? []).some((f) => f.required && !answers[f.key]?.trim());
  const answer = (key: string) => (value: string) => setAnswers((a) => ({ ...a, [key]: value }));
  // The menu shows this screen only to people who may ask for services. Someone else can still land here from a link:
  // they get the plain "not available" answer and nothing they cannot use.
  const noAccess = catalog.data === undefined && catalog.error instanceof ApiError && catalog.error.status === 403;
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Need something new?" />
      <Page onRefresh={() => catalog.refetch()} refreshing={catalog.isRefetching}>
        {!noAccess && <Txt v="small" style={{ marginBottom: space.md }}>Ask for a service or a quote. It goes to your account manager.</Txt>}
        <Load q={catalog} empty={<Card><EmptyState icon={Briefcase} title="No services are listed yet" text="You can still book a call with your account manager below." /></Card>}>
          {(items) => (
            <View style={{ gap: space.md }}>
              {items.map((s, i) => (
                <Rise key={s.id} i={Math.min(i, 6)}><Card onPress={() => { setItem(s); setAnswers({}); setNotes(""); setError(null); }} hint="Opens a short form" style={{ padding: space.lg, gap: 4 }}>
                  <Txt v="heading">{s.title}</Txt>
                  {!!s.description && <Txt v="small">{s.description}</Txt>}
                  <Txt v="label" color={c.navy} style={{ marginTop: 4, textDecorationLine: "underline" }}>Ask for this</Txt>
                </Card></Rise>
              ))}
            </View>
          )}
        </Load>
        {!noAccess && (
          <Card style={{ padding: space.lg, gap: 10, marginTop: space.md }}>
            <Txt v="heading">Not sure what you need?</Txt>
            <Txt v="small">Book a call with your account manager.</Txt>
            <Button title="Book a call" kind="outline" icon={Phone} onPress={() => { setError(null); setCall(true); }} testID="book-call" />
          </Card>
        )}
      </Page>

      <Sheet open={!!item} onClose={() => setItem(null)} title={item?.title ?? ""} text={item?.description || undefined}>
        {(item?.form_fields ?? []).map((f) => f.type === "select"
          ? <View key={f.key} style={{ gap: 8 }}><Txt v="label">{f.label}{f.required ? "" : " (optional)"}</Txt><Choices label={f.label} value={answers[f.key] ?? ""} onChange={answer(f.key)} options={(f.options ?? []).map((o) => ({ value: o, label: o }))} /></View>
          : f.type === "date" ? <DateField key={f.key} label={f.label} optional={!f.required} value={answers[f.key] ?? ""} onChange={answer(f.key)} />
          : <Field key={f.key} label={f.label} optional={!f.required}><Input value={answers[f.key] ?? ""} onChangeText={answer(f.key)} multiline={f.type === "textarea"} keyboardType={f.type === "number" ? "number-pad" : "default"} accessibilityLabel={f.label}
              style={f.type === "textarea" ? { minHeight: 80, textAlignVertical: "top", paddingTop: 12 } : undefined} /></Field>)}
        <Field label="Anything else we should know?" optional><Input value={notes} onChangeText={setNotes} multiline maxLength={2000} accessibilityLabel="Anything else we should know?" style={{ minHeight: 80, textAlignVertical: "top", paddingTop: 12 }} /></Field>
        <Problem error={error} />
        <Button title={t.sendRequest} kind="amber" loading={busy} disabled={missing} onPress={() => void send(`/catalog/${item!.id}/request`, { answers, notes: notes.trim() }, "Sent to your account manager.")} testID="send-service" />
      </Sheet>

      <Sheet open={call} onClose={() => setCall(false)} title="Book a call" text="Tell us when it suits you. Your account manager confirms a time.">
        <Field label="When are you free?"><Input value={times} onChangeText={setTimes} maxLength={300} placeholder="For example: Tuesday or Thursday afternoon" accessibilityLabel="When are you free?" testID="call-times" /></Field>
        <Field label="Topic" optional><Input value={topic} onChangeText={setTopic} maxLength={300} accessibilityLabel="Topic" /></Field>
        <Problem error={error} />
        <Button title={t.sendRequest} kind="amber" loading={busy} disabled={times.trim().length < 3} onPress={() => void send("/catalog/book-call", { preferred_times: times.trim(), topic: topic.trim() }, "Sent. Your account manager will confirm a time.")} />
      </Sheet>
    </View>
  );
}
