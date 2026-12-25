// Sign-in: work email, 6-digit code, then the authenticator app. No passwords anywhere.
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, KeyRound, Mail, MessageCircle, ShieldCheck, Smartphone } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import qrcode from "qrcode-generator";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button, Chip, cx, Field, FormError, HeroBands, Input, Logo, Spinner } from "@/components/ui";
import { ApiError, deviceInfo, get, post, rememberCsrf, safeStorage, type SignIn } from "@/lib/api";
import { useSession } from "@/lib/session";
import { COMPANY } from "@/lib/strings";

type Options = {
  demo_mode: boolean;
  demo_accounts: { email: string; name: string; kind: string; role_label: string }[];
  own_address_accounts?: boolean;   // a demo with accounts for named people: they type their own address
  microsoft: { enabled: boolean; client_id: string | null; authority: string };
};
type Step = { name: "email" } | { name: "code"; email: string } | { name: "totp"; challenge: string } | { name: "setup"; challenge: string };
const WEBSITE = (import.meta.env.VITE_WEBSITE_URL ?? "https://intrinsicamerica.com").replace(/\/$/, "");
const MS_STATE = "cp_ms_state";

export function SignInPage() {
  const { me, reload } = useSession();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>({ name: "email" });
  const options = useQuery({ queryKey: ["sign-in-options"], queryFn: () => get<Options>("/auth/options"), staleTime: 5 * 60_000 });

  const finish = async (result: SignIn) => {
    if (result.status === "totp_required") return setStep({ name: "totp", challenge: result.challenge_token! });
    if (result.status === "totp_setup") return setStep({ name: "setup", challenge: result.challenge_token! });
    rememberCsrf(result.csrf_token);
    const fresh = (await reload()) as { user: { kind: string } };
    navigate(fresh.user.kind === "staff" ? "/staff" : "/", { replace: true });
  };

  if (me) return <Navigate to={me.user.kind === "staff" ? "/staff" : "/"} replace />;
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <IntroPanel />
      <main className="flex flex-col bg-ice">
        <div className="flex items-center justify-between px-5 py-5 lg:hidden"><Logo className="h-9" /></div>
        <div className="flex flex-1 items-center justify-center px-4 pb-10 sm:px-8">
          <div className="w-full max-w-[440px]">
            <div className="card p-6 sm:p-8">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={step.name} initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.22 }}>
                  {step.name === "email" && <EmailStep options={options.data} onSent={(email) => setStep({ name: "code", email })} />}
                  {step.name === "code" && <CodeStep email={step.email} demo={!!options.data?.demo_mode} onBack={() => setStep({ name: "email" })} onDone={finish} />}
                  {step.name === "totp" && <TotpStep challenge={step.challenge} onBack={() => setStep({ name: "email" })} onDone={finish} />}
                  {step.name === "setup" && <SetupStep challenge={step.challenge} onBack={() => setStep({ name: "email" })} onDone={finish} />}
                </motion.div>
              </AnimatePresence>
            </div>
            <p className="mt-6 text-center text-[14px] text-muted">
              Not a client yet? <a href={`${WEBSITE}/contact`} className="font-semibold" target="_blank" rel="noreferrer">Talk to {COMPANY}</a>
            </p>
            <p className="mt-2 text-center text-[13px] text-muted">
              <a href={`${WEBSITE}/privacy-policy`} target="_blank" rel="noreferrer">Privacy Policy</a>
              <span className="mx-2" aria-hidden>·</span>
              <a href={`${WEBSITE}/terms-of-service`} target="_blank" rel="noreferrer">Terms of Service</a>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

// ------------------------------------------------------------------------------ left panel
const STEPS = ["Received", "Assigned", "Working on it", "Resolved"];

