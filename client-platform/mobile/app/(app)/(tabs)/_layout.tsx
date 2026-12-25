// Bottom tabs: Home, Requests, Security, News, More.
import { Tabs } from "expo-router";
import { Home, LifeBuoy, Menu, Newspaper, ShieldCheck } from "lucide-react-native";
import { useSaved } from "@/data";
import type { Home as HomeData } from "@/api";
import { t } from "@/strings";
import { c, font } from "@/theme";

export default function TabsLayout() {
  const home = useSaved<HomeData>(["home"], "/me/home");
  const waiting = home.data?.approvals_waiting?.length ?? 0;
  const unread = home.data?.unread_advisories ?? 0;
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: c.navy, tabBarInactiveTintColor: c.muted, tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 11.5 },
      tabBarStyle: { backgroundColor: c.white, borderTopColor: c.powder, height: 64, paddingTop: 6 }, tabBarBadgeStyle: { backgroundColor: c.danger, fontFamily: font.bold, fontSize: 11 },
    }}>
      <Tabs.Screen name="index" options={{ title: t.tabs.home, tabBarIcon: ({ color, size }) => <Home color={color} size={size} /> }} />
      <Tabs.Screen name="requests" options={{ title: t.tabs.requests, tabBarIcon: ({ color, size }) => <LifeBuoy color={color} size={size} /> }} />
      <Tabs.Screen name="security" options={{ title: t.tabs.security, tabBarBadge: unread || undefined, tabBarIcon: ({ color, size }) => <ShieldCheck color={color} size={size} /> }} />
      <Tabs.Screen name="news" options={{ title: t.tabs.news, tabBarIcon: ({ color, size }) => <Newspaper color={color} size={size} /> }} />
      <Tabs.Screen name="more" options={{ title: t.tabs.more, tabBarBadge: waiting || undefined, tabBarIcon: ({ color, size }) => <Menu color={color} size={size} /> }} />
    </Tabs>
  );
}
