// Notifications: which kinds this person hears about, and push on this phone.
import { BellRing } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Linking, Platform, View } from "react-native";
import * as Notifications from "expo-notifications";
import { Button, Card, fail, Page, Toggle, toast, TopBar, Txt } from "@/components/ui";
import { patch } from "@/api";
import { registerPush } from "@/push";
import { useSession } from "@/session";
import { c, space } from "@/theme";

const PREFS: [string, string, string][] = [
  ["requests", "My requests", "Updates when a request is assigned, in progress or resolved"],
  ["messages", "Chat messages", "A new message from the service desk"],
  ["approvals", "Approvals", "Something waits for your decision, or yours was decided"],
  ["notices", "Notices", "Planned maintenance and other news"],
  ["advisories", "Security advisories", "Urgent advisories always reach you"],
  ["events", "Webinars and events", "Invitations and confirmations"],
  ["documents", "Documents", "A new report or document was added"],
];

export default function NotificationSettings() {
  const { me, reloadMe } = useSession();
  const [prefs, setPrefs] = useState<Record<string, boolean>>((me?.notification_prefs ?? {}) as Record<string, boolean>);
  const [push, setPush] = useState<"on" | "off" | "unavailable" | "unknown">(Platform.OS === "web" ? "unavailable" : "unknown");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") return;
    void Notifications.getPermissionsAsync().then((p) => setPush(p.status === "granted" ? "on" : "off")).catch(() => setPush("unavailable"));
  }, []);
  const change = async (key: string, value: boolean) => {
    const before = prefs;
    setPrefs({ ...prefs, [key]: value });                                   // show the change at once, undo it if saving fails
    try { await patch("/me", { notification_prefs: { [key]: value } }); void reloadMe(); } catch (e) { setPrefs(before); fail(e); }
  };
  const turnOn = async () => {
    setBusy(true);
    const result = await registerPush(true);
    setBusy(false); setPush(result);
    if (result === "on") toast("Notifications are on for this phone.");
    else if (result === "off") void Linking.openSettings();
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Notifications" />
      <Page>
        <View style={{ gap: space.lg }}>
          <Card style={{ padding: space.lg, gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><BellRing size={20} color={c.navy} /><Txt v="heading" style={{ flex: 1 }}>On this phone</Txt></View>
            <Txt v="small">{push === "on" ? "Notifications are on. The lock screen shows a general line only; details appear after you open the app."
              : push === "unavailable" ? "Notifications are not available on this device." : "Notifications are off for this phone."}</Txt>
            {push === "off" && <Button title="Turn on notifications" kind="navy" loading={busy} onPress={() => void turnOn()} />}
          </Card>
          <Card style={{ paddingHorizontal: space.lg }}>
            {PREFS.map(([key, label, hint], i) => (
              <View key={key} style={{ paddingVertical: 12, borderBottomWidth: i === PREFS.length - 1 ? 0 : 1, borderBottomColor: c.ice }}>
                <Toggle value={prefs[key] !== false} onChange={(v) => void change(key, v)} label={label} hint={hint} />
              </View>
            ))}
          </Card>
          <Txt v="small">These choices apply to the app and to email. Urgent security advisories always reach you.</Txt>
        </View>
      </Page>
    </View>
  );
}
