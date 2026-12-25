// One webinar or event.
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { EventCard } from "@/components/content";
import { Load, Page, Skeleton, TopBar } from "@/components/ui";
import type { EventItem } from "@/api";
import { useSaved } from "@/data";
import { c } from "@/theme";

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useSaved<EventItem>(["event", id], `/events/${id}`);
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title={q.data?.kind === "event" ? "Event" : "Webinar"} />
      <Page onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
        <Load q={q} skeleton={<Skeleton h={260} r={14} />}>{(e) => <EventCard event={e} full />}</Load>
      </Page>
    </View>
  );
}
