// Approvals: a manager or executive says yes or no, once. Everyone else sees what they asked for.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { CheckSquare } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { ApprovalCard } from "@/components/blocks";
import { Sheet } from "@/components/forms";
import { Button, Card, EmptyState, fail, Field, Input, Load, Page, Rise, Segments, Tap, toast, TopBar, Txt } from "@/components/ui";
import { post, type Approval, type Page as Paged } from "@/api";
import { usePoll, useSaved } from "@/data";
import { date } from "@/format";
import { Problem } from "@/screens/request-forms";
import { useSession } from "@/session";
import { t } from "@/strings";
import { c, space } from "@/theme";

const LABELS: Record<string, string> = {
  job_title: "Job title", department: "Department", start_date: "Start date", manager_name: "Manager", device_needed: "Device needed", licenses: "Licenses",
  access_needed: "Access needed", notes: "Notes", last_day: "Last day", last_time: "Time", forward_email_to: "Forward email to", device_return: "Device return", details: "Details",
};
function rows(a: Approval): [string, string][] {
  const p = (a.payload ?? {}) as Record<string, unknown>;
  return Object.entries(LABELS).flatMap(([key, label]) => {
    const raw = p[key];
    const value = Array.isArray(raw) ? raw.join(", ") : typeof raw === "string" ? raw : "";
    return value ? [[label, /^\d{4}-\d{2}-\d{2}$/.test(value) ? date(value + "T12:00:00Z") : value] as [string, string]] : [];
  });
}

export default function ApprovalsScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { can } = useSession();
  const [tab, setTab] = useState<"waiting" | "decided">("waiting");
  const poll = usePoll(20_000);
  const q = useSaved<Paged<Approval>>(["approvals", tab], "/approvals", { status: tab, limit: 50 }, { refetchInterval: poll });
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Approval | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<unknown>(null);
  const decide = async (a: Approval, approve: boolean) => {
    setBusy(a.id); setError(null);
    try {
      await post(`/approvals/${a.id}/decide`, { approve, comment: approve ? null : comment.trim() || null });
      toast(approve ? "Approved. The service desk can start now." : "Declined. The requester has been told.", approve ? "ok" : "info");
      setDeclining(null); setComment("");
    } catch (e) { if (approve) fail(e); else setError(e); }
    finally { setBusy(null); for (const key of ["approvals", "home", "tickets"]) void qc.invalidateQueries({ queryKey: [key] }); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Approvals" />
      <Page onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
        <Txt v="small" style={{ marginBottom: space.md }}>{can("approval.decide") ? "Requests that need a yes or a no before the service desk starts. Each decision is final and is recorded." : "What you asked for, and what your manager decided."}</Txt>
        <View style={{ marginBottom: space.md }}><Segments label="Approvals" value={tab} onChange={setTab} options={[{ value: "waiting", label: "Waiting" }, { value: "decided", label: "Decided" }]} /></View>
        <Load q={q} isEmpty={(d) => d.items.length === 0}
          empty={<Card><EmptyState icon={CheckSquare} title={tab === "waiting" ? "Nothing is waiting" : "No decisions yet"} text={tab === "waiting" ? "When someone asks for software, equipment, access, a new employee or a leaver, it appears here." : "Approved and declined requests are listed here."} /></Card>}>
          {(d) => (
            <View style={{ gap: space.md }}>
              {d.items.map((a, i) => (
                <Rise key={a.id} i={Math.min(i, 6)}>
                  <ApprovalCard approval={a} busy={busy === a.id} onApprove={() => void decide(a, true)} onDecline={() => { setError(null); setComment(""); setDeclining(a); }}
                    details={(rows(a).length > 0 || !!a.ticket_id) && (
                      <View style={{ backgroundColor: c.ice, borderRadius: 12, padding: 12, gap: 3 }}>
                        {rows(a).map(([label, value]) => <Txt key={label} v="small"><Txt v="small" color={c.muted}>{label}: </Txt><Txt v="label">{value}</Txt></Txt>)}
                        {!!a.ticket_id && <Tap role="link" label={`Open request ${a.ticket_number ?? ""}`} onPress={() => router.push(`/requests/${a.ticket_id}`)} style={{ minHeight: 36, justifyContent: "center" }}><Txt v="label" color={c.navy} style={{ textDecorationLine: "underline" }}>Open request #{a.ticket_number}</Txt></Tap>}
                      </View>
                    )} />
                </Rise>
              ))}
            </View>
          )}
        </Load>
      </Page>
      <Sheet open={!!declining} onClose={() => setDeclining(null)} title={`${t.decline} this request?`} text="The decision is final. The person who asked is told right away.">
        <Field label="Reason" optional hint="The requester sees this note."><Input value={comment} onChangeText={setComment} multiline maxLength={500} accessibilityLabel="Reason" testID="decline-reason" style={{ minHeight: 80, textAlignVertical: "top", paddingTop: 12 }} /></Field>
        <Problem error={error} />
        <Button title={t.decline} kind="danger" loading={!!declining && busy === declining.id} onPress={() => declining && void decide(declining, false)} testID="confirm-decline" />
        <Button title={t.cancel} kind="outline" onPress={() => setDeclining(null)} />
      </Sheet>
    </View>
  );
}
