// Devices and licenses (next release, behind a switch). The list comes from the records the service desk keeps.
import { FileText, Laptop, Search } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Choices } from "@/components/forms";
import { Card, Chip, EmptyState, Input, Load, Page, Segments, Skeleton, TopBar, Txt } from "@/components/ui";
import { HEALTH, type Assets } from "@/content";
import { useSaved } from "@/data";
import { date } from "@/format";
import { c, space } from "@/theme";

export default function DevicesScreen() {
  const [text, setText] = useState("");
  const [health, setHealth] = useState("all");
  const [tab, setTab] = useState<"devices" | "licenses">("devices");
  const q = useSaved<Assets>(["assets"], "/assets");
  const needle = text.trim().toLowerCase();
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Devices and licenses" />
      <Page keyboard onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
        <Load q={q} skeleton={<Skeleton h={320} r={14} />} isEmpty={() => false}>
          {(d) => {
            const shown = d.items.filter((a) => (health === "all" || a.health === health) && (!needle || `${a.label} ${a.assigned_to ?? ""} ${a.os ?? ""}`.toLowerCase().includes(needle)));
            return (
              <View style={{ gap: space.md }}>
                <Txt v="small">From the records your service desk keeps. Tell us if something is missing or wrong.</Txt>
                <Segments label="Devices or licenses" value={tab} onChange={setTab} options={[{ value: "devices", label: `Devices (${d.total})` }, { value: "licenses", label: `Licenses (${d.licenses.length})` }]} />
                {tab === "devices" && <>
                <View>
                  <View style={{ position: "absolute", left: 14, top: 16, zIndex: 1 }}><Search size={18} color={c.muted} /></View>
                  <Input value={text} onChangeText={setText} placeholder={`Search ${d.total} devices`} accessibilityLabel="Search devices" autoCapitalize="none" style={{ paddingLeft: 42 }} />
                </View>
                <Choices scroll label="Status" value={health} onChange={setHealth} options={[{ value: "all", label: `All ${d.total}` }, { value: "healthy", label: `Healthy ${d.counts.healthy ?? 0}` }, { value: "replace_soon", label: `Replace soon ${d.counts.replace_soon ?? 0}` }, { value: "act_now", label: `Act now ${d.counts.act_now ?? 0}` }]} />
                {shown.length === 0 ? <Card><EmptyState icon={Laptop} title="No devices match" text="Try another search or filter." /></Card> : (
                  <Card>
                    {shown.slice(0, 100).map((a, i) => (
                      <View key={a.id} accessible accessibilityLabel={`${a.label}. ${a.assigned_to ?? "Shared"}. ${a.health_label}. ${a.reason}`} style={{ padding: 14, borderBottomWidth: i === Math.min(shown.length, 100) - 1 ? 0 : 1, borderBottomColor: c.ice, gap: 3 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Txt v="heading" style={{ flex: 1, fontSize: 15.5 }}>{a.label}</Txt><Chip tone={HEALTH[a.health]} dot>{a.health_label}</Chip></View>
                        <Txt v="small">{[a.os ?? a.kind, a.assigned_to ?? "Shared"].join(" · ")}</Txt>
                        <Txt v="small" style={{ fontSize: 12.5 }}>{a.reason}</Txt>
                      </View>
                    ))}
                    {shown.length > 100 && <Txt v="small" center style={{ padding: 12 }}>Showing the first 100. Use the search to find a device.</Txt>}
                  </Card>
                )}
                </>}
                {tab === "licenses" && (d.licenses.length === 0 ? <Card><EmptyState icon={FileText} title="No licenses on record" /></Card> : (
                  <Card style={{ padding: space.lg, gap: 14 }}>
                    {d.licenses.map((l) => {
                      const pct = l.seats ? Math.min(100, Math.round(((l.in_use ?? 0) / l.seats) * 100)) : 0;
                      return (
                        <View key={l.id} accessible accessibilityLabel={`${l.name}${l.seats != null ? `, ${l.in_use ?? 0} of ${l.seats} in use` : ""}`}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}><Txt v="heading" style={{ flex: 1, fontSize: 15.5 }}>{l.name}</Txt>{l.seats != null && <Txt v="small">{l.in_use ?? 0} of {l.seats} in use</Txt>}</View>
                          {l.seats != null && <View style={{ height: 8, borderRadius: 4, backgroundColor: c.ice, marginTop: 6, overflow: "hidden" }}><View style={{ height: "100%", borderRadius: 4, width: `${pct}%`, backgroundColor: pct >= 95 ? c.warning : c.navy }} /></View>}
                          {(l.renews_at || l.note) && <Txt v="small" style={{ marginTop: 4, fontSize: 12.5 }}>{[l.renews_at ? `Renews ${date(l.renews_at)}` : null, l.note].filter(Boolean).join(" · ")}</Txt>}
                        </View>
                      );
                    })}
                  </Card>
                ))}
              </View>
            );
          }}
        </Load>
      </Page>
    </View>
  );
}
