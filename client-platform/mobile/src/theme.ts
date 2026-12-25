// Brand tokens of the website, in one place so a dark theme can follow later.
import { Platform } from "react-native";

export const c = {
  navy: "#084c98", royal: "#00388e", midblue: "#1a5fa8", powder: "#c8d2de", ice: "#eef1f7", gold: "#f2a91c", amber: "#faaf6a",
  amberDark: "#cf8235", peach: "#fcd1a5", deepamber: "#d4883a", sage: "#90a999", midnight: "#1a1a2e", white: "#ffffff",
  sky: "#dbe9f9", mint: "#dcf1e7", success: "#1f9d6b", forest: "#15724d", warning: "#d4883a", umber: "#7a4a12",
  muted: "#566462", rose: "#fbe3e1", danger: "#c0392b", crimson: "#ad3024", line: "#e3e8f0", edge: "#7d8794",
  peachSoft: "#fde3c9", // peach at 60% on white: the "Sample data" strip, the same as the portal's
} as const;

export const font = {
  regular: "DMSans_400Regular", medium: "DMSans_500Medium", semibold: "DMSans_600SemiBold", bold: "DMSans_700Bold",
  display: "PlayfairDisplay_700Bold", displaySemi: "PlayfairDisplay_600SemiBold", mono: "DMMono_500Medium",
} as const;

export const radius = { card: 14, button: 10, chip: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;
export const TOUCH = 44;   // smallest touch target, in points

export const shadow = Platform.select({
  ios: { shadowColor: "#084c98", shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  android: { elevation: 3 },
  default: { boxShadow: "0 1px 2px rgba(8,76,152,0.06), 0 8px 24px -12px rgba(8,76,152,0.22)" } as object,
}) as object;
