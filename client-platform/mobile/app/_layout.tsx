// The root of the app: fonts, the session, the lock screen, and the two groups of screens
// (signed out, signed in). Nothing behind the lock is drawn until the phone's owner unlocks it.
import { DMMono_500Medium } from "@expo-google-fonts/dm-mono";
import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold } from "@expo-google-fonts/dm-sans";
import { PlayfairDisplay_600SemiBold, PlayfairDisplay_700Bold } from "@expo-google-fonts/playfair-display";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { Fingerprint } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Bands, Button, ToastHost, Txt } from "@/components/ui";
import { queryClient, SessionProvider, useSession } from "@/session";
import { COMPANY } from "@/strings";
import { c } from "@/theme";

void SplashScreen.preventAutoHideAsync().catch(() => {});

function Lock() {
  const { unlock, signOut, biometricLabel } = useSession();
  const [busy, setBusy] = useState(false);
  const open = async () => { setBusy(true); try { await unlock(); } finally { setBusy(false); } };
  useEffect(() => { void unlock(); }, [unlock]);          // ask once as soon as the lock appears
  return (
    <View style={{ flex: 1, backgroundColor: c.royal, alignItems: "center", justifyContent: "center", padding: 32 }}>
      <Bands accent />
      <Image source={require("../assets/logo-icon-white.png")} style={{ width: 74, height: 86 }} resizeMode="contain" accessibilityLabel={COMPANY} />
      <Txt v="display" color={c.white} center style={{ marginTop: 22 }}>The app is locked</Txt>
      <Txt color="rgba(255,255,255,0.85)" center style={{ marginTop: 6, marginBottom: 28 }}>Use {biometricLabel || "your device unlock"} to open it.</Txt>
      <Button title="Open the app" kind="amber" icon={Fingerprint} loading={busy} onPress={() => void open()} style={{ alignSelf: "stretch" }} />
      <Button title="Sign out" kind="light" onPress={() => void signOut()} style={{ alignSelf: "stretch", marginTop: 12 }} />
    </View>
  );
}

function Gate({ fontsReady }: { fontsReady: boolean }) {
  const { status } = useSession();
  const ready = fontsReady && status !== "loading";
  useEffect(() => { if (ready) void SplashScreen.hideAsync().catch(() => {}); }, [ready]);
  if (!ready) return null;
  return (
    <>
      <StatusBar style={status === "signed_out" || status === "locked" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.ice }, animation: "slide_from_right" }}>
        <Stack.Protected guard={status === "signed_out"}><Stack.Screen name="(auth)" /></Stack.Protected>
        <Stack.Protected guard={status === "ready" || status === "locked"}><Stack.Screen name="(app)" /></Stack.Protected>
      </Stack>
      {status === "locked" && <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}><Lock /></View>}
      <ToastHost />
    </>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold, PlayfairDisplay_600SemiBold, PlayfairDisplay_700Bold, DMMono_500Medium });
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <SessionProvider><Gate fontsReady={loaded || !!error} /></SessionProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
