// Requests: open and closed. Managers and executives choose between their own and everyone's.
import { useRouter } from "expo-router";
import { CloudOff, LifeBuoy, Plus } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { RequestCard } from "@/components/blocks";
import { Button, Card, EmptyState, fail, Hero, ListSkeleton, Load, Page, Rise, Segments, Tap, Txt } from "@/components/ui";
import { get, type Page as Paged, type Ticket } from "@/api";
import { flushOutbox, useOutbox, usePoll, useSaved } from "@/data";
import { smart } from "@/format";
import { useSession } from "@/session";
import { t } from "@/strings";
import { c, font, space } from "@/theme";

export default function RequestsTab() {
  const router = useRouter();
  const { can } = useSession();
  const lead = can("ticket.org");
  const [status, setStatus] = useState<"open" | "closed">("open");
  const [whose, setWhose] = useState<"mine" | "everyone">(lead ? "everyone" : "mine");
  const poll = usePoll(20_000);
  const query = { status, mine: whose === "mine", limit: 20 };
  const q = useSaved<Paged<Ticket>>(["tickets", status, whose], "/tickets", query, { refetchInterval: poll });
  const pending = useOutbox();
  // Older pages are added below the first one. They belong to one list (filter and first page) and are dropped when that changes.
  const list = `${status}:${whose}:${q.data?.items[0]?.id ?? ""}:${q.data?.next_cursor ?? ""}`;
  const [older, setOlder] = useState<{ list: string; items: Ticket[]; next?: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const more = older?.list === list ? older : null;
  const next = more ? more.next : q.data?.next_cursor;
  const loadMore = async () => {
    setLoadingMore(true);
    try { const page = await get<Paged<Ticket>>("/tickets", { ...query, cursor: next }); setOlder({ list, items: [...(more?.items ?? []), ...page.items], next: page.next_cursor }); }
    catch (e) { fail(e); }
    finally { setLoadingMore(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <Page onRefresh={() => Promise.all([q.refetch(), flushOutbox()])} refreshing={q.isRefetching} header={
        <Hero title={t.tabs.requests} subtitle="Follow every step, from received to resolved."
          right={<Tap label="New request" onPress={() => router.push("/requests/new")} testID="new-request" style={{ flexDirection: "row", alignItems: "center", gap: 5, minHeight: 40, paddingHorizontal: 12, borderRadius: 10, backgroundColor: c.amber }}>
            <Plus size={17} color={c.midnight} /><Txt maxFontSizeMultiplier={1.3} style={{ fontFamily: font.bold, fontSize: 13.5, color: c.midnight }}>New</Txt></Tap>} />
      }>
        <View style={{ gap: 8, marginBottom: space.md }}>
          <Segments label="Open or closed requests" value={status} onChange={setStatus} options={[{ value: "open", label: "Open" }, { value: "closed", label: "Closed" }]} />
          {lead && <Segments label="Whose requests" value={whose} onChange={setWhose} options={[{ value: "mine", label: "Mine" }, { value: "everyone", label: "Everyone" }]} />}
        </View>

        {status === "open" && pending.map((p) => (
          <Card key={p.ref} style={{ padding: space.lg, marginBottom: space.md, gap: 4, borderColor: c.deepamber, borderStyle: "dashed" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><CloudOff size={16} color={c.umber} /><Txt v="label" color={c.umber} style={{ flex: 1 }}>{t.willSend}</Txt></View>
            <Txt v="heading" numberOfLines={2}>{p.subject}</Txt>
            <Txt v="small" color={p.error ? c.danger : c.muted}>{p.error ?? `Written ${smart(p.created_at)}`}</Txt>
          </Card>
        ))}

        <Load q={q} skeleton={<ListSkeleton rows={4} />} isEmpty={(d) => d.items.length === 0}
          empty={status === "open"
            ? (pending.length ? null : <Card><EmptyState icon={LifeBuoy} title={whose === "mine" ? "You have no open requests" : "No open requests"} text="When something is not working, tell us here." action={t.getHelpNow} onAction={() => router.push("/requests/new")} /></Card>)
            : <Card><EmptyState title="No closed requests yet" text="Requests appear here after they are resolved and confirmed." /></Card>}>
          {(d) => (
            <View style={{ gap: space.md }}>
              {[...d.items, ...(more?.items ?? [])].map((tk, i) => <Rise key={tk.id} i={Math.min(i, 6)}><RequestCard ticket={tk} showRequester={whose === "everyone"} onPress={() => router.push(`/requests/${tk.id}`)} /></Rise>)}
              {!!next && <Button title="Show older requests" kind="outline" loading={loadingMore} onPress={() => void loadMore()} />}
            </View>
          )}
        </Load>
      </Page>
    </View>
  );
}
