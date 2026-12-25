// First time on this phone: the app lock, then notifications. One step per screen.
// Both can be changed later under More.
import { useRouter } from "expo-router";
import { BellRing, ScanFace } from "lucide-react-native";
import { useState, type ComponentType, type ReactNode } from "react";
import { View } from "react-native";
import Animated, { FadeInRight, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, toast, Txt } from "@/components/ui";
import { registerPush } from "@/push";
import { useSession } from "@/session";
import { store } from "@/storage";
import { t } from "@/strings";
import { c, space } from "@/theme";

function Step({ icon: Icon, bg, fg, eyebrow, title, text, children }: { icon: ComponentType<{ size?: number; color?: string }>; bg: string; fg: string; eyebrow: string; title: string; text: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={reduce ? undefined : FadeInRight.duration(280)} style={{ flex: 1, backgroundColor: c.ice, paddingTop: insets.top + 40, paddingBottom: insets.bottom + 20, paddingHorizontal: space.xl }}>
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 10 }}>
        <View style={{ width: 96, height: 96, borderRadius: 30, backgroundColor: bg, alignItems: "center", justifyContent: "center", marginBottom: 12 }}><Icon size={46} color={fg} /></View>
        <Txt v="eyebrow">{eyebrow}</Txt>
        <Txt v="display" center accessibilityRole="header">{title}</Txt>
        <Txt center color={c.muted} style={{ maxWidth: 320 }}>{text}</Txt>
      </View>
      <View style={{ gap: 10 }}>{children}</View>
    </Animated.View>
  );
}

export default function Setup() {
  const router = useRouter();
  const { biometricLabel, biometric, setBiometric } = useSession();
  const [step, setStep] = useState<"lock" | "push">(biometricLabel && biometric === "unset" ? "lock" : "push");
  const [busy, setBusy] = useState(false);
  const finish = async () => { await store.set("pref:setup_done", true); router.replace("/"); };
  const lock = async (on: boolean) => {
    setBusy(true);
    const ok = await setBiometric(on);
    setBusy(false);
    if (on && ok) toast(`${biometricLabel} is on.`);
    if (!on || ok) setStep("push");
  };
  const notify = async () => {
    setBusy(true);
    const result = await registerPush(true);
    setBusy(false);
    if (result === "on") toast("Notifications are on.");
    else if (result === "off") toast("Notifications stay off. You can allow them in your phone's settings.", "info");
    await finish();
  };
  if (step === "lock") {
    return (
      <Step icon={ScanFace} bg={c.sky} fg={c.navy} eyebrow="Step 1 of 2" title={t.welcome.nextTime} text={`Open the app with ${biometricLabel} instead of a code. The app locks again after 5 minutes in the background.`}>
        <Button title={`Use ${biometricLabel}`} kind="amber" loading={busy} onPress={() => void lock(true)} testID="setup-lock" />
        <Button title="Not now" kind="ghost" onPress={() => void lock(false)} testID="setup-continue" />
      </Step>
    );
  }
  return (
    <Step icon={BellRing} bg={c.peach} fg={c.umber} eyebrow={biometricLabel ? "Step 2 of 2" : "One more thing"} title="Know when something happens" text="A notification when your request is assigned, answered or resolved. The lock screen never shows details.">
      <Button title="Turn on notifications" kind="amber" loading={busy} onPress={() => void notify()} testID="setup-push" />
      <Button title="Not now" kind="ghost" onPress={() => void finish()} testID="setup-continue" />
    </Step>
  );
}
