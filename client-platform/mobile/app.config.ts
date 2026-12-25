import type { ConfigContext, ExpoConfig } from "expo/config";

// Two builds from one codebase (build brief, section 21):
//  - demo: goes out through PyTech Digital's developer accounts, talks to the demo server.
//  - production: belongs under Intrinsic Technology Group's own developer accounts. The
//    production identifier cannot be changed after the first store release: confirm it first.
const variant = process.env.APP_VARIANT === "production" ? "production" : "demo";
const ids = { demo: "com.pytechdigital.intrinsicdemo", production: process.env.APP_IDENTIFIER ?? "com.intrinsicamerica.clientapp" };
const portalHost = process.env.EXPO_PUBLIC_PORTAL_HOST ?? "";      // for universal links, once the portal has its domain
// Browser preview only: the folder it is served from when it shares an address with the portal,
// for example "/app" on a review demo (deploy/render). Empty = served from the top of its own address.
const webBase = (process.env.APP_WEB_BASE ?? "").replace(/\/+$/, "");

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "Intrinsic Technology Group",
  slug: "intrinsic-technology-group-client",
  owner: process.env.EXPO_OWNER,
  version: "1.0.0",
  orientation: "portrait",
  scheme: "intrinsicclientapp",
  userInterfaceStyle: "light",                                      // light theme only at launch
  icon: "./assets/icon.png",
  ios: {
    bundleIdentifier: ids[variant],
    supportsTablet: false,                                          // iPhone at launch; an iPad shows the iPhone layout
    associatedDomains: portalHost ? [`applinks:${portalHost}`] : undefined,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,                         // standard HTTPS encryption only
      NSFaceIDUsageDescription: "Use Face ID to open the app quickly and keep your requests private.",
      NSCameraUsageDescription: "Take a photo or a short video of the problem to add to your request.",
      NSPhotoLibraryUsageDescription: "Choose a photo or a video of the problem to add to your request.",
      NSMicrophoneUsageDescription: "Record a voice note or a video with sound for your request.",
    },
  },
  android: {
    package: ids[variant],
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#00388e" },
    allowBackup: false,                                             // tokens and saved data never go into device backups
    permissions: ["CAMERA", "RECORD_AUDIO", "USE_BIOMETRIC", "USE_FINGERPRINT", "POST_NOTIFICATIONS"],
    blockedPermissions: ["android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION", "android.permission.READ_CONTACTS", "android.permission.SYSTEM_ALERT_WINDOW"],
    intentFilters: portalHost ? [{ action: "VIEW", autoVerify: true, data: [{ scheme: "https", host: portalHost }], category: ["BROWSABLE", "DEFAULT"] }] : undefined,
  },
  web: { bundler: "metro", output: "single", favicon: "./assets/favicon.png" },   // browser preview, never a product of its own
  experiments: webBase ? { baseUrl: webBase } : undefined,
  plugins: [
    // In the browser preview every screen would otherwise be loaded separately on first use, which shows an empty
    // screen for a moment. The phone app never does that (one bundle), so the preview is built the same way.
    ["expo-router", { asyncRoutes: { web: false } }],
    "expo-secure-store",
    "expo-font",
    "expo-web-browser",
    ["expo-splash-screen", { image: "./assets/splash-logo.png", imageWidth: 220, resizeMode: "contain", backgroundColor: "#ffffff" }],
    ["expo-local-authentication", { faceIDPermission: "Use Face ID to open the app quickly and keep your requests private." }],
    ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#00388e" }],
    ["expo-image-picker", { photosPermission: "Choose a photo or a video of the problem to add to your request.", cameraPermission: "Take a photo or a short video of the problem to add to your request.", microphonePermission: "Record a video with sound for your request." }],
    ["expo-audio", { microphonePermission: "Record a voice note for your request." }],
  ],
  extra: {
    variant,
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "",
    websiteUrl: process.env.EXPO_PUBLIC_WEBSITE_URL ?? "https://intrinsicamerica.com",
    eas: { projectId: process.env.EAS_PROJECT_ID },
  },
});
