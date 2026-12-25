// Who is signed in, what they may do, and the office chosen in the office switcher.
import { QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, get, post, rememberCsrf, safeStorage, setSignedOutHandler, type Me } from "./api";
import { setTimeZone } from "./format";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 1,
    },
    mutations: { retry: false },
  },
});

type Session = {
  me: Me | null;
  loading: boolean;
  error: ApiError | null;
  can: (cap: string) => boolean;
  feature: (name: string) => boolean;
  isStaff: boolean;
  office: string;                       // "" means all offices
  setOffice: (id: string) => void;
  reload: () => Promise<unknown>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Session | null>(null);
const OFFICE_KEY = "cp_office";

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [signedOut, setSignedOut] = useState(false);
  const [office, setOfficeState] = useState(() => safeStorage.get(OFFICE_KEY) ?? "");
  const q = useQuery({
    queryKey: ["me"],
    queryFn: () => get<Me>("/me"),
    enabled: !signedOut,
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    setSignedOutHandler(() => { setSignedOut(true); qc.setQueryData(["me"], null); });
  }, [qc]);

  const me = signedOut ? null : q.data ?? null;
  useEffect(() => { setTimeZone(me?.org?.time_zone); }, [me?.org?.time_zone]);
  // An office that no longer exists (or belongs to another account) is forgotten.
  useEffect(() => {
    if (me && office && !me.org?.locations?.some((l) => l.id === office)) { setOfficeState(""); safeStorage.remove(OFFICE_KEY); }
  }, [me, office]);

  const setOffice = useCallback((id: string) => {
    setOfficeState(id);
    if (id) safeStorage.set(OFFICE_KEY, id); else safeStorage.remove(OFFICE_KEY);
  }, []);
  const reload = useCallback(async () => { setSignedOut(false); return qc.fetchQuery({ queryKey: ["me"], queryFn: () => get<Me>("/me"), staleTime: 0 }); }, [qc]);
  const signOut = useCallback(async () => {
    try { await post("/auth/sign-out"); } catch { /* already signed out */ }
    rememberCsrf(null);
    qc.clear();
    setSignedOut(true);
  }, [qc]);

  const value = useMemo<Session>(() => ({
    me,
    loading: !signedOut && q.isPending,
    error: !signedOut && q.error instanceof ApiError && q.error.status !== 401 ? q.error : null,
    can: (cap) => !!me?.caps.includes(cap),
    feature: (name) => !!(me?.org?.features as Record<string, boolean> | undefined)?.[name],
    isStaff: me?.user.kind === "staff",
    office, setOffice, reload, signOut,
  }), [me, signedOut, q.isPending, q.error, office, setOffice, reload, signOut]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const value = useContext(Ctx);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
