// Who is signed in, the app lock (Face ID or fingerprint), and sign-out.
import { focusManager, QueryClient, useQueryClient } from "@tanstack/react-query";
import * as LocalAuthentication from "expo-local-authentication";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { ApiError, clearTokens, del, dropAccessToken, get, hasRefreshToken, post, refresh, saveTokens, setSignedOutHandler, type Me, type SignIn } from "./api";
import { setTimeZone } from "./format";
import { store } from "./storage";
import { setSampleOrg } from "./sample";

export const queryClient = new QueryClient({
  defaultOptions: {
    // "always": a read is tried even when the phone says it is offline, so the screen gets a clear
    // answer (saved information, or "No connection" with Try again) instead of waiting without end.
    queries: { staleTime: 15_000, networkMode: "always", refetchOnReconnect: true, retry: (count, error) => !(error instanceof ApiError && (error.status >= 400 || error.offline)) && count < 1 },
    mutations: { retry: false, networkMode: "always" },
  },
});

const LOCK_AFTER_MS = 5 * 60_000;            // lock again after 5 minutes in the background
const BIOMETRIC_KEY = "pref:biometric";      // "on" | "off" | missing (not asked yet)
type Status = "loading" | "signed_out" | "locked" | "ready";

type Session = {
  status: Status;
  me: Me | null;
  offline: boolean;                          // signed in, but working from saved information
  can: (cap: string) => boolean;
  feature: (name: string) => boolean;
  biometric: "on" | "off" | "unset";
  biometricLabel: string;                    // "Face ID", "Touch ID", "fingerprint" or "" when the phone has none
  completeSignIn: (result: SignIn) => Promise<Me>;
  setBiometric: (on: boolean) => Promise<boolean>;
  unlock: () => Promise<boolean>;
  reloadMe: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Session | null>(null);

async function biometricKind(): Promise<string> {
  if (Platform.OS === "web") return "";
  try {
    if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return "";
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) return Platform.OS === "ios" ? "Face ID" : "face unlock";
    if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) return Platform.OS === "ios" ? "Touch ID" : "fingerprint";
    return "device unlock";
  } catch { return ""; }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [offline, setOffline] = useState(false);
  const [biometric, setBio] = useState<"on" | "off" | "unset">("unset");
  const [biometricLabel, setLabel] = useState("");
  const leftAt = useRef<number | null>(null);

  const applyMe = useCallback((data: Me | null) => { setMe(data); setTimeZone(data?.org?.time_zone); setSampleOrg(!!data?.org?.is_demo); }, []);

  const loadMe = useCallback(async (): Promise<Me | null> => {
    try {
      const data = await get<Me>("/me");
      await store.set("cache:me", data);
      applyMe(data); setOffline(false);
      return data;
    } catch (e) {
      if (e instanceof ApiError && e.offline) {
        const saved = await store.get<Me>("cache:me");
        if (saved) { applyMe(saved); setOffline(true); return saved; }
      }
      throw e;
    }
  }, [applyMe]);

  const enter = useCallback(async () => {
    try { await loadMe(); setStatus("ready"); }
    catch (e) { if (e instanceof ApiError && e.status === 401) { await clearTokens(); setStatus("signed_out"); } else setStatus((await hasRefreshToken()) ? "ready" : "signed_out"); }
  }, [loadMe]);

  const signedOut = useCallback(async () => {
    await clearTokens(); await store.clearUserData(); qc.clear(); applyMe(null); setStatus("signed_out");
  }, [qc, applyMe]);

  // Start: is there a session on this device, and is the lock on?
  useEffect(() => {
    setSignedOutHandler(() => { void signedOut(); });
    (async () => {
      const [label, pref, has] = await Promise.all([biometricKind(), store.get<string>(BIOMETRIC_KEY), hasRefreshToken()]);
      setLabel(label);
      const mode = pref === "on" && label ? "on" : pref === "off" || pref === "on" ? "off" : "unset";
      setBio(mode);
      if (!has) { setStatus("signed_out"); return; }
      if (mode === "on") { setStatus("locked"); return; }
      await refresh();
      await enter();
    })();
  }, [enter, signedOut]);

  // Lock again after 5 minutes in the background.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" || state === "inactive") { if (Platform.OS !== "web") focusManager.setFocused(false); leftAt.current ??= Date.now(); return; }
      if (state === "active") {
        if (Platform.OS !== "web") focusManager.setFocused(true);         // lists refresh when the app comes back to the front
        const away = leftAt.current ? Date.now() - leftAt.current : 0;
        leftAt.current = null;
        if (away > LOCK_AFTER_MS && biometric === "on" && status === "ready") { dropAccessToken(); setStatus("locked"); }
        else if (status === "ready") void loadMe().catch(() => {});
      }
    });
    return () => sub.remove();
  }, [biometric, status, loadMe]);

  const unlock = useCallback(async () => {
    if (Platform.OS !== "web") {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: "Open the client app", cancelLabel: "Cancel", disableDeviceFallback: false });
      if (!result.success) return false;
    }
    await refresh();
    await enter();
    return true;
  }, [enter]);

  const completeSignIn = useCallback(async (result: SignIn) => {
    const previous = await store.get<Me>("cache:me");
    await saveTokens(result);
    const data = await get<Me>("/me");
    if (previous && previous.user.id !== data.user.id) { await store.clearUserData(); qc.clear(); }   // another person on this phone
    await store.set("cache:me", data);
    applyMe(data); setOffline(false); setStatus("ready");
    return data;
  }, [applyMe, qc]);

  const setBiometric = useCallback(async (on: boolean) => {
    if (on) {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: `Turn on ${biometricLabel || "the app lock"}`, disableDeviceFallback: false });
      if (!result.success) return false;
    }
    await store.set(BIOMETRIC_KEY, on ? "on" : "off");
    setBio(on ? "on" : "off");
    return true;
  }, [biometricLabel]);

  const signOut = useCallback(async () => {
    try { await del("/me/push-token"); } catch { /* the server removes it with the session anyway */ }
    try { await post("/auth/sign-out"); } catch { /* already signed out, or offline */ }
    await signedOut();
  }, [signedOut]);

  const value = useMemo<Session>(() => ({
    status, me, offline, biometric, biometricLabel, completeSignIn, setBiometric, unlock, signOut,
    can: (cap) => !!me?.caps.includes(cap),
    feature: (name) => !!(me?.org?.features as Record<string, boolean> | undefined)?.[name],
    reloadMe: async () => { await loadMe().catch(() => {}); },
  }), [status, me, offline, biometric, biometricLabel, completeSignIn, setBiometric, unlock, signOut, loadMe]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const value = useContext(Ctx);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