function IntroPanel() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(reduce ? 3 : 0);
  useEffect(() => {
    if (reduce) return;
    const timer = window.setInterval(() => setActive((n) => (n + 1) % (STEPS.length + 2)), 1500);
    return () => window.clearInterval(timer);
  }, [reduce]);
  const points: [typeof Mail, string][] = [
    [MessageCircle, "Send a request and follow every step"],
    [ShieldCheck, "Security advisories and a quick way to report a suspicious email"],
    [Smartphone, "The same account in the portal, on your phone and on your desktop"],
  ];
  return (
    <aside className="on-dark relative hidden overflow-hidden bg-royal px-12 py-10 text-white lg:flex lg:flex-col">
      <HeroBands dense />
      <Logo tone="white" className="relative h-11 self-start" />
      <div className="relative my-auto max-w-lg">
        <motion.p className="eyebrow eyebrow-light mb-4" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>Client portal</motion.p>
        <motion.h1 className="!text-white text-[44px] font-bold leading-[1.08]" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
          Your IT support, <span className="text-amber">in one place.</span>
        </motion.h1>
        <ul className="mt-8 space-y-4">
          {points.map(([Icon, text], i) => (
            <motion.li key={text} className="flex items-center gap-3.5 text-[16px] text-white/90" initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.1 }}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/12"><Icon className="size-5 text-amber" /></span>{text}
            </motion.li>
          ))}
        </ul>
        {/* A small moving picture of what happens to a request. Decoration only. */}
        <motion.div className="mt-10 w-[340px] rounded-2xl bg-white p-5 text-midnight shadow-(--shadow-lift)" aria-hidden initial={{ opacity: 0, y: 24, rotate: -1.5 }} animate={{ opacity: 1, y: 0, rotate: -1.5 }} transition={{ delay: 0.5, duration: 0.6 }}>
          <div className="mb-3 flex items-center justify-between">
            <span className="font-display text-[15px] font-bold text-navy">Your request</span>
            <Chip tone={active >= 3 ? "green" : "blue"}>{active >= 3 ? "Resolved" : "In progress"}</Chip>
          </div>
          <div className="space-y-2.5">
            {STEPS.map((label, i) => (
              <div key={label} className="flex items-center gap-3">
                <span className={cx("grid size-5 place-items-center rounded-full transition-colors duration-500", i < active ? "bg-success text-white" : i === active ? "bg-navy" : "border-2 border-powder")}>
                  {i < active ? <Check className="size-3" strokeWidth={3} /> : i === active ? <span className="size-1.5 rounded-full bg-white" /> : null}
                </span>
                <span className={cx("text-[14px] transition-colors duration-500", i <= active ? "font-semibold" : "text-muted")}>{label}</span>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
      <p className="relative text-[13px] text-white/80">© {new Date().getFullYear()} {COMPANY}</p>
    </aside>
  );
}

// ------------------------------------------------------------------------------------ steps
function Heading({ icon: Icon, title, text }: { icon: typeof Mail; title: string; text: ReactNode }) {
  return (
    <div className="mb-6">
      <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-sky text-navy"><Icon className="size-6" /></div>
      <h1 className="text-[26px] font-bold leading-tight">{title}</h1>
      <p className="mt-1.5 text-muted">{text}</p>
    </div>
  );
}

function EmailStep({ options, onSent }: { options?: Options; onSent: (email: string) => void }) {
  const [email, setEmail] = useState(() => safeStorage.get("cp_last_email") ?? "");
  const send = useMutation({
    mutationFn: (address: string) => post("/auth/email-code/request", { email: address }),
    onSuccess: (_, address) => { safeStorage.set("cp_last_email", address); onSent(address); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (email.trim()) send.mutate(email.trim().toLowerCase()); };
  return (
    <form onSubmit={submit} noValidate>
      <Heading icon={Mail} title="Sign in" text="Enter your work email. We send you a 6-digit code, so there is no password to remember." />
      <div className="space-y-4">
        <Field label="Work email">{(ids) => <Input ids={ids} type="email" autoComplete="email" inputMode="email" autoFocus required value={email} placeholder="name@company.com" onChange={(e) => setEmail(e.target.value)} />}</Field>
        <FormError error={send.error} />
        <Button type="submit" variant="amber" block arrow loading={send.isPending} disabled={!/^\S+@\S+\.\S+$/.test(email.trim())}>Send me a code</Button>
      </div>
      {options?.microsoft.enabled && options.microsoft.client_id && (
        <>
          <div className="my-5 flex items-center gap-3 text-[13px] text-muted"><span className="h-px flex-1 bg-powder" />or<span className="h-px flex-1 bg-powder" /></div>
          <Button variant="outline" block onClick={() => startMicrosoft(options.microsoft)}>
            <span className="inline-grid grid-cols-2 gap-0.5 align-middle" aria-hidden>{["#f25022", "#7fba00", "#00a4ef", "#ffb900"].map((c) => <i key={c} className="block size-2" style={{ background: c }} />)}</span>
            <span className="ml-2">Sign in with Microsoft</span>
          </Button>
        </>
      )}
      {options?.demo_mode && options.demo_accounts.length > 0 && (
        <div className="mt-6 rounded-xl border border-dashed border-deepamber/60 bg-peach/30 p-4">
          <p className="mb-2 flex items-center gap-2 text-[13px] font-bold text-umber"><Chip tone="amber">Demo</Chip>Sample accounts. Choose one, then enter the demo code you were given.</p>
          <ul className="grid gap-1.5">
            {options.demo_accounts.map((a) => (
              <li key={a.email}>
                <button type="button" onClick={() => setEmail(a.email)} className={cx("flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-[14px] hover:bg-white", email === a.email && "bg-white ring-1 ring-deepamber/50")}>
                  <span className="font-semibold">{a.name}</span>
                  <span className="text-[12.5px] text-muted">{a.kind === "staff" ? `Staff · ${a.role_label}` : a.role_label}</span>
                </button>
              </li>
            ))}
          </ul>
          {options.own_address_accounts && <p className="mt-3 text-[13px] text-umber">Was your own work email set up for this demo? Type it in the field above and use the same demo code.</p>}
        </div>
      )}
    </form>
  );
}

function CodeBox({ value, onChange, label, autoFocus = true }: { value: string; onChange: (v: string) => void; label: string; autoFocus?: boolean }) {
  return (
    <Field label={label}>
      {(ids) => <Input ids={ids} value={value} autoFocus={autoFocus} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={7} placeholder="000000"
        className="text-center font-mono !text-[26px] tracking-[0.4em]" onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} />}
    </Field>
  );
}

function BackLink({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  return <button type="button" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-navy hover:underline" onClick={onBack}><ArrowLeft className="size-4" />{children}</button>;
}

function CodeStep({ email, demo, onBack, onDone }: { email: string; demo: boolean; onBack: () => void; onDone: (r: SignIn) => void }) {
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(30);
  useEffect(() => { if (wait <= 0) return; const timer = window.setTimeout(() => setWait((n) => n - 1), 1000); return () => window.clearTimeout(timer); }, [wait]);
  const verify = useMutation({ mutationFn: () => post<SignIn>("/auth/email-code/verify", { email, code, device: deviceInfo() }), onSuccess: onDone, onError: () => setCode("") });
  const again = useMutation({ mutationFn: () => post("/auth/email-code/request", { email }), onSuccess: () => { setWait(30); toast.success("We sent a new code."); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (code.length === 6) verify.mutate(); }}>
      <BackLink onBack={onBack}>Use a different email</BackLink>
      <Heading icon={KeyRound} title="Enter your code" text={<>If <strong className="text-midnight">{email}</strong> belongs to an account, we sent a 6-digit code. It is valid for 10 minutes.</>} />
      <div className="space-y-4">
        <CodeBox value={code} onChange={setCode} label="6-digit code" />
        {demo && <p className="rounded-lg bg-peach/40 px-3 py-2 text-[13px] text-umber">Demo: no email is sent to sample accounts, or to an address that was set up for this demo. Use the demo code you were given.</p>}
        <FormError error={verify.error ?? again.error} />
        <Button type="submit" variant="amber" block arrow loading={verify.isPending} disabled={code.length !== 6}>Sign in</Button>
        <p className="text-center text-[14px] text-muted">
          {wait > 0 ? `You can ask for a new code in ${wait} seconds.` : <button type="button" className="font-semibold text-navy underline" onClick={() => again.mutate()} disabled={again.isPending}>Send a new code</button>}
        </p>
      </div>
    </form>
  );
}

function TotpStep({ challenge, onBack, onDone }: { challenge: string; onBack: () => void; onDone: (r: SignIn) => void }) {
  const [code, setCode] = useState("");
  const verify = useMutation({ mutationFn: () => post<SignIn>("/auth/totp/verify", { challenge_token: challenge, code, device: deviceInfo() }), onSuccess: onDone, onError: () => setCode("") });
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (code.length === 6) verify.mutate(); }}>
      <BackLink onBack={onBack}>Start again</BackLink>
      <Heading icon={ShieldCheck} title="One more step" text="Open your authenticator app and enter the 6-digit code for this account." />
      <div className="space-y-4">
        <CodeBox value={code} onChange={setCode} label="Code from your authenticator app" />
        <FormError error={verify.error} />
        <Button type="submit" variant="amber" block arrow loading={verify.isPending} disabled={code.length !== 6}>Sign in</Button>
        <p className="text-center text-[13px] text-muted">Lost your phone? Ask your manager or the service desk to reset multi-factor sign-in.</p>
      </div>
    </form>
  );
}

