// Security: status (next release), advisories, the report button, and lessons (next release).
import { useRouter } from "expo-router";
import { ChevronRight, GraduationCap, HardDriveDownload, MailWarning, ShieldCheck, Users } from "lucide-react-native";
import type { ComponentType } from "react";
import { View } from "react-native";
import { ScoreRing } from "@/components/blocks";
import { Button, Card, Chip, EmptyState, Hero, ListSkeleton, Load, Page, Rise, SampleBadge, SectionTitle, Skeleton, Tap, Txt } from "@/components/ui";
import type { Advisory } from "@/api";
import { SEVERITY, type Lessons, type SecurityStatus } from "@/content";
import { useSaved } from "@/data";
import { date, dateTime, smart } from "@/format";
import { useSession } from "@/session";
import { t } from "@/strings";
import { c, font, space } from "@/theme";

function Fact({ icon: Icon, value, label, good = true }: { icon: ComponentType<{ size?: number; color?: string }>; value: string; label: string; good?: boolean }) {
  return (
    <View accessible accessibilityLabel={`${value} ${label}`} style={{ flex: 1, backgroundColor: c.ice, borderRadius: 12, padding: 10, gap: 2 }}>
      <Icon size={17} color={good ? c.success : c.danger} />
      <Txt maxFontSizeMultiplier={1.4} style={{ fontFamily: font.display, fontSize: 17, lineHeight: 22, color: c.navy }}>{value}</Txt>
      <Txt v="small" maxFontSizeMultiplier={1.4} style={{ fontSize: 11.5, lineHeight: 15 }}>{label}</Txt>
    </View>
  );
}

export default function SecurityTab() {
  const router = useRouter();
  const { feature, can } = useSession();
  const showStatus = feature("security_score") || feature("backup_status");
  const advisories = useSaved<Advisory[]>(["advisories"], "/advisories");
  const status = useSaved<SecurityStatus>(["security-status"], "/security-status", undefined, { enabled: showStatus });
  const lessons = useSaved<Lessons>(["lessons"], "/lessons", undefined, { enabled: feature("lessons") });
  const s = status.data;
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <Page header={<Hero title="Security" subtitle="Advisories from your service desk, and a quick way to check an email." />} refreshing={advisories.isRefetching}
        onRefresh={() => Promise.all([advisories.refetch(), showStatus ? status.refetch() : null, feature("lessons") ? lessons.refetch() : null])}>
        {showStatus && (s ? (
          <Rise><Card style={{ padding: space.lg, gap: 12, marginBottom: space.md }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              {feature("security_score") && s.score != null && <ScoreRing score={s.score} size={118} />}
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", alignItems: "center" }}><Txt v="eyebrow">Security status</Txt>{s.is_demo && <SampleBadge />}</View>
                {!!s.label && <Txt v="title">{s.label}</Txt>}
                {!!s.action && <Txt v="small">{s.action}</Txt>}
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {s.mfa_users != null && s.total_users != null && <Fact icon={Users} value={`${s.mfa_users} of ${s.total_users}`} label="users with multi-factor sign-in" />}
              {feature("backup_status") && s.devices_up_to_date_percent != null && <Fact icon={ShieldCheck} value={`${s.devices_up_to_date_percent}%`} label="of devices up to date" />}
              {feature("backup_status") && !!s.last_backup_test_at && <Fact icon={HardDriveDownload} value={s.last_backup_test_passed ? "Passed" : "Did not pass"} label={`last backup test, ${date(s.last_backup_test_at)}`} good={!!s.last_backup_test_passed} />}
            </View>
            {!!s.updated_at && <Txt v="small" style={{ fontSize: 12 }}>Updated {dateTime(s.updated_at)}</Txt>}
          </Card></Rise>
        ) : status.isPending ? <Skeleton h={170} r={14} style={{ marginBottom: space.md }} /> : null)}

        <Rise i={1}><View style={{ backgroundColor: c.rose, borderRadius: 14, padding: space.lg, gap: 6 }}>
          <MailWarning size={26} color={c.danger} />
          <Txt v="title" color={c.midnight} style={{ fontSize: 19 }}>Not sure about an email?</Txt>
          <Txt color={c.midnight}>Do not click, do not reply. Tell us and we check it for you.</Txt>
          <Button title={t.reportSuspiciousEmail} kind="danger" onPress={() => router.push("/security/report")} style={{ marginTop: 8 }} testID="report-email" />
        </View></Rise>

        {feature("lessons") && lessons.data && (
          <Rise i={2}><Card onPress={() => router.push("/security/lessons")} hint="Opens the lessons" style={{ marginTop: space.md, padding: space.lg, flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: c.sky, alignItems: "center", justifyContent: "center" }}><GraduationCap size={21} color={c.navy} /></View>
            <View style={{ flex: 1 }}><Txt v="heading">Security lessons</Txt><Txt v="small">Three minutes each</Txt></View>
            {lessons.data.due > 0 ? <Chip tone="amber">{`${lessons.data.due} to do`}</Chip> : <Chip tone="green">All done</Chip>}
            <ChevronRight size={18} color={c.powder} />
          </Card></Rise>
        )}

        <SectionTitle>Advisories</SectionTitle>
        <Load q={advisories} skeleton={<ListSkeleton rows={3} />} empty={<Card><EmptyState icon={ShieldCheck} title="No advisories right now" text="When there is something you should know, such as a wave of fake emails, it appears here." /></Card>}>
          {(items) => (
            <View style={{ gap: space.md }}>
              {items.map((a, i) => (
                <Rise key={a.id} i={Math.min(i, 6)}><Tap onPress={() => router.push(`/security/advisories/${a.id}`)} hint="Opens the advisory"
                  style={{ backgroundColor: c.white, borderRadius: 14, borderWidth: 1, borderColor: c.line, padding: space.lg, gap: 5, borderLeftWidth: 4, borderLeftColor: a.severity === "urgent" ? c.danger : a.severity === "important" ? c.warning : c.navy }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}><Chip tone={SEVERITY[a.severity].tone}>{SEVERITY[a.severity].label}</Chip>{!a.read && <Chip tone="navy">New</Chip>}<Txt v="small">{smart(a.publish_at)}</Txt></View>
                  <Txt v="title" style={{ fontSize: 17.5, lineHeight: 23 }}>{a.title}</Txt>
                  {!!a.summary && <Txt v="small" numberOfLines={3}>{a.summary}</Txt>}
                  {can("advisory.read_counts") && a.audience_count != null && <Txt v="small" style={{ fontSize: 12.5 }}>Read by {a.read_count ?? 0} of {a.audience_count} people in your organization</Txt>}
                </Tap></Rise>
              ))}
            </View>
          )}
        </Load>
      </Page>
    </View>
  );
}
