// Everything behind the sign-in: live updates, push, the outbox, and the identity check.
import { useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { Stack, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Modal, Platform, View } from "react-native";
import { Button, fail, toast, Txt } from "@/components/ui";
import { post } from "@/api";
import { flushOutbox, loadOutbox, refreshFor, setAfterFlush, startLive, stopLive, useLive, usePoll, useSaved, type LiveEvent } from "@/data";
import { appPath, registerPush } from "@/push";
import { useSession } from "@/session";
import { store } from "@/storage";
import { c, shadow } from "@/theme";

type Check = { id: string; requested_by: string; ticket_number?: number | null };

/** Caller identity check: the service desk asks this person to confirm that it is them. */
function IdentityCheck() {
  const qc = useQueryClient();
  const poll = usePoll(15_000);
  const q = useSaved<{ items: Check[] }>(["verifications"], "/verifications", undefined, { refetchInterval: poll });
  const [busy, setBusy] = useState<boolean | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const item = q.data?.items.find((v) => v.id !== hidden);
  const answer = async (confirm: boolean) => {
    setBusy(confirm);
    try { const r = await post<{ detail: string }>(`/verifications/${item!.id}/answer`, { confirm }); toast(r.detail); }
    catch (e) { fail(e); }
    finally { setBusy(null); setHidden(item!.id); void qc.invalidateQueries({ queryKey: ["verifications"] }); }
  };
  return (
    <Modal visible={!!item} transparent animationType="fade" onRequestClose={() => setHidden(item?.id ?? null)}>
      <View style={{ flex: 1, backgroundColor: "rgba(26,26,46,0.55)", justifyContent: "center", padding: 22 }}>
        <View accessibilityViewIsModal style={[{ backgroundColor: c.white, borderRadius: 20, padding: 22, gap: 10 }, shadow]}>
          <Txt v="title" accessibilityRole="header">Is this really you?</Txt>
          <Txt>{item?.requested_by || "The service desk"} is on a call{item?.ticket_number ? ` about request #${item.ticket_number}` : ""} and asks you to confirm that it is you.</Txt>
          <Txt v="small">Confirm only if you are talking to the service desk right now.</Txt>
          <Button title="Yes, it is me" kind="success" loading={busy === true} onPress={() => void answer(true)} style={{ marginTop: 6 }} />
          <Button title="This is not me" kind="outline" loading={busy === false} onPress={() => void answer(false)} />
        </View>
      </View>
    </Modal>
  );
}

export default function AppLayout() {
  const router = useRouter();
  const qc = useQueryClient();
  const { status, biometric, biometricLabel, reloadMe } = useSession();
  const ready = status === "ready";

  useEffect(() => {
    if (!ready) return;
    startLive();
    void loadOutbox().then(flushOutbox);
    setAfterFlush((sent) => { toast(sent === 1 ? "Your saved request was sent." : `${sent} saved requests were sent.`); void qc.invalidateQueries({ queryKey: ["tickets"] }); void qc.invalidateQueries({ queryKey: ["home"] }); });
    void registerPush(false);
    // First time on this phone: offer the app lock and notifications.
    void store.get<boolean>("pref:setup_done").then((done) => { if (!done && (biometric === "unset" && biometricLabel || Platform.OS !== "web")) router.push("/setup"); });
    return stopLive;
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // A tap on a notification opens the right screen.
  useEffect(() => {
    if (Platform.OS === "web" || !ready) return;
    const go = (response: Notifications.NotificationResponse | null) => {
      const path = appPath((response?.notification.request.content.data as { link?: string } | undefined)?.link);
      if (path) router.push(path as never);
    };
    void Notifications.getLastNotificationResponseAsync().then(go);
    const sub = Notifications.addNotificationResponseReceivedListener(go);
    return () => sub.remove();
  }, [ready, router]);

  useLive(useCallback((e: LiveEvent) => {
    refreshFor(qc, e);
    // The bell on Home shows the new count. On a phone the notification itself arrives as a push; the browser preview shows a line instead.
    if (e.type === "notification.new") { void reloadMe(); if (e.title && Platform.OS === "web") toast(e.title, "info"); }
  }, [qc, reloadMe]));

  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.ice }, animation: "slide_from_right" }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="requests/new" options={{ animation: "slide_from_bottom" }} />
        <Stack.Screen name="setup" options={{ animation: "fade", gestureEnabled: false }} />
      </Stack>
      {ready && <IdentityCheck />}
    </>
  );
}