function SetupStep({ challenge, onBack, onDone }: { challenge: string; onBack: () => void; onDone: (r: SignIn) => void }) {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const asked = useRef(false);
  const setup = useMutation({ mutationFn: () => post<{ secret: string; otpauth_uri: string }>("/auth/totp/setup", { challenge_token: challenge }) });
  useEffect(() => { if (!asked.current) { asked.current = true; setup.mutate(); } }, [setup]);
  const confirm = useMutation({ mutationFn: () => post<SignIn>("/auth/totp/confirm", { challenge_token: challenge, code, device: deviceInfo() }), onSuccess: onDone, onError: () => setCode("") });
  const svg = useMemo(() => {
    if (!setup.data) return "";
    const qr = qrcode(0, "M");
    qr.addData(setup.data.otpauth_uri);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [setup.data]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(setup.data!.secret); setCopied(true); window.setTimeout(() => setCopied(false), 2000); }
    catch { toast.error("Copying did not work. Please type the key."); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (code.length === 6) confirm.mutate(); }}>
      <BackLink onBack={onBack}>Start again</BackLink>
      <Heading icon={Smartphone} title="Set up multi-factor sign-in" text="This protects your account even if someone reads your email. You do it once." />
      {setup.isPending || !setup.data ? (setup.error ? <FormError error={setup.error} /> : <div className="grid place-items-center py-10"><Spinner /></div>) : (
        <div className="space-y-4">
          <ol className="list-decimal space-y-1 pl-5 text-[14px] text-muted">
            <li>Install an authenticator app on your phone (Microsoft Authenticator, Google Authenticator or another).</li>
            <li>In that app, add an account and scan this code.</li>
            <li>Enter the 6-digit code the app shows.</li>
          </ol>
          <div className="mx-auto w-44 rounded-xl border border-powder bg-white p-2" role="img" aria-label="QR code for your authenticator app" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="rounded-lg bg-ice px-3 py-2 text-center">
            <p className="text-[12px] text-muted">Cannot scan? Type this key into the app:</p>
            <p className="mt-0.5 flex items-center justify-center gap-2">
              <code className="break-all font-mono text-[14px] font-medium tracking-wider">{setup.data.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
              <button type="button" className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-white" onClick={copy} aria-label="Copy the key">{copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}</button>
            </p>
          </div>
          <CodeBox value={code} onChange={setCode} label="Code from your authenticator app" autoFocus={false} />
          <FormError error={confirm.error} />
          <Button type="submit" variant="amber" block arrow loading={confirm.isPending} disabled={code.length !== 6}>Finish and sign in</Button>
        </div>
      )}
    </form>
  );
}

