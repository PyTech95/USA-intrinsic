// The app's connection to the API: where tokens live, how an expired token is renewed, and what "offline" means.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { ApiError, clearTokens, get, post, saveTokens, setSignedOutHandler, type SignIn } from "@/api";

const answer = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;
const signedIn = (access: string, refresh: string) => ({ status: "signed_in", access_token: access, refresh_token: refresh }) as SignIn;
const calls = () => (global.fetch as jest.Mock).mock.calls as [string, { method: string; headers: Record<string, string>; body?: string }][];

beforeEach(async () => { await clearTokens(); await AsyncStorage.clear(); setSignedOutHandler(() => {}); });

it("sends the access token in the Authorization header", async () => {
  await saveTokens(signedIn("access-1", "refresh-1"));
  global.fetch = jest.fn(async () => answer(200, { fine: true }));
  expect(await get("/me", { limit: 5 })).toEqual({ fine: true });
  const [url, init] = calls()[0];
  expect(url).toMatch(/\/api\/v1\/me\?limit=5$/);
  expect(init.headers.Authorization).toBe("Bearer access-1");
});

it("keeps the refresh token in the phone's secure store and nowhere else", async () => {
  await saveTokens(signedIn("access-1", "refresh-1"));
  expect(await SecureStore.getItemAsync("cp_refresh_token")).toBe("refresh-1");
  const everything = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  expect(JSON.stringify(everything)).not.toContain("refresh-1");
  expect(JSON.stringify(everything)).not.toContain("access-1");
});

it("renews an expired access token once, also when two calls fail at the same moment", async () => {
  await saveTokens(signedIn("old", "refresh-1"));
  let renewals = 0;
  global.fetch = jest.fn(async (url: string, init: { headers: Record<string, string> }) => {
    if (String(url).endsWith("/auth/refresh")) { renewals += 1; return answer(200, signedIn("new", "refresh-2")); }
    return init.headers.Authorization === "Bearer new" ? answer(200, { fine: true }) : answer(401, { detail: "Please sign in again.", code: "not_signed_in" });
  }) as unknown as typeof fetch;
  const results = await Promise.all([get("/tickets"), get("/me/home")]);
  expect(results).toEqual([{ fine: true }, { fine: true }]);
  expect(renewals).toBe(1);                                             // each refresh token works only once
  expect(await SecureStore.getItemAsync("cp_refresh_token")).toBe("refresh-2");
});

it("signs the person out when the session cannot be renewed", async () => {
  await saveTokens(signedIn("old", "refresh-1"));
  const signedOut = jest.fn();
  setSignedOutHandler(signedOut);
  global.fetch = jest.fn(async () => answer(401, { detail: "Please sign in again.", code: "not_signed_in" })) as unknown as typeof fetch;
  await expect(get("/me")).rejects.toMatchObject({ status: 401 });
  expect(signedOut).toHaveBeenCalled();
  expect(await SecureStore.getItemAsync("cp_refresh_token")).toBeNull();
});

it("calls a lost connection 'offline', retries a read once and never repeats a write", async () => {
  await saveTokens(signedIn("access-1", "refresh-1"));
  global.fetch = jest.fn(async () => { throw new TypeError("Network request failed"); }) as unknown as typeof fetch;
  const read = await get("/tickets").catch((e) => e);
  expect(read).toBeInstanceOf(ApiError);
  expect((read as ApiError).offline).toBe(true);
  expect(calls()).toHaveLength(2);
  (global.fetch as jest.Mock).mockClear();
  const write = await post("/tickets", { description: "x" }).catch((e) => e);
  expect((write as ApiError).offline).toBe(true);
  expect(calls()).toHaveLength(1);                                      // a request is never sent twice by the app itself
});

it("passes on the sentence the API wrote for the person", async () => {
  await saveTokens(signedIn("access-1", "refresh-1"));
  global.fetch = jest.fn(async () => answer(422, { detail: "Please describe the problem in a few words.", code: "invalid_input" })) as unknown as typeof fetch;
  await expect(post("/tickets", {})).rejects.toMatchObject({ status: 422, code: "invalid_input", message: "Please describe the problem in a few words." });
});
