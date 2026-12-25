// One request: where it stands, who works on it, and what was sent.
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CheckCircle2, MessageCircle, Phone, ThumbsUp } from "lucide-react-native";
import { useState } from "react";
import { Linking, View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { AttachmentThumb, Stars, Timeline } from "@/components/blocks";
import { Sheet } from "@/components/forms";
import { Avatar, Button, Card, Chip, fail, Field, Input, Load, Page, Rise, Skeleton, StatusChip, toast, TopBar, Txt, UrgentChip } from "@/components/ui";
import { post, type TicketDetail } from "@/api";
import { usePoll, useSaved } from "@/data";
import { dateTime } from "@/format";
import { useSession } from "@/session";
import { t } from "@/strings";
import { c, space } from "@/theme";

export default function RequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const { me } = useSession();
  const poll = usePoll();
  const q = useSaved<TicketDetail>(["ticket", id], `/tickets/${id}`, undefined, { refetchInterval: poll });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const act = async (name: string, path: string, body: unknown, done: string) => {
    setBusy(name);
    try {
      const ticket = await post<TicketDetail>(path, body);
      qc.setQueryData(["ticket", id], ticket);
      for (const key of ["tickets", "home", "dashboard"]) void qc.invalidateQueries({ queryKey: [key] });
      toast(done);
      return true;
    } catch (e) { fail(e); return false; }
    finally { setBusy(null); }
  };
  const phone = me?.support?.phone;

  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title={q.data ? `Request #${q.data.number}` : "Request"} />
      <Page onRefresh={() => q.refetch()} refreshing={q.isRefetching}
        footer={q.data && !["closed", "cancelled"].includes(q.data.status) ? <Button title="Add a note or a photo" kind="navy" icon={MessageCircle} onPress={() => router.push(`/requests/${id}/chat`)} testID="add-note" /> : undefined}>
        <Load q={q} skeleton={<View style={{ gap: space.md }}><Skeleton h={120} r={14} /><Skeleton h={90} r={14} /><Skeleton h={220} r={14} /></View>}>
          {(tk) => {
            const waiting = (tk.approval as { status?: string } | null | undefined)?.status === "waiting";
            const closed = ["closed", "cancelled"].includes(tk.status);
            const updates = (tk.events ?? []).filter((e) => e.type === "note" || (e.type === "status" && e.text));
            const callback = tk.callback as { phone?: string; when?: string } | null | undefined;
            return (
              <View style={{ gap: space.md }}>
                <Rise><Card style={{ padding: space.lg, gap: 8 }}>
                  <Txt v="title" accessibilityRole="header" selectable>{tk.subject}</Txt>
                  <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>{tk.urgent && <UrgentChip />}<StatusChip status={tk.status} label={tk.status_label} /></View>
                  <Txt v="small">{[tk.category_label, dateTime(tk.created_at), tk.location_name, tk.requester.name].filter(Boolean).join(" · ")}</Txt>
                </Card></Rise>

                {waiting && <View style={{ backgroundColor: "#fdeede", borderRadius: 14, borderWidth: 1, borderColor: "rgba(212,136,58,0.35)", padding: space.lg }}><Txt color={c.umber}>This request waits for a manager&apos;s approval. The service desk starts after a yes.</Txt></View>}
                {!!tk.merged_into && <View style={{ backgroundColor: c.sky, borderRadius: 14, padding: space.lg }}><Txt color={c.navy}>This request was combined with request #{tk.merged_into}. We are working on both as one.</Txt></View>}

                {tk.can_confirm && (
                  <Animated.View entering={reduce ? undefined : FadeInDown.duration(350)} style={{ backgroundColor: c.mint, borderRadius: 14, borderWidth: 1, borderColor: "rgba(31,157,107,0.4)", padding: space.lg, gap: 10 }}>
                    <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                      <CheckCircle2 size={32} color={c.success} />
                      <View style={{ flex: 1 }}><Txt v="title" color={c.forest} style={{ fontSize: 19 }}>We marked this as resolved</Txt><Txt>Is everything working again?</Txt></View>
                    </View>
                    <Button title={t.itWorksNow} kind="success" icon={ThumbsUp} loading={busy === "works"} onPress={() => void act("works", `/tickets/${id}/confirm`, { works: true }, "Thank you. The request is closed.")} testID="it-works" />
                    <Button title={t.stillNotWorking} kind="outline" loading={busy === "not"} onPress={() => void act("not", `/tickets/${id}/confirm`, { works: false }, "We reopened the request and told the service desk.")} testID="still-not-working" />
                  </Animated.View>
                )}

                {tk.can_rate && (
                  <Animated.View entering={reduce ? undefined : FadeInDown.duration(350)}><Card style={{ padding: space.lg, gap: 10 }}>
                    <Txt v="title" center>{t.howDidWeDo}</Txt>
                    <Stars value={rating} onChange={setRating} />
                    {rating > 0 && (
                      <>
                        <Field label="Anything you want to add?" optional><Input value={comment} onChangeText={setComment} maxLength={1000} accessibilityLabel="Anything you want to add?" /></Field>
                        <Button title="Send rating" kind="navy" loading={busy === "rate"} onPress={() => void act("rate", `/tickets/${id}/rating`, { score: rating, comment: comment.trim() || null }, "Thank you for your rating.")} testID="send-rating" />
                      </>
                    )}
                  </Card></Animated.View>
                )}

                {!closed && (
                  <Rise i={1}><Card style={{ padding: space.lg, gap: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <Avatar name={tk.assignee?.name ?? "Service Desk"} size={46} />
                      <View style={{ flex: 1 }}>
                        <Txt v="heading">{tk.assignee?.name ?? "Service desk"}</Txt>
                        <Txt v="small">{tk.assignee ? `${tk.assignee.role_label ?? "Service Desk"} · working on your request` : waiting ? "Starts after the approval" : "We are assigning your request"}</Txt>
                      </View>
                      {!!tk.unread && <Chip tone="red">{`${tk.unread} new`}</Chip>}
                    </View>
                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <Button title="Chat" kind="navy" icon={MessageCircle} onPress={() => router.push(`/requests/${id}/chat`)} style={{ flex: 1 }} testID="open-chat" />
                      {!!phone && <Button title={me?.support?.phone_label ?? "Call us"} kind="outline" icon={Phone} onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`)} style={{ flex: 1 }} label={`${me?.support?.phone_label ?? "Call us"} ${phone}`} />}
                    </View>
                  </Card></Rise>
                )}

                <Rise i={2}><Card style={{ padding: space.lg }}>
                  <Txt v="title" style={{ fontSize: 19, marginBottom: 14 }}>Progress</Txt>
                  <Timeline steps={tk.timeline ?? []} />
                </Card></Rise>

                <Rise i={3}><Card style={{ padding: space.lg, gap: 8 }}>
                  <Txt v="title" style={{ fontSize: 19 }}>Details</Txt>
                  <Txt selectable>{tk.description}</Txt>
                  {tk.device && <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}><Txt v="small">Device:</Txt><Txt v="label">{tk.device.label}{tk.device.os ? ` (${tk.device.os})` : ""}</Txt>{tk.device.source === "on_file" && <Chip>On file</Chip>}</View>}
                  {!!callback?.phone && <Txt v="small">Call me back: <Txt v="label">{callback.phone}{callback.when ? `, ${callback.when}` : ""}</Txt></Txt>}
                  {tk.csat && <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}><Txt v="small">Your rating:</Txt><Stars value={tk.csat.score} size={16} /></View>}
                  {!!tk.attachments?.length && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>{tk.attachments.map((a) => <AttachmentThumb key={a.id} att={a} />)}</View>}
                  {closed && <Button title="Messages of this request" kind="outline" small icon={MessageCircle} onPress={() => router.push(`/requests/${id}/chat`)} style={{ alignSelf: "flex-start", marginTop: 6 }} />}
                </Card></Rise>

                {updates.length > 0 && (
                  <Card style={{ padding: space.lg, gap: 10 }}>
                    <Txt v="title" style={{ fontSize: 19 }}>Updates</Txt>
                    {updates.map((e) => <View key={e.id}><Txt style={{ fontSize: 14.5 }}>{e.text}</Txt><Txt v="small" style={{ fontSize: 12.5 }}>{dateTime(e.created_at)}{e.actor ? ` · ${e.actor.name}` : ""}</Txt></View>)}
                  </Card>
                )}

                {tk.can_cancel && <Button title="Cancel this request" kind="ghost" small onPress={() => setCancelling(true)} style={{ alignSelf: "center" }} />}
                <Sheet open={cancelling} onClose={() => setCancelling(false)} title="Cancel this request?" text={`Request #${tk.number} will be closed without any work.`}>
                  <Button title="Cancel the request" kind="danger" loading={busy === "cancel"} onPress={() => void act("cancel", `/tickets/${id}/cancel`, {}, "The request was cancelled.").then((ok) => { if (ok) setCancelling(false); })} />
                  <Button title="Keep it" kind="outline" onPress={() => setCancelling(false)} />
                </Sheet>
              </View>
            );
          }}
        </Load>
      </Page>
    </View>
  );
}
