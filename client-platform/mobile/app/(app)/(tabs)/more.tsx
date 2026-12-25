// More: everything that is not one of the four main tabs.
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { BarChart3, BellRing, BookOpen, Briefcase, CheckSquare, FileLock2, FileText, FolderOpen, Info, Laptop, LogOut, MessageCircleQuestion, MonitorSmartphone, UserCog, UserPlus, Users } from "lucide-react-native";
import { useState, type ComponentType } from "react";
import { View } from "react-native";
import { Avatar, Button, Card, Chip, Hero, IconTile, Page, Rise, Row, say, Txt } from "@/components/ui";
import { WEBSITE } from "@/api";
import { useSaved } from "@/data";
import type { Home } from "@/api";
import { useSession } from "@/session";
import { t } from "@/strings";
import { c, font, space } from "@/theme";

type Item = { title: string; subtitle?: string; icon: ComponentType<{ size?: number; color?: string }>; to?: string; url?: string; show?: boolean; badge?: number; next?: boolean; testID?: string };

export default function MoreTab() {
  const router = useRouter();
  const { me, can, feature, signOut } = useSession();
  const home = useSaved<Home>(["home"], "/me/home");
  const [leaving, setLeaving] = useState(false);
  const waiting = home.data?.approvals_waiting?.length ?? me?.approvals_waiting ?? 0;
  const groups: { title: string; items: Item[] }[] = [
    { title: "Your organization", items: [
      { title: "Approvals", subtitle: can("approval.decide") ? "Say yes or no to requests" : "What you asked for, and the answer", icon: CheckSquare, to: "/approvals", badge: waiting },
      { title: "Overview", subtitle: "Numbers and the monthly service report", icon: BarChart3, to: "/overview", show: can("dashboard.view") },
      { title: "New employee or leaver", subtitle: "Accounts and devices, ready on the right day", icon: UserPlus, to: "/requests/new?type=new-employee", show: can("onboarding.request") },
      { title: "Devices and licenses", subtitle: "Warranties and what to replace", icon: Laptop, to: "/devices", show: can("assets.view") && feature("assets") },
      { title: "Documents", subtitle: "Reports, policies and agreements", icon: FolderOpen, to: "/documents", show: can("documents.reports") },
      { title: "Need something new?", subtitle: "A service, a quote, or a call with your account manager", icon: Briefcase, to: "/services", show: can("catalog.request") },
      { title: "Users", subtitle: "Invite people and set their role", icon: Users, to: "/users", show: can("users.manage") },
    ] },
    { title: "Help", items: [
      { title: "Knowledge base", subtitle: "Short guides for common questions", icon: BookOpen, to: "/kb" },
      { title: "Ask a question", subtitle: "Answers from the guides of your organization", icon: MessageCircleQuestion, to: "/ask", show: feature("assistant") },
    ] },
    { title: "Your account", items: [
      { title: "Profile", subtitle: me?.user.email, icon: UserCog, to: "/settings/profile" },
      { title: "Notifications", subtitle: "Choose what you hear about", icon: BellRing, to: "/settings/notifications" },
      { title: "Devices signed in", subtitle: "Sign out a phone or a browser", icon: MonitorSmartphone, to: "/settings/devices" },
    ] },
    { title: "About", items: [
      { title: "Privacy", icon: FileLock2, url: `${WEBSITE}/privacy-policy` },
      { title: "Terms", icon: FileText, url: `${WEBSITE}/terms-of-service` },
      { title: "About", icon: Info, to: "/about" },
    ] },
  ];
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <Page header={
        <Hero>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 16 }}>
            <Avatar name={me?.user.name} size={54} tone="amber" />
            <View style={{ flex: 1 }}>
              <Txt accessibilityRole="header" numberOfLines={1} style={{ fontFamily: font.display, fontSize: 22, lineHeight: 28, color: c.white }}>{me?.user.name}</Txt>
              <Txt color="rgba(255,255,255,0.85)" numberOfLines={1} style={{ fontSize: 14 }}>{[me?.user.role_label, me?.org?.name].filter(Boolean).join(" · ")}</Txt>
            </View>
          </View>
        </Hero>
      }>
        {groups.map((g, gi) => {
          const items = g.items.filter((i) => i.show !== false);
          if (!items.length) return null;
          return (
            <Rise key={g.title} i={gi} style={{ marginBottom: space.lg }}>
              <Txt v="eyebrow" accessibilityRole="header" style={{ marginBottom: 8, marginLeft: 4 }}>{g.title}</Txt>
              <Card>
                {items.map((item, i) => (
                  <Row key={item.title} last={i === items.length - 1} title={item.title} subtitle={item.subtitle} icon={<IconTile icon={item.icon} size={38} />}
                    more={say(item.badge ? `${item.badge} waiting` : null, item.url ? "Opens on our website" : null)}
                    right={item.badge ? <Chip tone="red">{String(item.badge)}</Chip> : undefined}
                    onPress={() => (item.url ? void WebBrowser.openBrowserAsync(item.url) : router.push(item.to as never))} />
                ))}
              </Card>
            </Rise>
          );
        })}
        <Button title={t.signOut} kind="outline" icon={LogOut} loading={leaving} onPress={() => { setLeaving(true); void signOut().finally(() => setLeaving(false)); }} testID="sign-out" />
      </Page>
    </View>
  );
}
