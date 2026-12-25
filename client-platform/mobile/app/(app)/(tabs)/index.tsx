// Home: what needs attention right now.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Bell, CalendarClock, ChevronRight, CloudOff, LifeBuoy, MailWarning, Megaphone, MessageCircle, Phone, ShieldCheck, Sparkles } from "lucide-react-native";
import { useState, type ComponentType } from "react";
import { Linking, View } from "react-native";
import { ApprovalCard, RequestCard, ScoreRing } from "@/components/blocks";
import { Button, Card, Chip, EmptyState, ErrorState, fail, Hero, ListSkeleton, OfflineBanner, Page, Rise, SampleBadge, SectionTitle, Tap, toast, Txt } from "@/components/ui";
import { post, type Approval, type Home } from "@/api";
import { flushOutbox, removePending, useOnline, useOutbox, usePoll, useSaved } from "@/data";
import { firstName, greeting, smart } from "@/format";
import { useSession } from "@/session";
import { t } from "@/strings";
import { c, font, space } from "@/theme";

function Quick({ icon: Icon, label, onPress, bg, fg, testID }: { icon: ComponentType<{ size?: number; color?: string }>; label: string; onPress: () => void; bg: string; fg: string; testID?: string }) {
  return (
    <Tap onPress={onPress} label={label} testID={testID} style={{ flex: 1, alignItems: "center", gap: 6, minHeight: 78 }}>
      <View style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}><Icon size={22} color={fg} /></View>
      <Txt maxFontSizeMultiplier={1.25} center numberOfLines={2} style={{ fontFamily: font.semibold, fontSize: 11.5, lineHeight: 14, color: c.midnight }}>{label}</Txt>
    </Tap>
  );
}

