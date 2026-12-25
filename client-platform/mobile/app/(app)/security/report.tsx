// Report a suspicious email.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { CheckCircle2, Phone, Send } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring } from "react-native-reanimated";
import { AttachBar, FileList, useAttach } from "@/components/blocks";
import { Button, Card, Field, haptic, Input, Page, Rise, Toggle, TopBar, Txt } from "@/components/ui";
import { post, upload, type LocalFile } from "@/api";
import type { PhishingReport } from "@/content";
import { PrivacyNote, Problem } from "@/screens/request-forms";
import { useSession } from "@/session";
import { t } from "@/strings";
import { c, font, space } from "@/theme";

function Done({ report }: { report: PhishingReport }) {
  const router = useRouter();
  const { me } = useSession();
  const reduce = useReducedMotion();
  const pop = useSharedValue(reduce ? 1 : 0);
  useEffect(() => { pop.value = withDelay(120, withSpring(1, { damping: 11, stiffness: 180 })); haptic("success"); }, [pop]);
  const mark = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const phone = me?.support?.phone;
  return (
    <Page>
      <Rise><Card style={{ padding: 26, alignItems: "center", gap: 8 }}>
        <Animated.View style={[{ width: 70, height: 70, borderRadius: 35, backgroundColor: c.mint, alignItems: "center", justifyContent: "center", marginBottom: 6 }, mark]}><CheckCircle2 size={40} color={c.success} /></Animated.View>
        <Txt v="display" center accessibilityRole="header">{t.goodCatch}</Txt>
        <Txt center color={c.muted}>Do not reply or open attachments. We will tell you what we find.</Txt>
        {report.call_now && (
          <View accessibilityRole="alert" style={{ alignSelf: "stretch", backgroundColor: c.rose, borderRadius: 12, borderWidth: 1, borderColor: "rgba(192,57,43,0.3)", padding: 14, marginTop: 10, gap: 10 }}>
            <Txt color={c.danger} style={{ fontFamily: font.semibold }}>{report.call_message}</Txt>
            {phone ? <Button title={`${me?.support?.phone_label ?? "Call us"} ${phone}`} kind="danger" icon={Phone} onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`)} />
              : <Txt v="small" color={c.midnight}>Use the phone number your service desk gave you.</Txt>}
          </View>
        )}
        <Button title={`Follow request #${report.ticket.number}`} kind="amber" onPress={() => router.replace(`/requests/${report.ticket.id}`)} style={{ alignSelf: "stretch", marginTop: 14 }} testID="follow-report" />
        <Button title="Back to Security" kind="ghost" onPress={() => router.replace("/security")} style={{ alignSelf: "stretch" }} />
      </Card></Rise>
    </Page>
  );
}

export default function ReportEmail() {
  const qc = useQueryClient();
  const [sender, setSender] = useState("");
  const [subject, setSubject] = useState("");
  const [clicked, setClicked] = useState(false);
  const [entered, setEntered] = useState(false);
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<PhishingReport | null>(null);
  const attach = useAttach((added) => setFiles((all) => [...all, ...added].slice(0, 5)));
  const send = async () => {
    setBusy(true); setError(null);
    try {
      const ids: string[] = [];
      for (let i = 0; i < files.length; i++) { setProgress(i / files.length); ids.push((await upload(files[i], (f) => setProgress((i + f) / files.length))).id); }
      const report = await post<PhishingReport>("/security-reports", { sender: sender.trim(), subject: subject.trim(), clicked_link: clicked, entered_password: entered, notes: notes.trim(), attachment_ids: ids });
      for (const key of ["tickets", "home"]) void qc.invalidateQueries({ queryKey: [key] });
      setDone(report);
    } catch (e) { setError(e); }                      // nothing typed is lost
    finally { setBusy(false); setProgress(null); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title={done ? "Report sent" : t.reportSuspiciousEmail} />
      {done ? <Done report={done} /> : (
        <Page keyboard footer={<Button title="Send report" kind="amber" icon={Send} loading={busy} onPress={() => void send()} testID="send-report" />}>
          <View style={{ gap: space.lg }}>
            <Txt color={c.muted}>Tell us what you can. Every field is optional, and it is fine to be unsure.</Txt>
            <Field label="Who sent it?" optional><Input value={sender} onChangeText={setSender} maxLength={200} autoCapitalize="none" placeholder="The sender's address or name" accessibilityLabel="Who sent it?" testID="report-sender" /></Field>
            <Field label="Subject of the email" optional><Input value={subject} onChangeText={setSubject} maxLength={300} accessibilityLabel="Subject of the email" testID="report-subject" /></Field>
            <Card style={{ padding: 14 }}><Toggle value={clicked} onChange={setClicked} label="Did you click a link?" hint="Or open an attachment." /></Card>
            <Card style={{ padding: 14, borderColor: entered ? c.danger : c.line, backgroundColor: entered ? c.rose : c.white }}>
              <Toggle value={entered} onChange={setEntered} label="Did you enter your password?" hint={entered ? "We treat this as urgent. After you send this, please call the service desk." : undefined} />
            </Card>
            <View style={{ gap: 8 }}>
              <Txt v="label">A photo of the screen <Txt v="small">(optional)</Txt></Txt>
              <AttachBar attach={attach} kinds={["photo", "library"]} />
              <FileList files={files} onRemove={(uri) => setFiles((all) => all.filter((f) => f.uri !== uri))} progress={progress} />
            </View>
            <Field label="Anything else?" optional><Input value={notes} onChangeText={setNotes} multiline maxLength={2000} accessibilityLabel="Anything else?" style={{ minHeight: 80, textAlignVertical: "top", paddingTop: 12 }} /></Field>
            <PrivacyNote />
            <Problem error={error} />
          </View>
        </Page>
      )}
    </View>
  );
}
