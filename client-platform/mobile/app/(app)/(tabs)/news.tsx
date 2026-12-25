// News: notices from the service desk, webinars and events, articles from the website, and a security tip.
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { CalendarDays, ExternalLink, Lightbulb, Megaphone, Newspaper } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import { EventCard } from "@/components/content";
import { Card, Chip, EmptyState, Hero, ListSkeleton, Load, Page, Rise, say, Segments, Tap, Txt } from "@/components/ui";
import type { EventItem, Notice } from "@/api";
import { NOTICE, type Articles } from "@/content";
import { useSaved } from "@/data";
import { date } from "@/format";
import { t } from "@/strings";
import { c, space } from "@/theme";

export default function NewsTab() {
  const router = useRouter();
  const [tab, setTab] = useState<"notices" | "events" | "articles">("notices");
  const notices = useSaved<Notice[]>(["notices"], "/notices");
  const events = useSaved<EventItem[]>(["events"], "/events");
  const articles = useSaved<Articles>(["articles"], "/articles", undefined, { enabled: tab === "articles" });
  const tip = useSaved<{ tip: string | null }>(["security-tip"], "/security-tip");
  const open = events.data?.filter((e) => !e.registered).length;
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <Page header={<Hero title={t.tabs.news} subtitle="Notices, webinars and events, and articles from our website." />} refreshing={notices.isRefetching}
        onRefresh={() => Promise.all([notices.refetch(), events.refetch(), tab === "articles" ? articles.refetch() : null])}>
        {!!tip.data?.tip && (
          <Rise><Tap onPress={() => router.push("/security/report")} label={`Security tip of the week. ${tip.data.tip} Opens: ${t.reportSuspiciousEmail}`}
            style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", backgroundColor: c.mint, borderRadius: 14, borderWidth: 1, borderColor: "rgba(31,157,107,0.3)", padding: 14, marginBottom: space.md }}>
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.8)", alignItems: "center", justifyContent: "center" }}><Lightbulb size={19} color={c.forest} /></View>
            <View style={{ flex: 1 }}><Txt v="eyebrow" color={c.forest}>Security tip of the week</Txt><Txt style={{ marginTop: 2 }}>{tip.data.tip}</Txt></View>
          </Tap></Rise>
        )}
        <View style={{ marginBottom: space.md }}>
          <Segments label="News" value={tab} onChange={setTab} options={[{ value: "notices", label: "Notices" }, { value: "events", label: "Events", badge: open || undefined }, { value: "articles", label: "Articles" }]} />
        </View>

        {tab === "notices" && (
          <Load q={notices} empty={<Card><EmptyState icon={Megaphone} title="No notices" text="Planned maintenance and other news from your service desk appear here." /></Card>}>
            {(items) => (
              <View style={{ gap: space.md }}>
                {items.map((n, i) => (
                  <Rise key={n.id} i={Math.min(i, 6)}><Card onPress={() => router.push(`/news/notices/${n.id}`)} hint="Opens the notice" style={{ padding: space.lg, gap: 5 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}><Chip tone={NOTICE[n.kind].tone}>{NOTICE[n.kind].label}</Chip><Txt v="small">{date(n.publish_at)}</Txt></View>
                    <Txt v="title" style={{ fontSize: 18, lineHeight: 24 }}>{n.title}</Txt>
                    {!!n.body && <Txt v="small" numberOfLines={2}>{n.body}</Txt>}
                  </Card></Rise>
                ))}
              </View>
            )}
          </Load>
        )}

        {tab === "events" && (
          <Load q={events} empty={<Card><EmptyState icon={CalendarDays} title="No upcoming webinars or events" text="We will invite you here when there is something new." /></Card>}>
            {(items) => <View style={{ gap: space.md }}>{items.map((e, i) => <Rise key={e.id} i={Math.min(i, 6)}><EventCard event={e} onOpen={() => router.push(`/news/events/${e.id}`)} /></Rise>)}</View>}
          </Load>
        )}

        {tab === "articles" && (
          <Load q={articles} skeleton={<ListSkeleton rows={3} />} isEmpty={(d) => d.items.length === 0} empty={<Card><EmptyState icon={Newspaper} title="Articles cannot be shown right now" text="Please try again later." /></Card>}>
            {(d) => (
              <View style={{ gap: space.md }}>
                {d.items.map((a, i) => (
                  <Rise key={a.id} i={Math.min(i, 6)}><Card onPress={() => void WebBrowser.openBrowserAsync(a.url)} label={say(a.category, a.title, a.excerpt, [a.date, a.reading_time].filter(Boolean).join(" · ") || "Read on our website", "Article. Opens on our website")} style={{ overflow: "hidden" }}>
                    {a.image ? <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Image source={{ uri: a.image }} style={{ width: "100%", height: 150, backgroundColor: c.sky }} contentFit="cover" transition={200} accessible={false} /></View> : <View style={{ height: 6, backgroundColor: c.navy }} />}
                    <View style={{ padding: space.lg, gap: 5 }}>
                      {!!a.category && <Txt v="eyebrow">{a.category}</Txt>}
                      <Txt v="title" style={{ fontSize: 18, lineHeight: 24 }}>{a.title}</Txt>
                      {!!a.excerpt && <Txt v="small" numberOfLines={3}>{a.excerpt}</Txt>}
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}><Txt v="label" color={c.navy}>{[a.date, a.reading_time].filter(Boolean).join(" · ") || "Read on our website"}</Txt><ExternalLink size={14} color={c.navy} /></View>
                    </View>
                  </Card></Rise>
                ))}
              </View>
            )}
          </Load>
        )}
      </Page>
    </View>
  );
}