export default function HomeTab() {
  const router = useRouter();
  const qc = useQueryClient();
  const { me, feature } = useSession();
  const online = useOnline();
  const poll = usePoll(20_000);
  const home = useSaved<Home>(["home"], "/me/home", undefined, { refetchInterval: poll });
  const pending = useOutbox();
  const [deciding, setDeciding] = useState<string | null>(null);

  const h = home.data;
  const open = h?.open_requests;
  const openCount = h?.open_count;
  const waiting = h?.approvals_waiting ?? [];
  const office = me?.org?.locations?.find((o) => me.user.location_ids?.includes(o.id))?.name;
  const support = me?.support;
  const mine = h?.open_requests ?? [];
  const chatTarget = [...mine].sort((a, b) => (b.last_message_at ?? b.updated_at).localeCompare(a.last_message_at ?? a.updated_at))[0];

  const decide = async (a: Approval) => {
    setDeciding(a.id);
    try { await post(`/approvals/${a.id}/decide`, { approve: true }); toast("Approved. The service desk can start."); for (const key of ["home", "approvals", "tickets"]) void qc.invalidateQueries({ queryKey: [key] }); }
    catch (e) { fail(e); }
    finally { setDeciding(null); }
  };
  const refresh = () => Promise.all([home.refetch(), flushOutbox()]);
  const line = openCount == null ? " " : openCount ? `You have ${openCount} open ${openCount === 1 ? "request" : "requests"}.` : "You have no open requests.";

  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <Page onRefresh={refresh} refreshing={home.isRefetching} header={
        <Hero right={
          <Tap label={`Notifications${me?.unread_notifications ? `, ${me.unread_notifications} new` : ""}`} onPress={() => router.push("/inbox")} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Bell size={21} color={c.white} />
            {!!me?.unread_notifications && <View style={{ position: "absolute", top: 8, right: 8, width: 10, height: 10, borderRadius: 5, backgroundColor: c.amber, borderWidth: 1.5, borderColor: c.royal }} />}
          </Tap>}>
          <Rise>
            <Txt v="eyebrow" color={c.powder} style={{ marginTop: 14 }}>{[me?.org?.name, office].filter(Boolean).join(" · ")}</Txt>
            <Txt v="display" color={c.white} accessibilityRole="header" style={{ marginTop: 4 }}>{greeting()}, {firstName(me?.user.name)}</Txt>
            <Txt color="rgba(255,255,255,0.86)" style={{ marginTop: 2, fontSize: 14.5 }}>{line}{waiting.length ? ` ${waiting.length} ${waiting.length === 1 ? "approval is" : "approvals are"} waiting for you.` : ""}</Txt>
          </Rise>
          <Rise i={1} style={{ marginTop: 16 }}><Button title={t.getHelpNow} kind="amber" icon={LifeBuoy} onPress={() => router.push("/requests/new")} testID="get-help" /></Rise>
        </Hero>
      }>
        {home.showingSaved && <OfflineBanner />}

        <Rise i={2}><Card style={{ paddingVertical: 14, paddingHorizontal: 8, flexDirection: "row" }}>
          <Quick icon={MessageCircle} label="Chat" bg={c.sky} fg={c.navy} testID="quick-chat" onPress={() => router.push(chatTarget ? `/requests/${chatTarget.id}/chat` : "/requests/new")} />
          {!!support?.phone && <Quick icon={Phone} label="Call" bg={c.mint} fg={c.forest} onPress={() => void Linking.openURL(`tel:${support.phone!.replace(/[^\d+]/g, "")}`)} />}
          <Quick icon={MailWarning} label="Report phishing" bg={c.rose} fg={c.danger} testID="quick-phishing" onPress={() => router.push("/security/report")} />
          {feature("book_visit") && <Quick icon={CalendarClock} label="Book a visit" bg={c.peach} fg={c.umber} onPress={() => router.push("/requests/new?type=visit")} />}
        </Card></Rise>

        {pending.map((p) => (
          <Card key={p.ref} style={{ padding: space.lg, marginTop: space.md, gap: 6, borderColor: c.deepamber, borderStyle: "dashed" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><CloudOff size={17} color={c.umber} /><Txt v="label" color={c.umber} style={{ flex: 1 }}>{t.willSend}</Txt></View>
            <Txt v="heading" numberOfLines={2}>{p.subject}</Txt>
            {p.error ? <Txt v="small" color={c.danger}>{p.error}</Txt> : <Txt v="small">Written {smart(p.created_at)}{p.files.length ? ` · ${p.files.length} ${p.files.length === 1 ? "file" : "files"}` : ""}</Txt>}
            <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
              {online && <Button title="Send now" kind="navy" small onPress={() => void flushOutbox()} />}
              <Button title="Remove" kind="outline" small onPress={() => removePending(p.ref)} label={`Remove the saved request ${p.subject}`} />
            </View>
          </Card>
        ))}

        {h?.notice && (
          <Rise i={3}><Tap onPress={() => router.push(`/news/notices/${h.notice!.id}`)} hint="Opens the notice" style={{ marginTop: space.md, flexDirection: "row", gap: 12, alignItems: "flex-start", backgroundColor: "#fdeede", borderRadius: 14, borderWidth: 1, borderColor: "rgba(212,136,58,0.35)", padding: space.lg }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.75)", alignItems: "center", justifyContent: "center" }}><Megaphone size={19} color={c.umber} /></View>
            <View style={{ flex: 1 }}>
              <Txt v="eyebrow" color={c.umber}>Notice</Txt>
              <Txt v="title" color={c.midnight} style={{ fontSize: 17.5, lineHeight: 23, marginTop: 2 }}>{h.notice.title}</Txt>
              {!!h.notice.body && <Txt v="small" color={c.midnight} numberOfLines={2} style={{ marginTop: 2 }}>{h.notice.body}</Txt>}
            </View>
            <ChevronRight size={18} color={c.umber} style={{ marginTop: 10 }} />
          </Tap></Rise>
        )}

        {waiting.length > 0 && (
          <>
            <SectionTitle action={waiting.length > 2 ? "See all" : undefined} onAction={() => router.push("/approvals")}>Waiting for your approval</SectionTitle>
            <View style={{ gap: space.md }}>{waiting.slice(0, 2).map((a) => <ApprovalCard key={a.id} approval={a} busy={deciding === a.id} onApprove={() => void decide(a)} onDecline={() => router.push("/approvals")} />)}</View>
          </>
        )}

        {feature("security_score") && h?.security?.score != null ? (
          <Rise i={4}><Card onPress={() => router.push("/security")} hint="Opens the Security tab" style={{ marginTop: space.md, padding: space.lg, flexDirection: "row", alignItems: "center", gap: 16 }}>
            <ScoreRing score={h.security.score} size={92} />
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}><Chip tone="blue">Security status</Chip>{me?.org?.is_demo && <SampleBadge />}</View>
              <Txt v="heading">{h.security.label ?? "From your monitoring"}</Txt>
              <Txt v="small">Open the Security tab for the details.</Txt>
            </View>
          </Card></Rise>
        ) : h?.advisory ? (
          <Rise i={4}><Card onPress={() => router.push(`/security/advisories/${h.advisory!.id}`)} hint="Opens the advisory" style={{ marginTop: space.md, padding: space.lg, gap: 6 }}>
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <ShieldCheck size={17} color={c.navy} />
              <Chip tone={h.advisory.severity === "urgent" ? "red" : h.advisory.severity === "important" ? "amber" : "blue"}>{h.advisory.severity === "urgent" ? "Urgent advisory" : "Security advisory"}</Chip>
              {!h.advisory.read && <Chip tone="navy">New</Chip>}
            </View>
            <Txt v="title" style={{ fontSize: 17.5, lineHeight: 23 }}>{h.advisory.title}</Txt>
            {!!h.advisory.summary && <Txt v="small" numberOfLines={3}>{h.advisory.summary}</Txt>}
          </Card></Rise>
        ) : null}

        <SectionTitle action="See all" onAction={() => router.push("/requests")}>My requests</SectionTitle>
        {open === undefined
          ? (home.error ? <Card><ErrorState error={home.error} onRetry={() => void refresh()} /></Card> : <ListSkeleton rows={2} />)
          : open.length === 0
            ? <Card><EmptyState icon={Sparkles} title="Nothing open" text="When you need help, send a request. You can follow every step here." action={t.getHelpNow} onAction={() => router.push("/requests/new")} /></Card>
            : <View style={{ gap: space.md }}>{open.slice(0, 4).map((tk, i) => <Rise key={tk.id} i={i}><RequestCard ticket={tk} onPress={() => router.push(`/requests/${tk.id}`)} /></Rise>)}</View>}
      </Page>
    </View>
  );
}
