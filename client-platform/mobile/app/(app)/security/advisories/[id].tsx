// One security advisory. Opening it records that this person has read it.
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";
import { Button, Card, Chip, Load, Page, Skeleton, TopBar, Txt } from "@/components/ui";
import type { Advisory } from "@/api";
import { SEVERITY } from "@/content";
import { useSaved } from "@/data";
import { dateTime } from "@/format";
import { t } from "@/strings";
import { c, space } from "@/theme";

export default function AdvisoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useSaved<Advisory>(["advisory", id], `/advisories/${id}`);
  const loaded = !!q.data && !q.showingSaved;
  useEffect(() => { if (loaded) { void qc.invalidateQueries({ queryKey: ["advisories"] }); void qc.invalidateQueries({ queryKey: ["home"] }); } }, [loaded, qc]);
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Security advisory" />
      <Page onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
        <Load q={q} skeleton={<Skeleton h={320} r={14} />}>
          {(a) => (
            <Card style={{ overflow: "hidden" }}>
              <View style={{ height: 6, backgroundColor: a.severity === "urgent" ? c.danger : a.severity === "important" ? c.warning : c.navy }} />
              <View style={{ padding: space.xl, gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}><Chip tone={SEVERITY[a.severity].tone}>{SEVERITY[a.severity].label}</Chip><Txt v="small">{dateTime(a.publish_at)}</Txt></View>
                <Txt v="display" accessibilityRole="header" style={{ fontSize: 25, lineHeight: 31 }}>{a.title}</Txt>
                {!!a.summary && <Txt color={c.muted} style={{ fontSize: 16.5, lineHeight: 24 }}>{a.summary}</Txt>}
                <Txt selectable style={{ fontSize: 16, lineHeight: 25 }}>{a.body}</Txt>
                <Button title={t.reportSuspiciousEmail} kind="amber" onPress={() => router.push("/security/report")} style={{ marginTop: 12 }} />
                <Button title={t.talkToAPerson} kind="ghost" onPress={() => router.push("/requests/new")} />
              </View>
            </Card>
          )}
        </Load>
      </Page>
    </View>
  );
}
