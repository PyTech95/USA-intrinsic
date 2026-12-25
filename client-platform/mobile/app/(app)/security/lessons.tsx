// Security lessons (next release, behind a switch): short lessons with a due date.
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, GraduationCap } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Button, Card, Chip, EmptyState, fail, Load, Page, Rise, say, Tap, toast, TopBar, Txt } from "@/components/ui";
import { post } from "@/api";
import type { Lessons } from "@/content";
import { useSaved } from "@/data";
import { date } from "@/format";
import { c, space } from "@/theme";

export default function LessonsScreen() {
  const qc = useQueryClient();
  const q = useSaved<Lessons>(["lessons"], "/lessons");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const complete = async (id: string) => {
    setBusy(id);
    try { await post(`/lessons/${id}/complete`); toast("Lesson completed. Well done."); await qc.invalidateQueries({ queryKey: ["lessons"] }); }
    catch (e) { fail(e); }
    finally { setBusy(null); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Security lessons" right={q.data ? <View style={{ marginRight: 10 }}>{q.data.due > 0 ? <Chip tone="amber">{`${q.data.due} to do`}</Chip> : <Chip tone="green">All done</Chip>}</View> : undefined} />
      <Page onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
        <Load q={q} isEmpty={(d) => d.items.length === 0} empty={<Card><EmptyState icon={GraduationCap} title="No lessons yet" text="When your service desk adds a lesson, it appears here." /></Card>}>
          {(d) => (
            <View style={{ gap: space.md }}>
              {d.items.map((l, i) => (
                <Rise key={l.id} i={Math.min(i, 6)}><Card style={{ padding: space.lg, gap: 10 }}>
                  <Tap onPress={() => setOpen(open === l.id ? null : l.id)} expanded={open === l.id} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
                    label={say(l.title, `${l.minutes ?? 3} min${l.completed_at ? ` · Completed ${date(l.completed_at)}` : l.due_at ? ` · Due ${date(l.due_at)}` : ""}`, l.completed_at ? null : "Not completed yet")}>
                    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: l.completed_at ? c.mint : c.sky, alignItems: "center", justifyContent: "center" }}>{l.completed_at ? <CheckCircle2 size={21} color={c.forest} /> : <GraduationCap size={20} color={c.navy} />}</View>
                    <View style={{ flex: 1 }}><Txt v="heading">{l.title}</Txt><Txt v="small">{l.minutes ?? 3} min{l.completed_at ? ` · Completed ${date(l.completed_at)}` : l.due_at ? ` · Due ${date(l.due_at)}` : ""}</Txt></View>
                    <ChevronDown size={18} color={c.muted} style={{ transform: [{ rotate: open === l.id ? "180deg" : "0deg" }] }} />
                  </Tap>
                  {open === l.id && (
                    <View style={{ gap: 8 }}>
                      {!!l.summary && <Txt color={c.muted}>{l.summary}</Txt>}
                      {l.steps.map((s, n) => <View key={n} style={{ flexDirection: "row", gap: 8 }}><Txt v="label" color={c.navy} style={{ width: 20 }}>{n + 1}.</Txt><Txt style={{ flex: 1 }}>{s}</Txt></View>)}
                      {!l.completed_at && <Button title="I have read this" kind="success" small loading={busy === l.id} onPress={() => void complete(l.id)} style={{ alignSelf: "flex-start", marginTop: 4 }} />}
                    </View>
                  )}
                </Card></Rise>
              ))}
            </View>
          )}
        </Load>
      </Page>
    </View>
  );
}
