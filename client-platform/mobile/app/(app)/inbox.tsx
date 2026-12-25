// Notifications: everything the app told this person, newest first.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Bell } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Button, Card, EmptyState, fail, Load, Mark, Page, Tap, TopBar, Txt } from "@/components/ui";
import { get, post, type Notification, type Page as Paged } from "@/api";
import { useSaved } from "@/data";
import { smart, time } from "@/format";
import { appPath } from "@/push";
import { useSession } from "@/session";
import { c, space } from "@/theme";

type Inbox = Paged<Notification> & { unread?: number };

export default function InboxScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { reloadMe } = useSession();
  const q = useSaved<Inbox>(["notifications"], "/notifications", { limit: 30 });
  const [older, setOlder] = useState<{ items: Notification[]; next?: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => { setOlder(null); void qc.invalidateQueries({ queryKey: ["notifications"] }); void reloadMe(); };
  const read = async (ids?: string[]) => { try { await post("/notifications/read", ids ? { ids } : {}); refresh(); } catch (e) { fail(e); } };
  const open = (n: Notification) => {
    if (!n.read_at) void read([n.id]);
    const path = appPath(n.link);
    if (path) router.push(path as never);
  };
  const next = older ? older.next : q.data?.next_cursor;
  const more = async () => {
    setBusy(true);
    try { const page = await get<Inbox>("/notifications", { limit: 30, cursor: next }); setOlder({ items: [...(older?.items ?? []), ...page.items], next: page.next_cursor }); } catch (e) { fail(e); }
    finally { setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Notifications" right={q.data?.unread ? <Tap role="button" label="Mark all as read" onPress={() => void read()} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 12 }}><Txt v="label" color={c.navy}>Mark all as read</Txt></Tap> : undefined} />
      <Page onRefresh={() => { setOlder(null); return q.refetch(); }} refreshing={q.isRefetching}>
        <Load q={q} isEmpty={(d) => d.items.length === 0} empty={<Card><EmptyState icon={Bell} title="Nothing new" text="Updates about your requests, approvals and news appear here." /></Card>}>
          {(d) => (
            <View style={{ gap: space.sm }}>
              {[...d.items, ...(older?.items ?? [])].map((n) => (
                <Tap key={n.id} onPress={() => open(n)} hint="Opens it"
                  style={{ flexDirection: "row", gap: 12, backgroundColor: c.white, borderRadius: 14, borderWidth: 1, borderColor: n.read_at ? c.line : c.powder, padding: 14 }}>
                  {n.read_at ? <View style={{ width: 9, height: 9, marginTop: 7 }} /> : <Mark says="New" style={{ width: 9, height: 9, borderRadius: 5, marginTop: 7, backgroundColor: c.amber }} />}
                  <View style={{ flex: 1 }}>
                    <Txt v="heading" style={{ fontSize: 15.5 }}>{n.title}</Txt>
                    {!!n.body && <Txt v="small" numberOfLines={3}>{n.body}</Txt>}
                    <Txt v="small" style={{ fontSize: 12, marginTop: 2 }}>{smart(n.created_at) === time(n.created_at) ? time(n.created_at) : `${smart(n.created_at)}, ${time(n.created_at)}`}</Txt>
                  </View>
                </Tap>
              ))}
              {!!next && <Button title="Show older" kind="outline" loading={busy} onPress={() => void more()} />}
            </View>
          )}
        </Load>
      </Page>
    </View>
  );
}
