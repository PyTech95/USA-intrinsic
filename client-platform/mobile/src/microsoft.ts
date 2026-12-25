// Sign in with Microsoft 365: OpenID Connect, authorization code with PKCE, work accounts only.
// The app only carries the result to the API, which checks the ID token (signature, audience,
// issuer, expiry, nonce) and maps the tenant to an organization. Switched off until the
// app registration exists.
import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import { ApiError, deviceInfo, open, type SignIn } from "./api";

WebBrowser.maybeCompleteAuthSession();

export async function microsoftSignIn(ms: { client_id: string | null; authority: string }): Promise<SignIn | null> {
  if (!ms.client_id) return null;
  const { nonce } = await open<{ nonce: string }>("/auth/microsoft/nonce", {});
  const discovery = await AuthSession.fetchDiscoveryAsync(`${ms.authority.replace(/\/$/, "")}/v2.0`);
  const redirectUri = AuthSession.makeRedirectUri({ scheme: "intrinsicclientapp", path: "auth" });
  const request = new AuthSession.AuthRequest({ clientId: ms.client_id, scopes: ["openid", "profile", "email"], redirectUri, usePKCE: true, responseType: AuthSession.ResponseType.Code, prompt: AuthSession.Prompt.SelectAccount, extraParams: { nonce } });
  const result = await request.promptAsync(discovery);
  if (result.type !== "success" || !result.params.code) return null;                      // the person closed the window
  const tokens = await AuthSession.exchangeCodeAsync({ clientId: ms.client_id, code: result.params.code, redirectUri, extraParams: { code_verifier: request.codeVerifier ?? "" } }, discovery);
  if (!tokens.idToken) throw new ApiError(400, "microsoft_sign_in_failed", "Microsoft sign-in did not finish. Please try again.");
  return open<SignIn>("/auth/microsoft/sign-in", { id_token: tokens.idToken, nonce, device: await deviceInfo() });
}
