// Push notifications through Expo's push service. What appears on the lock screen is a general
// sentence written by the API ("Update on your request #24817"); details show after the app is open.
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance, AndroidNotificationVisibility } from "expo-notifications";
import { Platform } from "react-native";
import { post } from "./api";

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

/** Ask for permission (once) and tell the API this phone's push address. Quietly does nothing where push cannot work. */
export async function registerPush(ask: boolean): Promise<"on" | "off" | "unavailable"> {
  if (Platform.OS === "web" || !Device.isDevice) return "unavailable";
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "Updates", importance: AndroidImportance.HIGH, lightColor: "#00388e", lockscreenVisibility: AndroidNotificationVisibility.PRIVATE });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted" && ask) status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return "off";
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return "unavailable";            // push needs the project to be linked with "eas init"
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await post("/me/push-token", { token, platform: Platform.OS === "ios" ? "ios" : "android" });
    return "on";
  } catch {
    return "unavailable";
  }
}

/** Where a notification leads inside the app. The API sends the same paths the portal uses. */
export function appPath(link?: string | null): string | null {
  if (!link || !link.startsWith("/")) return null;
  if (link.startsWith("/staff")) return null;
  if (link.startsWith("/security/verify/")) return "/";       // the identity question opens by itself on any screen
  const known = [/^\/requests\/[\w-]+(\/chat)?$/, /^\/approvals$/, /^\/news\/(notices|events)\/[\w-]+$/, /^\/security\/advisories\/[\w-]+$/, /^\/documents$/, /^\/settings\/devices$/, /^\/requests$/, /^\/security$/, /^\/news$/];
  return known.some((re) => re.test(link)) ? link : "/";
}
