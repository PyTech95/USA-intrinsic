// Devices signed in: sign out a phone or a browser, and the app lock on this phone.
import { useQueryClient } from "@tanstack/react-query";
import { Laptop, MonitorSmartphone, Smartphone } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Button, Card, Chip, EmptyState, fail, IconTile, Load, Page, Toggle, toast, TopBar, Txt } from "@/components/ui";
import { del, post } from "@/api";
import type { SessionItem } from "@/content";
import { useSaved } from "@/data";
import { ago, date } from "@/format";
import { useSession } from "@/session";
import { t } from "@/strings";
import { c, space } from "@/theme";

export default function SignedInDevices() {
  const qc = useQueryClient();
  const { me, signOut, biometric, biometricLabel, setBiometric } = useSession();
  const sessions = useSaved<SessionItem[]>(["sessions"], "/auth/sessions");
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (name: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(name);
    try { await fn(); toast(done); await qc.invalidateQueries({ queryKey: ["sessions"] }); } catch (e) { fail(e); }
    finally { setBusy(null); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Devices signed in" />
      <Page onRefresh={() => sessions.refetch()} refreshing={sessions.isRefetching}>
        <View style={{ gap: space.lg }}>
          {!!biometricLabel && (
            <Card style={{ padding: space.lg }}>
              <Toggle value={biometric === "on"} onChange={(v) => void setBiometric(v)} label={`Open the app with ${biometricLabel}`} hint="The app locks after 5 minutes in the background." />
            </Card>
          )}
          <Load q={sessions} empty={<Card><EmptyState icon={MonitorSmartphone} title="No devices" /></Card>}>
            {(items) => (
              <Card>
                {items.map((s, i) => (
                  <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderBottomWidth: i === items.length - 1 ? 0 : 1, borderBottomColor: c.ice }}>
                    <IconTile icon={["ios", "android"].includes(s.device.platform ?? "") ? Smartphone : Laptop} size={40} bg={c.ice} />
                    <View style={{ flex: 1 }}>
                      <Txt v="heading" numberOfLines={1} style={{ fontSize: 15.5 }}>{s.device.name || s.device.model || "Device"}</Txt>
                      {s.current && <View style={{ alignSelf: "flex-start", marginVertical: 2 }}><Chip tone="green">This device</Chip></View>}
                      <Txt v="small" style={{ fontSize: 12.5 }}>Signed in {date(s.created_at)}{s.last_seen_at ? ` · Last used ${ago(s.last_seen_at)}` : ""}</Txt>
                    </View>
                    {s.current ? <Button title={t.signOut} kind="outline" small onPress={() => void signOut()} />
                      : <Button title={t.signOut} kind="ghost" small loading={busy === s.id} onPress={() => void run(s.id, () => del(`/auth/sessions/${s.id}`), "That device is signed out.")} label={`Sign out ${s.device.name || "that device"}`} />}
                  </View>
                ))}
              </Card>
            )}
          </Load>
          {(sessions.data?.length ?? 0) > 1 && <Button title="Sign out all other devices" kind="outline" loading={busy === "others"} onPress={() => void run("others", () => post("/auth/sessions/sign-out-all", {}, { keep_current: true }), "All other devices are signed out.")} />}
          <Txt v="small">Multi-factor sign-in is {me?.user.second_factor ? "on" : "off"} for your account.{me?.user.second_factor ? " Lost your phone? Ask your manager or the service desk to reset it." : ""}</Txt>
        </View>
      </Page>
    </View>
  );
}
