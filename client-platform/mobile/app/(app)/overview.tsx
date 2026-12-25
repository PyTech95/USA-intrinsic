// Overview for managers and executives: the month in numbers and the monthly service report.
import { Download } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { Bars, openProtected, Stars } from "@/components/blocks";
import { Choices } from "@/components/forms";
import { Button, Card, CountUp, ErrorState, Page, Rise, Skeleton, TopBar, Txt } from "@/components/ui";
import type { Dashboard } from "@/api";
import { useSaved } from "@/data";
import { minutes } from "@/format";
import { c, font, space } from "@/theme";

function monthName(value: string, short = false) {
  const [y, m] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", { month: short ? "short" : "long", year: "numeric", timeZone: "UTC" });
}
const NUMBER = { fontFamily: font.display, fontSize: 32, lineHeight: 38, color: c.navy } as const;

function Stat({ label, hint, children, i }: { label: string; hint?: string; children: ReactNode; i: number }) {
  return (
    <Rise i={i} style={{ width: "48.3%" }}>
      <Card style={{ padding: 14, minHeight: 126 }}>
        {children}
        <Txt v="label" style={{ marginTop: 4 }}>{label}</Txt>
        {!!hint && <Txt v="small" style={{ fontSize: 12 }}>{hint}</Txt>}
      </Card>
    </Rise>
  );
}

export default function OverviewScreen() {
  const months = useSaved<{ items: string[]; default: string }>(["dashboard-months"], "/dashboard/months");
  const [chosen, setChosen] = useState("");
  const month = chosen || months.data?.default || "";
  const q = useSaved<Dashboard>(["dashboard", month], "/dashboard", { month }, { enabled: !!month });
  const [saving, setSaving] = useState(false);
  const d = q.data;
  const options = Array.from(new Set([...(months.data?.items ?? []), months.data?.default ?? ""].filter(Boolean))).sort().reverse().slice(0, 12);
  const report = async () => { setSaving(true); try { await openProtected("/dashboard/report.pdf", `monthly-service-report-${month}.pdf`, { month }); } finally { setSaving(false); } };
  const peak = Math.max(1, ...(d?.by_category ?? []).map((x) => x.count));
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Overview" />
      <Page onRefresh={() => Promise.all([months.refetch(), q.refetch()])} refreshing={q.isRefetching}>
        <Txt v="small" style={{ marginBottom: space.md }}>Every number is counted from your organization&apos;s own requests.</Txt>
        {options.length > 0 && <View style={{ marginBottom: space.md }}><Choices scroll label="Month" value={month} onChange={setChosen} options={options.map((m) => ({ value: m, label: monthName(m, true) }))} /></View>}
        {!d ? (q.error ?? months.error ? <Card><ErrorState error={q.error ?? months.error} onRetry={() => { void months.refetch(); void q.refetch(); }} /></Card>
          : <View style={{ gap: space.md }}><View style={{ flexDirection: "row", gap: 12 }}><Skeleton h={124} r={14} w="48%" /><Skeleton h={124} r={14} w="48%" /></View><Skeleton h={230} r={14} /></View>) : (
          <View style={{ gap: space.md }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
              <Stat i={0} label="Requests resolved" hint={d.month_label}><CountUp value={d.resolved} style={NUMBER} /></Stat>
              <Stat i={1} label="Median first reply" hint="Until the first answer"><Txt style={NUMBER}>{d.median_first_reply_minutes == null ? "–" : minutes(d.median_first_reply_minutes)}</Txt></Stat>
              <Stat i={2} label="Average rating" hint={d.ratings ? `From ${d.ratings} ${d.ratings === 1 ? "rating" : "ratings"}` : "No ratings in this month"}>
                {d.average_rating == null ? <Txt style={NUMBER}>–</Txt> : <View style={{ flexDirection: "row", alignItems: "baseline" }}><CountUp value={d.average_rating} decimals={1} style={NUMBER} /><Txt color={c.muted} style={{ fontSize: 16 }}> / 5</Txt></View>}
              </Stat>
              <Stat i={3} label="Open right now" hint="With the service desk"><CountUp value={d.open_now} style={NUMBER} /></Stat>
            </View>
            <Rise i={4}><Card style={{ padding: space.lg }}>
              <Txt v="eyebrow">{d.month_label}</Txt>
              <Txt v="title" style={{ fontSize: 19, marginTop: 2, marginBottom: 14 }}>Requests per week</Txt>
              <Bars label={`Requests per week in ${d.month_label}`} data={d.month_weeks ?? []} height={150} />
            </Card></Rise>
            <Rise i={5}><Card style={{ padding: space.lg, gap: 10 }}>
              <Txt v="title" style={{ fontSize: 19 }}>Requests by topic</Txt>
              {!d.by_category?.length ? <Txt v="small">No requests in this month.</Txt> : d.by_category.map((cat) => (
                <View key={cat.category} accessible accessibilityLabel={`${cat.label}: ${cat.count}`}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Txt v="label">{cat.label}</Txt><Txt v="small">{cat.count}</Txt></View>
                  <View style={{ height: 8, borderRadius: 4, backgroundColor: c.ice, marginTop: 4, overflow: "hidden" }}><View style={{ height: "100%", borderRadius: 4, backgroundColor: c.navy, width: `${(cat.count / peak) * 100}%` }} /></View>
                </View>
              ))}
              {d.average_rating != null && <View style={{ flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, borderTopColor: c.ice, paddingTop: 12, marginTop: 4 }}><Stars value={Math.round(d.average_rating)} size={16} /><Txt v="small" style={{ flex: 1 }}>{d.average_rating.toFixed(1)} average from {d.ratings} ratings</Txt></View>}
            </Card></Rise>
            <Button title="Monthly service report (PDF)" kind="navy" icon={Download} loading={saving} onPress={() => void report()} testID="monthly-report" />
            <Txt v="small" center>{monthName(month)}. Reports of past months are kept in Documents.</Txt>
          </View>
        )}
      </Page>
    </View>
  );
}