// --------------------------------------------------------------------------- Microsoft 365
// OpenID Connect, authorization code with PKCE, work accounts only. The browser only carries
// the result to the API; the API checks the ID token (signature, audience, issuer, expiry, nonce).
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function startMicrosoft(ms: Options["microsoft"]) {
  try {
    const { nonce } = await post<{ nonce: string }>("/auth/microsoft/nonce");
    const state = crypto.randomUUID();
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    sessionStorage.setItem(MS_STATE, JSON.stringify({ state, nonce, verifier, authority: ms.authority, client_id: ms.client_id }));
    const url = new URL(`${ms.authority.replace(/\/$/, "")}/oauth2/v2.0/authorize`);
    url.search = new URLSearchParams({
      client_id: ms.client_id!, response_type: "code", response_mode: "query", scope: "openid profile email",
      redirect_uri: `${window.location.origin}/auth/microsoft`, nonce, state, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account",
    }).toString();
    window.location.assign(url);
  } catch (e) {
    toast.error(e instanceof ApiError ? e.message : "Microsoft sign-in could not start. Please use your email instead.");
  }
}

/** Where Microsoft sends the browser back to. */
export function MicrosoftCallback() {
  const { reload } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const fail = () => setError("Microsoft sign-in did not finish. Please try again.");
    const params = new URLSearchParams(window.location.search);
    window.history.replaceState(null, "", window.location.pathname);          // the code leaves the address bar
    let saved: { state?: string; nonce?: string; verifier?: string; authority?: string; client_id?: string } = {};
    try { saved = JSON.parse(sessionStorage.getItem(MS_STATE) ?? "{}"); } catch { /* handled below */ }
    sessionStorage.removeItem(MS_STATE);
    const code = params.get("code");
    if (!code || !saved.nonce || !saved.verifier || !saved.authority || !saved.client_id || params.get("state") !== saved.state) { fail(); return; }
    fetch(`${saved.authority.replace(/\/$/, "")}/oauth2/v2.0/token`, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: saved.client_id, grant_type: "authorization_code", code, redirect_uri: `${window.location.origin}/auth/microsoft`, code_verifier: saved.verifier, scope: "openid profile email" }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((tokens: { id_token?: string }) => (tokens.id_token ? post<SignIn>("/auth/microsoft/sign-in", { id_token: tokens.id_token, nonce: saved.nonce, device: deviceInfo() }) : Promise.reject(new Error("no id token"))))
      .then(async (r) => { rememberCsrf(r.csrf_token); const me = (await reload()) as { user: { kind: string } }; navigate(me.user.kind === "staff" ? "/staff" : "/", { replace: true }); })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Microsoft sign-in did not finish. Please try again."));
  }, [navigate, reload]);
  return (
    <div className="grid min-h-dvh place-items-center bg-ice p-6 text-center">
      {error ? <div className="card max-w-sm p-8"><FormError error={new ApiError(400, "ms", error)} /><Button className="mt-5" block onClick={() => navigate("/sign-in", { replace: true })}>Back to sign-in</Button></div>
        : <div><Spinner className="mx-auto size-8" /><p className="mt-4 text-muted">Signing you in…</p></div>}
    </div>
  );
}
