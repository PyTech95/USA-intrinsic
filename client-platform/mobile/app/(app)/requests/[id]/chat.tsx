// Chat with the service desk about one request.
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { Check, CheckCheck, Paperclip, Send } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, TextInput, View } from "react-native";
import Animated, { FadeInUp, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AttachBar, AttachmentThumb, FileList, Stars, useAttach } from "@/components/blocks";
import { Sheet } from "@/components/forms";
import { Avatar, Button, ErrorState, fail, OfflineBanner, Tap, toast, TopBar, Txt } from "@/components/ui";
import { ApiError, post, upload, type ChatMessage, type LocalFile, type TicketDetail } from "@/api";
import { sendTyping, useLive, usePoll, useSaved, type LiveEvent } from "@/data";
import { smart, time } from "@/format";
import { useSession } from "@/session";
import { store } from "@/storage";
import { t } from "@/strings";
import { c, font, radius, TOUCH } from "@/theme";

function Bubble({ m }: { m: ChatMessage }) {
  const reduce = useReducedMotion();
  const when = smart(m.created_at) === time(m.created_at) ? time(m.created_at) : `${smart(m.created_at)}, ${time(m.created_at)}`;
  return (
    <Animated.View entering={reduce ? undefined : FadeInUp.duration(220)} accessible accessibilityLabel={`${m.mine ? "You" : m.sender.name}: ${m.text || "attachment"}. ${when}${m.mine ? (m.seen ? ". Seen" : ". Sent") : ""}`}
      style={{ flexDirection: m.mine ? "row-reverse" : "row", alignItems: "flex-end", gap: 8, marginBottom: 12 }}>
      {!m.mine && <View style={{ marginBottom: 19 }}><Avatar name={m.sender.name} size={30} tone={m.sender.kind === "staff" ? "navy" : "ice"} /></View>}
      <View style={{ maxWidth: "80%", alignItems: m.mine ? "flex-end" : "flex-start" }}>
        {!m.mine && <Txt v="small" style={{ fontFamily: font.semibold, fontSize: 12, marginBottom: 2 }}>{m.sender.name}</Txt>}
        <View style={{ borderRadius: 18, borderBottomRightRadius: m.mine ? 5 : 18, borderBottomLeftRadius: m.mine ? 18 : 5, paddingHorizontal: 13, paddingVertical: 9, backgroundColor: m.mine ? c.navy : c.white, borderWidth: m.mine ? 0 : 1, borderColor: c.line, gap: 8 }}>
          {!!m.text && <Txt selectable color={m.mine ? c.white : c.midnight}>{m.text}</Txt>}
          {!!m.attachments?.length && <View style={{ gap: 6 }}>{m.attachments.map((a) => <AttachmentThumb key={a.id} att={a} />)}</View>}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 }}>
          <Txt v="small" style={{ fontSize: 11 }}>{when}</Txt>
          {m.mine && (m.seen ? <><CheckCheck size={13} color={c.success} /><Txt v="small" style={{ fontSize: 11 }}>Seen</Txt></> : <><Check size={13} color={c.muted} /><Txt v="small" style={{ fontSize: 11 }}>Sent</Txt></>)}
        </View>
      </View>
    </Animated.View>
  );
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const poll = usePoll();
  const ticket = useSaved<TicketDetail>(["ticket", id], `/tickets/${id}`, undefined, { refetchInterval: poll });
  const messages = useSaved<ChatMessage[]>(["messages", id], `/tickets/${id}/messages`, undefined, { refetchInterval: poll });
  const [text, setText] = useState("");
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState<string | null>(null);
  const myId = useSession().me?.user.id;
  const [picking, setPicking] = useState(false);
  const [rating, setRating] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const list = useRef<FlatList<ChatMessage>>(null);
  const lastTyping = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attach = useAttach((added) => { setFiles((all) => [...all, ...added].slice(0, 5)); setPicking(false); });
  const draftKey = `draft:chat:${id}`;

  // Typed text is never lost: it is kept until it is sent.
  useEffect(() => { void store.get<string>(draftKey).then((v) => { if (v) setText((cur) => cur || v); }); }, [draftKey]);
  useEffect(() => { const timer = setTimeout(() => { void (text ? store.set(draftKey, text) : store.remove(draftKey)); }, 400); return () => clearTimeout(timer); }, [text, draftKey]);
  useEffect(() => () => clearTimeout(typingTimer.current), []);

  const count = messages.data?.length ?? 0;
  const fromOthers = messages.data?.some((m) => !m.mine) ?? false;
  useEffect(() => {
    if (count && fromOthers && !messages.showingSaved) post(`/tickets/${id}/read`).then(() => { void qc.invalidateQueries({ queryKey: ["tickets"] }); void qc.invalidateQueries({ queryKey: ["home"] }); }).catch(() => {});
  }, [count, fromOthers, id, qc, messages.showingSaved]);
  useLive(useCallback((e: LiveEvent) => {
    if (e.ticket_id !== id) return;
    // Only someone else's typing is shown, never one's own (on this phone or on another of one's devices).
    if (e.type === "typing" && e.user_id !== myId) { setTyping(e.name ?? "Someone"); clearTimeout(typingTimer.current); typingTimer.current = setTimeout(() => setTyping(null), 3500); }
    if (e.type === "message.new") setTyping(null);
  }, [id, myId]));

  const tk = ticket.data;
  const closed = !!tk && ["closed", "cancelled"].includes(tk.status);
  const canSend = (text.trim().length > 0 || files.length > 0) && !sending;
  const send = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      const ids: string[] = [];
      for (let i = 0; i < files.length; i++) { setProgress(i / files.length); ids.push((await upload(files[i], (f) => setProgress((i + f) / files.length))).id); }
      await post<ChatMessage>(`/tickets/${id}/messages`, { text: text.trim(), attachment_ids: ids });
      setText(""); setFiles([]); void store.remove(draftKey);
      void qc.invalidateQueries({ queryKey: ["messages", id] }); void qc.invalidateQueries({ queryKey: ["ticket", id] });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "The message was not sent. Please try again.", "error");     // the text stays in the box
    } finally { setSending(false); setProgress(null); }
  };
  const act = async (name: string, path: string, body: unknown, done: string) => {
    setBusy(name);
    try {
      qc.setQueryData(["ticket", id], await post<TicketDetail>(path, body));
      for (const key of ["tickets", "home", "dashboard", "messages"]) void qc.invalidateQueries({ queryKey: [key] });
      toast(done);
    } catch (e) { fail(e); }
    finally { setBusy(null); }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title={tk?.assignee?.name ?? "Service desk"} right={tk ? <Txt v="small" style={{ marginRight: 10 }}>#{tk.number}</Txt> : undefined} />
      {messages.data === undefined ? (
        <View style={{ flex: 1, justifyContent: "center" }}>{messages.isPending ? <ActivityIndicator color={c.navy} accessibilityLabel={t.loading} /> : <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />}</View>
      ) : (
        <FlatList ref={list} data={messages.data} keyExtractor={(m) => m.id} renderItem={({ item }) => <Bubble m={item} />} contentContainerStyle={{ padding: 16, paddingBottom: 8, flexGrow: 1 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })} keyboardShouldPersistTaps="handled" accessibilityLabel="Messages"
          ListHeaderComponent={messages.showingSaved ? <OfflineBanner /> : undefined}
          ListEmptyComponent={<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}><Txt v="small" center>No messages yet. Write to us here and we answer in this chat.</Txt></View>}
          ListFooterComponent={
            <View style={{ gap: 10 }}>
              {!!typing && <Txt v="small" accessibilityLiveRegion="polite" style={{ fontStyle: "italic" }}>{typing} is typing…</Txt>}
              {tk?.can_rate && (
                <View style={{ backgroundColor: c.white, borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 14, gap: 8 }}>
                  <Txt v="heading" center>{t.howDidWeDo}</Txt>
                  <Stars value={rating} onChange={setRating} size={30} />
                  {rating > 0 && <Button title="Send rating" kind="navy" small loading={busy === "rate"} onPress={() => void act("rate", `/tickets/${id}/rating`, { score: rating, comment: null }, "Thank you for your rating.")} />}
                </View>
              )}
            </View>
          } />
      )}

      {tk?.can_confirm && (
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingBottom: 8 }}>
          <Button title={t.itWorksNow} kind="success" small loading={busy === "works"} onPress={() => void act("works", `/tickets/${id}/confirm`, { works: true }, "Thank you. The request is closed.")} style={{ flex: 1 }} testID="quick-it-works" />
          <Button title={t.stillNotWorking} kind="outline" small loading={busy === "not"} onPress={() => void act("not", `/tickets/${id}/confirm`, { works: false }, "We reopened the request and told the service desk.")} style={{ flex: 1 }} testID="quick-still-not" />
        </View>
      )}

      {closed ? (
        <View style={{ backgroundColor: c.white, borderTopWidth: 1, borderTopColor: c.line, padding: 16, paddingBottom: insets.bottom + 16 }}><Txt v="small" center>This request is closed. Please send a new request if you need more help.</Txt></View>
      ) : (
        <View style={{ backgroundColor: c.white, borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 10, paddingTop: 8, paddingBottom: insets.bottom + 8, gap: 8 }}>
          <FileList files={files} onRemove={sending ? undefined : (uri) => setFiles((all) => all.filter((f) => f.uri !== uri))} progress={progress} />
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6 }}>
            <Tap label="Add a photo, video, voice note or PDF" onPress={() => setPicking(true)} testID="chat-attach" style={{ width: TOUCH, height: 46, alignItems: "center", justifyContent: "center" }}><Paperclip size={22} color={c.navy} /></Tap>
            <TextInput value={text} multiline placeholder="Write a message" placeholderTextColor={c.muted} accessibilityLabel="Write a message" testID="chat-input" maxLength={5000}
              onChangeText={(v) => { setText(v); if (Date.now() - lastTyping.current > 2500) { lastTyping.current = Date.now(); sendTyping(id); } }}
              style={{ flex: 1, minHeight: 46, maxHeight: 130, borderRadius: radius.button, borderWidth: 1, borderColor: c.powder, backgroundColor: c.ice, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 11, fontFamily: font.regular, fontSize: 15.5, color: c.midnight }} />
            <Tap label="Send message" disabled={!canSend} onPress={() => void send()} testID="chat-send" style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.navy, alignItems: "center", justifyContent: "center" }}>
              {sending ? <ActivityIndicator color={c.white} /> : <Send size={19} color={c.white} />}
            </Tap>
          </View>
        </View>
      )}
      <Sheet open={picking || attach.recording} onClose={() => { if (!attach.recording) setPicking(false); }} title="Add to your message" text="A photo of the screen helps a lot.">
        <AttachBar attach={attach} />
      </Sheet>
    </KeyboardAvoidingView>
  );
}
