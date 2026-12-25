// One notice from the service desk.
import { useLocalSearchParams } from "expo-router";
import { CalendarDays } from "lucide-react-native";
import { View } from "react-native";
import { Card, Chip, Load, Page, Skeleton, TopBar, Txt } from "@/components/ui";
import type { Notice } from "@/api";
import { NOTICE } from "@/content";
import { useSaved } from "@/data";
import { dateTime, dayLong, time } from "@/format";
import { c, font, space } from "@/theme";

export default function NoticeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useSaved<Notice>(["notice", id], `/notices/${id}`);
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Notice" />
      <Page onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
        <Load q={q} skeleton={<Skeleton h={260} r={14} />}>
          {(n) => (
            <Card style={{ padding: space.xl, gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}><Chip tone={NOTICE[n.kind].tone}>{NOTICE[n.kind].label}</Chip><Txt v="small">{dateTime(n.publish_at)}</Txt></View>
              <Txt v="display" accessibilityRole="header" style={{ fontSize: 25, lineHeight: 31 }}>{n.title}</Txt>
              {(n.starts_at || n.ends_at) && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fdeede", borderRadius: 10, padding: 10 }}>
                  <CalendarDays size={17} color={c.umber} />
                  <Txt color={c.umber} style={{ flex: 1, fontFamily: font.semibold, fontSize: 14.5 }}>{n.starts_at ? `${dayLong(n.starts_at)}, ${time(n.starts_at)}` : ""}{n.ends_at ? ` to ${time(n.ends_at)}` : ""}</Txt>
                </View>
              )}
              <Txt selectable style={{ fontSize: 16, lineHeight: 25 }}>{n.body}</Txt>
            </Card>
          )}
        </Load>
      </Page>
    </View>
  );
}
