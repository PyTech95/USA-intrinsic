// Documents: reports, policies, agreements; invoices and the roadmap when those are switched on.
import { CalendarDays, Download, FileText, FolderOpen, Receipt } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { openProtected } from "@/components/blocks";
import { Choices } from "@/components/forms";
import { Card, Chip, EmptyState, IconTile, Load, Page, Rise, Row, SampleBadge, say, Skeleton, Tap, TopBar, Txt } from "@/components/ui";
import type { DocumentItem } from "@/api";
import type { Invoice, Roadmap } from "@/content";
import { useSaved } from "@/data";
import { date, fileSize, money } from "@/format";
import { useSession } from "@/session";
import { c, font, space } from "@/theme";

export default function DocumentsScreen() {
  const { can, feature } = useSession();
  const tabs = [
    { value: "reports", label: "Reports", show: can("documents.reports") },
    { value: "policies", label: "Policies", show: can("documents.policies") },
    { value: "agreements", label: "Agreements", show: can("documents.agreements") },
    { value: "invoices", label: "Invoices", show: can("invoices.view") && feature("invoices") },
    { value: "roadmap", label: "Roadmap and budget", show: can("roadmap.view") && feature("roadmap") },
  ].filter((x) => x.show);
  const [tab, setTab] = useState(tabs[0]?.value ?? "reports");
  const isFolder = ["reports", "policies", "agreements"].includes(tab);
  const docs = useSaved<DocumentItem[]>(["documents", tab], "/documents", { category: tab }, { enabled: isFolder });
  const invoices = useSaved<{ items: Invoice[]; is_demo: boolean }>(["invoices"], "/invoices", undefined, { enabled: tab === "invoices" });
  const roadmap = useSaved<Roadmap>(["roadmap"], "/roadmap", undefined, { enabled: tab === "roadmap" });
  const [busy, setBusy] = useState<string | null>(null);
  const save = async (id: string, url: string, name: string) => { setBusy(id); try { await openProtected(url, name); } finally { setBusy(null); } };
  const saveIcon = (id: string) => <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.ice, alignItems: "center", justifyContent: "center", opacity: busy === id ? 0.4 : 1 }}><Download size={17} color={c.navy} /></View>;
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Documents" />
      <Page onRefresh={() => (isFolder ? docs.refetch() : tab === "invoices" ? invoices.refetch() : roadmap.refetch())} refreshing={docs.isRefetching}>
        <Txt v="small" style={{ marginBottom: space.md }}>Reports, policies and agreements for your organization. Every download is recorded.</Txt>
        {tabs.length > 1 && <View style={{ marginBottom: space.md }}><Choices scroll label="Folder" value={tab} onChange={setTab} options={tabs} /></View>}
        {isFolder && (
          <Load q={docs} empty={<Card><EmptyState icon={FolderOpen} title="Nothing here yet" text={tab === "reports" ? "Your monthly service report appears here at the start of each month." : "Documents your account manager adds appear here."} /></Card>}>
            {(items) => (
              <Card>
                {items.map((d, i) => (
                  <Tap key={d.id} onPress={() => void save(d.id, d.url, `${d.title}.pdf`)} disabled={busy === d.id} testID="document-row"
                    label={say(d.title, `${date(d.created_at)}${d.size ? ` · PDF, ${fileSize(d.size)}` : ""}${d.min_role === "executive" ? " · Executives only" : ""}`, "Open the document")}>
                    <Row last={i === items.length - 1} title={d.title} icon={<IconTile icon={FileText} size={38} bg={c.ice} />} right={saveIcon(d.id)}
                      subtitle={`${date(d.created_at)}${d.size ? ` · PDF, ${fileSize(d.size)}` : ""}${d.min_role === "executive" ? " · Executives only" : ""}`} />
                  </Tap>
                ))}
              </Card>
            )}
          </Load>
        )}
        {tab === "invoices" && (
          <Load q={invoices} isEmpty={(d) => d.items.length === 0} empty={<Card><EmptyState icon={Receipt} title="No invoices to show" /></Card>}>
            {(d) => (
              <View style={{ gap: 10 }}>
                {d.is_demo && <View style={{ alignSelf: "flex-start" }}><SampleBadge /></View>}
                <Card>
                  {d.items.map((inv, i) => {
                    const row = <Row last={i === d.items.length - 1} title={`Invoice ${inv.number}`} icon={<IconTile icon={Receipt} size={38} bg={c.ice} />}
                      subtitle={`${inv.period ?? date(inv.issued_at)}${inv.status !== "paid" && inv.due_at ? ` · Due ${date(inv.due_at)}` : ""}`}
                      right={<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Chip tone={inv.status === "paid" ? "green" : "amber"}>{inv.status_label}</Chip>{inv.has_file && saveIcon(inv.id)}</View>} />;
                    return inv.has_file ? <Tap key={inv.id} onPress={() => void save(inv.id, inv.url, `invoice-${inv.number}.pdf`)} disabled={busy === inv.id} label={say(`Invoice ${inv.number}`, `${inv.period ?? date(inv.issued_at)}${inv.status !== "paid" && inv.due_at ? ` · Due ${date(inv.due_at)}` : ""}`, inv.status_label, "Open the invoice")}>{row}</Tap> : <View key={inv.id}>{row}</View>;
                  })}
                </Card>
              </View>
            )}
          </Load>
        )}
        {tab === "roadmap" && (
          <Load q={roadmap} skeleton={<Skeleton h={260} r={14} />} isEmpty={(d) => d.quarters.length === 0} empty={<Card><EmptyState icon={CalendarDays} title="No roadmap yet" text="Your account manager adds the plan and the budget here." /></Card>}>
            {(d) => (
              <View style={{ gap: space.md }}>
                {d.quarters.map((qt, i) => (
                  <Rise key={qt.quarter} i={i}><Card style={{ padding: space.lg, gap: 10 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Txt v="title" style={{ flex: 1, fontSize: 19 }}>{qt.quarter.replace("-", " ")}</Txt>
                      {d.is_demo && <SampleBadge />}
                      <Txt style={{ fontFamily: font.display, fontSize: 18, color: c.navy }}>{money(qt.total)}</Txt>
                    </View>
                    {qt.items.map((it) => (
                      <View key={it.id} style={{ backgroundColor: c.ice, borderRadius: 12, padding: 12, gap: 4 }}>
                        <View style={{ flexDirection: "row", gap: 10 }}><Txt v="heading" style={{ flex: 1, fontSize: 15.5 }}>{it.title}</Txt><Txt v="label">{money(it.estimated_cost)}</Txt></View>
                        {!!it.description && <Txt v="small">{it.description}</Txt>}
                        <View style={{ alignSelf: "flex-start", marginTop: 2 }}><Chip tone={it.status === "done" ? "green" : it.status === "approved" ? "blue" : "grey"}>{it.status === "done" ? "Done" : it.status === "approved" ? "Approved" : "Planned"}</Chip></View>
                      </View>
                    ))}
                    <Txt v="small" style={{ fontSize: 12.5 }}>Costs are estimates for planning.</Txt>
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
