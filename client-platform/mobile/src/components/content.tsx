// Pieces of the content screens that are used in more than one place.
import { useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, CalendarPlus, MapPin } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { del, post, type EventItem } from "../api";
import { date, dayLong, time } from "../format";
import { t } from "../strings";
import { c, font, space } from "../theme";
import { openProtected } from "./blocks";
import { Button, Card, Chip, fail, Rise, Tap, toast, Txt } from "./ui";

/** A webinar or event with "Save my seat". */
export function EventCard({ event, onOpen, full }: { event: EventItem; onOpen?: () => void; full?: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<"save" | "leave" | "calendar" | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["events"] }); void qc.invalidateQueries({ queryKey: ["event", event.id] }); };
  const run = async (kind: "save" | "leave" | "calendar") => {
    setBusy(kind);
    try {
      if (kind === "save") { await post(`/events/${event.id}/register`); toast("Your seat is saved."); refresh(); }
      else if (kind === "leave") { await del(`/events/${event.id}/register`); toast("Your seat is released.", "info"); refresh(); }
      else await openProtected(`/events/${event.id}/calendar.ics`, "event.ics");
    } catch (e) { fail(e); }
    finally { setBusy(null); }
  };
  const [month, day] = date(event.starts_at).replace(",", "").split(" ");
  const title = <Txt v="title" style={{ fontSize: 18, lineHeight: 24, marginTop: 4 }}>{event.title}</Txt>;
  return (
    <Card style={{ padding: space.lg, gap: 10 }}>
      <View style={{ flexDirection: "row", gap: 14 }}>
        <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 58, borderRadius: 12, borderWidth: 1, borderColor: c.powder, overflow: "hidden", alignSelf: "flex-start" }}>
          <Txt center maxFontSizeMultiplier={1.2} style={{ backgroundColor: c.navy, color: c.white, fontFamily: font.bold, fontSize: 11, letterSpacing: 1, textTransform: "uppercase", paddingVertical: 2 }}>{month}</Txt>
          <Txt center maxFontSizeMultiplier={1.2} style={{ fontFamily: font.display, fontSize: 23, lineHeight: 34, color: c.navy }}>{day}</Txt>
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}><Chip tone="blue">{event.kind === "webinar" ? "Webinar" : "Event"}</Chip>{event.registered && <Chip tone="green" dot>Your seat is saved</Chip>}</View>
          {onOpen && !full ? <Tap role="link" onPress={onOpen} label={`${event.title}. Open the details`}>{title}</Tap> : title}
          <Txt v="small">{dayLong(event.starts_at)}, {time(event.starts_at)}{event.ends_at ? ` to ${time(event.ends_at)}` : ""}</Txt>
          {!!event.location && <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 }}><MapPin size={13} color={c.muted} /><Txt v="small" style={{ flex: 1 }}>{event.location}</Txt></View>}
        </View>
      </View>
      {!!event.description && <Txt numberOfLines={full ? undefined : 3} style={{ fontSize: 15 }}>{event.description}</Txt>}
      {event.registered ? (
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <Button title="Add to calendar" kind="outline" small icon={CalendarPlus} loading={busy === "calendar"} onPress={() => void run("calendar")} />
          <Button title="Give up my seat" kind="ghost" small loading={busy === "leave"} onPress={() => void run("leave")} />
        </View>
      ) : <Button title={t.saveMySeat} kind="amber" icon={CalendarCheck} loading={busy === "save"} onPress={() => void run("save")} testID="save-seat" />}
    </Card>
  );
}

/** The numbered steps of a guide. */
export function Steps({ steps }: { steps: string[] }) {
  return (
    <View style={{ gap: 14 }}>
      {steps.map((s, i) => (
        <Rise key={i} i={i} style={{ flexDirection: "row", gap: 12 }}>
          <View accessible={false} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.navy, alignItems: "center", justifyContent: "center" }}><Txt maxFontSizeMultiplier={1.2} style={{ fontFamily: font.display, fontSize: 15, color: c.white }}>{i + 1}</Txt></View>
          <Txt accessibilityLabel={`Step ${i + 1}: ${s}`} selectable style={{ flex: 1, fontSize: 16, lineHeight: 24, paddingTop: 3 }}>{s}</Txt>
        </Rise>
      ))}
    </View>
  );
}
