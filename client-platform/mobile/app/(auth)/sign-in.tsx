// Sign in with an email code, then the authenticator app. One step per screen. No passwords.
import { useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowLeft, Copy, KeyRound, Mail, ShieldCheck, Smartphone } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, View } from "react-native";
import Animated, { FadeInRight, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Chip, Field, Input, say, Tap, toast, Txt } from "@/components/ui";
import { ApiError, deviceInfo, open, type SignIn } from "@/api";
import { useSession } from "@/session";
import { store } from "@/storage";
import { c, font, radius, shadow, TOUCH } from "@/theme";
import type { SignInOptions } from "./index";

type Step = { name: "email" } | { name: "code"; email: string } | { name: "totp"; challenge: string } | { name: "setup"; challenge: string };

export default function SignInScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const reduce = useReducedMotion();
  const { completeSignIn } = useSession();
  const [step, setStep] = useState<Step>({ name: "email" });
  const options = useQuery({ queryKey: ["sign-in-options"], queryFn: () => open<SignInOptions>("/auth/options"), staleTime: 5 * 60_000, retry: 1 });

  const finish = async (result: SignIn) => {
    if (result.status === "totp_required") return setStep({ name: "totp", challenge: result.challenge_token! });
    if (result.status === "totp_setup") return setStep({ name: "setup", challenge: result.challenge_token! });
    await completeSignIn(result);          // the signed-in screens take over from here
  };
  const back = () => (step.name === "email" ? router.back() : setStep({ name: "email" }));

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.ice }}>
      <StatusBar style="dark" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 24, paddingHorizontal: 20 }}>
        <Tap label={step.name === "email" ? "Back" : "Start again"} onPress={back} style={{ width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center", marginLeft: -8 }}><ArrowLeft size={22} color={c.navy} /></Tap>
        <Animated.View key={step.name} entering={reduce ? undefined : FadeInRight.duration(260)} style={[{ backgroundColor: c.white, borderRadius: 20, padding: 22, marginTop: 10, borderWidth: 1, borderColor: c.line }, shadow]}>
          {step.name === "email" && <EmailStep options={options.data} onSent={(email) => setStep({ name: "code", email })} />}
          {step.name === "code" && <CodeStep email={step.email} demo={!!options.data?.demo_mode} onDone={finish} />}
          {step.name === "totp" && <TotpStep challenge={step.challenge} onDone={finish} />}
          {step.name === "setup" && <SetupStep challenge={step.challenge} onDone={finish} />}
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Heading({ icon: Icon, title, children }: { icon: typeof Mail; title: string; children: ReactNode }) {
  return (
    <View style={{ marginBottom: 18 }}>
      <View style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: c.sky, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Icon size={24} color={c.navy} /></View>
      <Txt v="display" accessibilityRole="header" style={{ fontSize: 26, lineHeight: 32 }}>{title}</Txt>
      <Txt color={c.muted} style={{ marginTop: 6 }}>{children}</Txt>
    </View>
  );
}

function Problem({ error }: { error: unknown }) {
  if (!error) return null;
  return <View accessibilityRole="alert" style={{ backgroundColor: c.rose, borderRadius: 10, padding: 12 }}><Txt color={c.danger} style={{ fontFamily: font.medium, fontSize: 14.5 }}>{error instanceof ApiError ? error.message : "Something went wrong. Please try again."}</Txt></View>;
}

/** Six digits in one box that the phone can fill from the email or the authenticator app. */
function CodeInput({ value, onChange, label, auto = true }: { value: string; onChange: (v: string) => void; label: string; auto?: boolean }) {
  return (
    <Field label={label}>
      <Input value={value} onChangeText={(v) => onChange(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" autoFocus={auto} maxLength={7}
        placeholder="000000" accessibilityLabel={label} testID="code" style={{ textAlign: "center", fontFamily: font.mono, fontSize: 28, letterSpacing: 10, minHeight: 62 }} />
    </Field>
  );
}

function useCall<A, R>(fn: (arg: A) => Promise<R>, onDone?: (r: R) => void | Promise<void>, onFail?: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async (arg: A) => {
    setBusy(true); setError(null);
    try { await onDone?.(await fn(arg)); } catch (e) { setError(e); onFail?.(); } finally { setBusy(false); }
  };
  return { run, busy, error };
}

function EmailStep({ options, onSent }: { options?: SignInOptions; onSent: (email: string) => void }) {
  const [email, setEmail] = useState("");
  useEffect(() => { void store.get<string>("pref:last_email").then((v) => { if (v) setEmail((cur) => cur || v); }); }, []);
  const address = email.trim().toLowerCase();
  const send = useCall(() => open("/auth/email-code/request", { email: address }), () => { void store.set("pref:last_email", address); onSent(address); });
  const valid = /^\S+@\S+\.\S+$/.test(address);
  return (
    <View style={{ gap: 16 }}>
      <Heading icon={Mail} title="Sign in">Enter your work email. We send you a 6-digit code, so there is no password to remember.</Heading>
      <Field label="Work email"><Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" placeholder="name@company.com" returnKeyType="send"
        onSubmitEditing={() => valid && void send.run(undefined)} accessibilityLabel="Work email" testID="email" /></Field>
      <Problem error={send.error} />
      <Button title="Send me a code" kind="amber" loading={send.busy} disabled={!valid} onPress={() => void send.run(undefined)} testID="send-code" />
      {options?.demo_mode && options.demo_accounts.length > 0 && (
        <View style={{ borderWidth: 1, borderStyle: "dashed", borderColor: c.deepamber, backgroundColor: "#fff3e6", borderRadius: 14, padding: 12, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}><Chip tone="amber">Demo</Chip><Txt v="small" color={c.umber} style={{ flex: 1, fontFamily: font.semibold }}>Sample accounts. Choose one, then enter the demo code you were given.</Txt></View>
          {options.demo_accounts.filter((a) => a.kind === "client").map((a) => (
            <Tap key={a.email} onPress={() => setEmail(a.email)} label={say(a.name, a.role_label, "Use this sample account")} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 42, paddingHorizontal: 10, borderRadius: radius.button, backgroundColor: address === a.email ? c.white : "transparent" }}>
              <Txt v="label">{a.name}</Txt><Txt v="small">{a.role_label}</Txt>
            </Tap>
          ))}
        </View>
      )}
    </View>
  );
}

function CodeStep({ email, demo, onDone }: { email: string; demo: boolean; onDone: (r: SignIn) => Promise<void> | void }) {
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(30);
  useEffect(() => { if (wait <= 0) return; const timer = setTimeout(() => setWait((n) => n - 1), 1000); return () => clearTimeout(timer); }, [wait]);
  const verify = useCall(async () => open<SignIn>("/auth/email-code/verify", { email, code, device: await deviceInfo() }), onDone, () => setCode(""));
  const again = useCall(() => open("/auth/email-code/request", { email }), () => { setWait(30); toast("We sent a new code."); });
  return (
    <View style={{ gap: 16 }}>
      <Heading icon={KeyRound} title="Enter your code">If {email} belongs to an account, we sent a 6-digit code. It is valid for 10 minutes.</Heading>
      <CodeInput value={code} onChange={setCode} label="6-digit code" />
      {demo && <Txt v="small" color={c.umber} style={{ backgroundColor: "#fff3e6", borderRadius: 10, padding: 10 }}>Demo: no email is sent to sample accounts. Use the demo code you were given.</Txt>}
      <Problem error={verify.error ?? again.error} />
      <Button title="Sign in" kind="amber" loading={verify.busy} disabled={code.length !== 6} onPress={() => void verify.run(undefined)} testID="verify-code" />
      {wait > 0 ? <Txt v="small" center>You can ask for a new code in {wait} seconds.</Txt>
        : <Tap role="link" label="Send a new code" onPress={() => void again.run(undefined)} style={{ alignSelf: "center", minHeight: TOUCH, justifyContent: "center" }}><Txt color={c.navy} style={{ fontFamily: font.semibold, textDecorationLine: "underline" }}>Send a new code</Txt></Tap>}
    </View>
  );
}

function TotpStep({ challenge, onDone }: { challenge: string; onDone: (r: SignIn) => Promise<void> | void }) {
  const [code, setCode] = useState("");
  const verify = useCall(async () => open<SignIn>("/auth/totp/verify", { challenge_token: challenge, code, device: await deviceInfo() }), onDone, () => setCode(""));
  return (
    <View style={{ gap: 16 }}>
      <Heading icon={ShieldCheck} title="One more step">Open your authenticator app and enter the 6-digit code for this account.</Heading>
      <CodeInput value={code} onChange={setCode} label="Code from your authenticator app" />
      <Problem error={verify.error} />
      <Button title="Sign in" kind="amber" loading={verify.busy} disabled={code.length !== 6} onPress={() => void verify.run(undefined)} testID="verify-totp" />
      <Txt v="small" center>Lost your phone? Ask your manager or the service desk to reset multi-factor sign-in.</Txt>
    </View>
  );
}

function SetupStep({ challenge, onDone }: { challenge: string; onDone: (r: SignIn) => Promise<void> | void }) {
  const [code, setCode] = useState("");
  const [data, setData] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    open<{ secret: string; otpauth_uri: string }>("/auth/totp/setup", { challenge_token: challenge }).then(setData).catch(setProblem);
  }, [challenge]);
  const confirm = useCall(async () => open<SignIn>("/auth/totp/confirm", { challenge_token: challenge, code, device: await deviceInfo() }), onDone, () => setCode(""));
  const openApp = async () => {
    try { await Linking.openURL(data!.otpauth_uri); } catch { toast("No authenticator app was found. Install one, or copy the key below.", "error"); }
  };
  return (
    <View style={{ gap: 16 }}>
      <Heading icon={Smartphone} title="Set up multi-factor sign-in">This protects your account even if someone reads your email. You do it once.</Heading>
      {!data ? <Problem error={problem} /> : (
        <>
          <View style={{ gap: 6 }}>
            <Txt v="small">1. Install an authenticator app (Microsoft Authenticator, Google Authenticator or another).</Txt>
            <Txt v="small">2. Add this account to it with the button, or copy the key.</Txt>
            <Txt v="small">3. Enter the 6-digit code the app shows.</Txt>
          </View>
          <Button title="Open my authenticator app" kind="navy" icon={ShieldCheck} onPress={() => void openApp()} />
          <View style={{ backgroundColor: c.ice, borderRadius: 12, padding: 12, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1 }}><Txt v="small" style={{ fontSize: 12 }}>Or type this key into the app:</Txt><Txt selectable style={{ fontFamily: font.mono, fontSize: 14.5, letterSpacing: 1 }}>{data.secret.replace(/(.{4})/g, "$1 ").trim()}</Txt></View>
            <Tap label="Copy the key" onPress={() => { void Clipboard.setStringAsync(data.secret); toast("Key copied."); }} style={{ width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" }}><Copy size={19} color={c.navy} /></Tap>
          </View>
          <CodeInput value={code} onChange={setCode} label="Code from your authenticator app" auto={false} />
          <Problem error={confirm.error} />
          <Button title="Finish and sign in" kind="amber" loading={confirm.busy} disabled={code.length !== 6} onPress={() => void confirm.run(undefined)} testID="confirm-totp" />
        </>
      )}
    </View>
  );
}
