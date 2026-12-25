// Welcome: the first screen for someone who is not signed in.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Check, Mail, ScanFace, ShieldCheck } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Image, ScrollView, View } from "react-native";
import Animated, { FadeInDown, FadeInUp, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bands, Button, Chip, fail, Tap, Txt } from "@/components/ui";
import { open, WEBSITE } from "@/api";
import { microsoftSignIn } from "@/microsoft";
import { useSession } from "@/session";
import { COMPANY, t } from "@/strings";
import { c, font, shadow } from "@/theme";

export type SignInOptions = { demo_mode: boolean; demo_accounts: { email: string; name: string; kind: string; role_label: string }[]; microsoft: { enabled: boolean; client_id: string | null; authority: string } };
const STEPS = ["Received", "Assigned", "Working on it", "Resolved"];

/** A small moving picture of what happens to a request. Decoration only. */
function RequestPreview() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(reduce ? 3 : 0);
  useEffect(() => { if (reduce) return; const timer = setInterval(() => setActive((n) => (n + 1) % 6), 1400); return () => clearInterval(timer); }, [reduce]);
  return (
    <Animated.View entering={reduce ? undefined : FadeInUp.delay(350).duration(600)} accessible={false} importantForAccessibility="no-hide-descendants"
      style={[{ backgroundColor: c.white, borderRadius: 18, padding: 16, width: 250, alignSelf: "center", transform: [{ rotate: "-2deg" }] }, shadow]}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <Txt style={{ fontFamily: font.display, fontSize: 14.5, color: c.navy }}>Your request</Txt>
        <Chip tone={active >= 3 ? "green" : "blue"}>{active >= 3 ? "Resolved" : "In progress"}</Chip>
      </View>
      {STEPS.map((label, i) => (
        <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
          <View style={{ width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: i < active ? c.success : i === active ? c.navy : c.white, borderWidth: i > active ? 2 : 0, borderColor: c.powder }}>
            {i < active ? <Check size={11} color={c.white} strokeWidth={3} /> : i === active ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.white }} /> : null}
          </View>
          <Txt style={{ fontSize: 13.5, fontFamily: i <= active ? font.semibold : font.regular, color: i <= active ? c.midnight : c.muted }}>{label}</Txt>
        </View>
      ))}
    </Animated.View>
  );
}

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const reduce = useReducedMotion();
  const { completeSignIn } = useSession();
  const [busy, setBusy] = useState(false);
  const options = useQuery({ queryKey: ["sign-in-options"], queryFn: () => open<SignInOptions>("/auth/options"), staleTime: 5 * 60_000, retry: 1 });
  const ms = options.data?.microsoft;
  const withMicrosoft = async () => {
    setBusy(true);
    try { const result = await microsoftSignIn(ms!); if (result) await completeSignIn(result); }
    catch (e) { fail(e); }
    finally { setBusy(false); }
  };
  const rise = (delay: number) => (reduce ? undefined : FadeInDown.delay(delay).duration(500));
  return (
    <View style={{ flex: 1, backgroundColor: c.royal }}>
      <Bands accent />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 28, paddingBottom: insets.bottom + 22, paddingHorizontal: 26 }}>
        <Animated.View entering={rise(0)}><Image source={require("../../assets/logo-white.png")} style={{ width: 210, height: 52 }} resizeMode="contain" accessibilityLabel={COMPANY} /></Animated.View>
        <Animated.View entering={rise(120)} style={{ marginTop: 30 }}>
          <Txt v="eyebrow" color={c.powder}>{t.welcome.title}</Txt>
          <Txt accessibilityRole="header" style={{ fontFamily: font.display, fontSize: 33, lineHeight: 39, color: c.white, marginTop: 8 }}>{t.welcome.tagline}</Txt>
        </Animated.View>
        <View style={{ flex: 1, justifyContent: "center", paddingVertical: 26 }}><RequestPreview /></View>
        <Animated.View entering={rise(450)} style={{ gap: 12 }}>
          {ms?.enabled && ms.client_id && <Button title={t.welcome.microsoft} kind="light" loading={busy} onPress={() => void withMicrosoft()} />}
          <Button title={t.welcome.email} kind="amber" icon={Mail} onPress={() => router.push("/sign-in")} testID="start-email" />
          <View style={{ gap: 8, marginTop: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}><ScanFace size={17} color={c.amber} /><Txt color="rgba(255,255,255,0.88)" style={{ fontSize: 14 }}>{t.welcome.nextTime}</Txt></View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}><ShieldCheck size={17} color={c.amber} /><Txt color="rgba(255,255,255,0.88)" style={{ fontSize: 14 }}>{t.welcome.protectedBy}</Txt></View>
          </View>
          <Tap role="link" label={`${t.welcome.notClient} Opens the ${COMPANY} website`} onPress={() => void WebBrowser.openBrowserAsync(`${WEBSITE}/contact`)} style={{ alignSelf: "center", minHeight: 44, justifyContent: "center", marginTop: 4 }}>
            <Txt color={c.white} style={{ fontFamily: font.semibold, textDecorationLine: "underline", fontSize: 14.5 }}>{t.welcome.notClient}</Txt>
          </Tap>
        </Animated.View>
      </ScrollView>
    </View>
  );
}
