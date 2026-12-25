// Building blocks of the app. Look and motion follow the website and the approved mock-ups.
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AlertTriangle, ArrowLeft, Check, ChevronRight, Inbox, Lock, WifiOff } from "lucide-react-native";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { ActivityIndicator, Image, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from "react-native";
import Animated, { Easing, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError } from "../api";
import { initials } from "../format";
import { useSampleOrg } from "../sample";
import { COMPANY, t } from "../strings";
import { c, font, radius, shadow, space, TOUCH } from "../theme";

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

// ------------------------------------------------------------------------------------ text
type Variant = "display" | "title" | "heading" | "body" | "small" | "label" | "eyebrow" | "mono";
const TEXT: Record<Variant, TextStyle> = {
  display: { fontFamily: font.display, fontSize: 28, lineHeight: 34, color: c.navy },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 28, color: c.navy },
  heading: { fontFamily: font.semibold, fontSize: 16.5, lineHeight: 22, color: c.midnight },
  body: { fontFamily: font.regular, fontSize: 15.5, lineHeight: 22, color: c.midnight },
  small: { fontFamily: font.regular, fontSize: 13.5, lineHeight: 19, color: c.muted },
  label: { fontFamily: font.semibold, fontSize: 13.5, lineHeight: 18, color: c.midnight },
  eyebrow: { fontFamily: font.bold, fontSize: 11, lineHeight: 14, letterSpacing: 2, textTransform: "uppercase", color: c.muted },
  mono: { fontFamily: font.mono, fontSize: 12.5, lineHeight: 16, letterSpacing: 1.4, textTransform: "uppercase", color: c.midnight },
};
export function Txt({ v = "body", color, center, style, ...rest }: TextProps & { v?: Variant; color?: string; center?: boolean }) {
  return <Text maxFontSizeMultiplier={2} {...rest} style={[TEXT[v], color ? { color } : null, center ? { textAlign: "center" } : null, style]} />;
}

// ----------------------------------------------------------------------------------- motion
/** Children rise into place, one after another (the website's reveal). Still when motion is reduced. */
export function Rise({ children, i = 0, style }: { children: ReactNode; i?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  return <Animated.View style={style} entering={reduce ? undefined : FadeInDown.delay(Math.min(i, 8) * 55).duration(380).easing(Easing.out(Easing.cubic))}>{children}</Animated.View>;
}

export function haptic(kind: "tap" | "success" | "warning" = "tap") {
  if (Platform.OS === "web") return;
  try {
    if (kind === "tap") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    else void Haptics.notificationAsync(kind === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  } catch { /* no haptics on this device */ }
}

/** A touchable that gives slightly under the finger. */
// One element carries both the layout (so flex works in a row) and the press animation.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export function Tap({ onPress, children, style, label, hint, disabled, role = "button", selected, expanded, testID }: {
  onPress?: () => void; children: ReactNode; style?: StyleProp<ViewStyle>; label?: string; hint?: string; disabled?: boolean;
  role?: "button" | "link" | "radio" | "tab" | "switch" | "checkbox"; selected?: boolean; expanded?: boolean; testID?: string;
}) {
  const scale = useSharedValue(1);
  const reduce = useReducedMotion();
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const stated = role === "radio" || role === "checkbox" || role === "switch";      // these say "checked" or "not checked"
  return (
    <AnimatedPressable testID={testID} accessibilityRole={role} accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled: !!disabled, selected, checked: stated ? !!selected : undefined, expanded }}
      aria-checked={stated ? !!selected : undefined} aria-selected={role === "tab" ? !!selected : undefined} aria-disabled={disabled || undefined} aria-expanded={expanded}
      disabled={disabled} onPress={() => { haptic(); onPress?.(); }} hitSlop={6} style={[style, anim, disabled ? { opacity: 0.5 } : null]}
      onPressIn={() => { if (!reduce) scale.set(withTiming(0.97, { duration: 90 })); }} onPressOut={() => { scale.set(withSpring(1, { damping: 14, stiffness: 260 })); }}>
      {children}
    </AnimatedPressable>
  );
}

export function CountUp({ value, decimals = 0, style }: { value: number; decimals?: number; style?: StyleProp<TextStyle> }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (reduce) return;                      // with reduced motion the number is shown at once
    const start = Date.now();
    const timer = setInterval(() => {
      const p = Math.min(1, (Date.now() - start) / 800);
      setShown(value * (1 - Math.pow(1 - p, 3)));
      if (p >= 1) clearInterval(timer);
    }, 32);
    return () => clearInterval(timer);
  }, [value, reduce]);
  return <Text maxFontSizeMultiplier={1.6} style={style}>{(reduce ? value : shown).toFixed(decimals)}</Text>;
}

// ---------------------------------------------------------------------------------- buttons
type ButtonKind = "amber" | "navy" | "outline" | "ghost" | "success" | "danger" | "light";
export function Button({ title, onPress, kind = "navy", icon: Icon, loading, disabled, small, style, label, testID }: {
  title: string; onPress?: () => void; kind?: ButtonKind; icon?: IconType; loading?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; label?: string; testID?: string;
}) {
  const colors: Record<ButtonKind, { bg: string; fg: string; border?: string }> = {
    amber: { bg: c.amber, fg: c.midnight }, navy: { bg: c.navy, fg: c.white }, outline: { bg: c.white, fg: c.navy, border: c.powder },
    ghost: { bg: "transparent", fg: c.navy }, success: { bg: c.forest, fg: c.white }, danger: { bg: c.danger, fg: c.white }, light: { bg: "rgba(255,255,255,0.14)", fg: c.white, border: "rgba(255,255,255,0.35)" },
  };
  const k = colors[kind];
  const inner = (
    <View style={{ minHeight: small ? 40 : 50, paddingHorizontal: small ? 14 : 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
      {loading ? <ActivityIndicator color={k.fg} /> : Icon ? <Icon size={small ? 16 : 18} color={k.fg} /> : null}
      <Text maxFontSizeMultiplier={1.5} style={kind === "amber" ? [TEXT.mono, { fontSize: small ? 11.5 : 13, color: k.fg }] : { fontFamily: font.semibold, fontSize: small ? 14 : 15.5, color: k.fg }}>{title}</Text>
    </View>
  );
  return (
    <Tap onPress={onPress} disabled={disabled || loading} label={label ?? title} testID={testID}
      style={[{ borderRadius: radius.button, overflow: "hidden", backgroundColor: k.bg, borderWidth: k.border ? 1 : 0, borderColor: k.border }, kind === "amber" ? { borderBottomWidth: 2, borderBottomColor: c.amberDark } : null, style]}>
      {kind === "amber" ? <LinearGradient colors={["#fdbc7f", "#faaf6a", "#f3a458"]}>{inner}</LinearGradient> : inner}
    </Tap>
  );
}

// ------------------------------------------------------------------------------------ cards
/** A white card. When it can be pressed and has no name of its own, a screen reader reads the text it shows; `hint` says what a tap does. */
export function Card({ children, style, onPress, label, hint, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string; hint?: string; testID?: string }) {
  const body = [{ backgroundColor: c.white, borderRadius: radius.card, borderWidth: 1, borderColor: c.line }, shadow, style];
  return onPress ? <Tap onPress={onPress} label={label} hint={hint} style={body} testID={testID}>{children}</Tap> : <View style={body}>{children}</View>;
}

/** A small mark that means something without words (a dot for "new", a count). Screen readers get the words. */
export function Mark({ says, children, style }: { says: string; children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View accessible accessibilityRole="image" accessibilityLabel={says} style={style}>{children}</View>;
}

export type Tone = "blue" | "amber" | "green" | "red" | "grey" | "navy";
const TONES: Record<Tone, [string, string]> = { blue: [c.sky, c.navy], amber: [c.peach, c.umber], green: [c.mint, c.forest], red: [c.rose, c.crimson], grey: [c.ice, c.muted], navy: [c.navy, c.white] };
export function Chip({ children, tone = "grey", dot }: { children: string; tone?: Tone; dot?: boolean }) {
  const [bg, fg] = TONES[tone];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", backgroundColor: bg, borderRadius: radius.chip, paddingHorizontal: 10, paddingVertical: 3 }}>
      {dot && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: fg }} />}
      <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 12, color: fg }}>{children}</Text>
    </View>
  );
}
const STATUS_TONE: Record<string, Tone> = { received: "grey", assigned: "blue", in_progress: "blue", waiting_on_client: "amber", resolved: "green", closed: "green", cancelled: "grey", waiting: "amber", approved: "green", declined: "red" };
export const StatusChip = ({ status, label }: { status: string; label: string }) => <Chip tone={label === "Waiting for approval" ? "amber" : STATUS_TONE[status] ?? "grey"}>{label}</Chip>;
export const UrgentChip = () => <Chip tone="amber" dot>Urgent</Chip>;
export const SampleBadge = () => <Chip tone="amber">{t.sampleData}</Chip>;

export function Avatar({ name, size = 38, tone = "navy" }: { name?: string | null; size?: number; tone?: "navy" | "ice" | "amber" }) {
  const [bg, fg] = tone === "navy" ? [c.navy, c.white] : tone === "amber" ? [c.peach, c.umber] : [c.sky, c.navy];
  return <View accessible={false} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}><Text style={{ fontFamily: font.bold, fontSize: size * 0.36, color: fg }}>{initials(name)}</Text></View>;
}

export function IconTile({ icon: Icon, bg = c.sky, fg = c.navy, size = 42 }: { icon: IconType; bg?: string; fg?: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: 12, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}><Icon size={size * 0.48} color={fg} /></View>;
}

/** One line of a list: icon, two lines of text, something on the right, and an arrow. */
export function Row({ icon, title, subtitle, right, onPress, last, more }: { icon?: ReactNode; title: string; subtitle?: string | null; right?: ReactNode; onPress?: () => void; last?: boolean; more?: string }) {
  const body = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: space.lg, paddingVertical: 13, minHeight: TOUCH + 12, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.powder }}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v="heading" numberOfLines={2} style={{ fontSize: 15.5 }}>{title}</Txt>
        {!!subtitle && <Txt v="small" numberOfLines={2}>{subtitle}</Txt>}
      </View>
      {right}
      {onPress && <ChevronRight size={18} color={c.powder} />}
    </View>
  );
  return onPress ? <Tap onPress={onPress} label={say(title, subtitle, more)}>{body}</Tap> : body;
}

/** The spoken name of a card or a row: everything it shows, in the order it shows it, then what is added for the ear. */
export const say = (...parts: (string | number | null | undefined | false)[]) => parts.filter((x) => x !== null && x !== undefined && x !== false && x !== "").join(". ");

export function SectionTitle({ children, action, onAction }: { children: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: space.xl, marginBottom: space.sm }}>
      <Txt v="title" accessibilityRole="header" style={{ fontSize: 19 }}>{children}</Txt>
      {action && <Tap onPress={onAction} label={action} role="link"><Txt v="label" color={c.navy}>{action}</Txt></Tap>}
    </View>
  );
}

/** Two or three choices side by side (Open / Closed, Mine / Everyone). */
export function Segments<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; badge?: number }[]; label: string }) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: "row", backgroundColor: c.white, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: c.line }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tap key={o.value} role="tab" selected={on} label={`${o.label}${o.badge ? `, ${o.badge}` : ""}`} onPress={() => onChange(o.value)} testID={`segment-${o.value}`}
            style={{ flex: 1, minHeight: 40, borderRadius: 9, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, backgroundColor: on ? c.navy : "transparent" }}>
            <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 14, color: on ? c.white : c.muted }}>{o.label}</Text>
            {!!o.badge && <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.amber : c.ice }}><Text style={{ fontFamily: font.bold, fontSize: 11.5, color: c.midnight }}>{o.badge}</Text></View>}
          </Tap>
        );
      })}
    </View>
  );
}

// ----------------------------------------------------------------------------------- fields
export function Field({ label, hint, error, optional, children }: { label: string; hint?: string; error?: string | null; optional?: boolean; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Txt v="label">{label}</Txt>{optional && <Txt v="small">Optional</Txt>}</View>
      {children}
      {(error || hint) && <Txt v="small" color={error ? c.danger : c.muted} accessibilityLiveRegion={error ? "polite" : "none"} style={error ? { fontFamily: font.medium } : null}>{error || hint}</Txt>}
    </View>
  );
}
export function Input({ style, invalid, ...rest }: TextInputProps & { invalid?: boolean }) {
  const [focus, setFocus] = useState(false);
  return (
    <TextInput placeholderTextColor="#8a9694" maxFontSizeMultiplier={1.6} {...rest}
      onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }} onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
      style={[{ minHeight: 50, borderWidth: focus ? 2 : 1, borderColor: invalid ? c.danger : focus ? c.navy : c.powder, borderRadius: radius.button, backgroundColor: c.white, paddingHorizontal: 14, paddingVertical: rest.multiline ? 12 : 8,
        fontFamily: font.regular, fontSize: 16, color: c.midnight, textAlignVertical: rest.multiline ? "top" : "center" }, style]} />
  );
}
/** The picture of a switch. Off has a dark edge and on is green with a tick, so the state never depends on colour alone. */
function SwitchMark({ on }: { on: boolean }) {
  const reduce = useReducedMotion();
  const x = useSharedValue(on ? 1 : 0);
  useEffect(() => { x.set(reduce ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: 160, easing: Easing.out(Easing.quad) })); }, [on, reduce, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 20 }] }));
  return (
    <View style={{ width: 50, height: 30, borderRadius: 15, padding: 2, borderWidth: 1.5, borderColor: on ? c.forest : c.edge, backgroundColor: on ? c.forest : c.ice, justifyContent: "center" }}>
      <Animated.View style={[{ width: 23, height: 23, borderRadius: 12, backgroundColor: c.white, alignItems: "center", justifyContent: "center", borderWidth: on ? 0 : 1.5, borderColor: c.edge }, knob]}>
        {on && <Check size={14} color={c.forest} strokeWidth={3} />}
      </Animated.View>
    </View>
  );
}

export function Toggle({ value, onChange, label, hint, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value, disabled: !!disabled }} aria-checked={value} aria-disabled={disabled || undefined} accessibilityLabel={say(label, hint)}
      disabled={disabled} onPress={() => { haptic(); onChange(!value); }} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: TOUCH, opacity: disabled ? 0.55 : 1 }}>
      <View style={{ flex: 1 }}><Txt v="heading" style={{ fontSize: 15.5 }}>{label}</Txt>{!!hint && <Txt v="small">{hint}</Txt>}</View>
      <SwitchMark on={value} />
    </Pressable>
  );
}

// ----------------------------------------------------------------------------------- states
export function Skeleton({ h = 16, w = "100%", r = 8, style }: { h?: number; w?: number | `${number}%`; r?: number; style?: StyleProp<ViewStyle> }) {
  const o = useSharedValue(0.55);
  const reduce = useReducedMotion();
  useEffect(() => { if (!reduce) o.value = withRepeat(withSequence(withTiming(1, { duration: 650 }), withTiming(0.55, { duration: 650 })), -1); }, [o, reduce]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ height: h, width: w, borderRadius: r, backgroundColor: "#dfe5ee" }, anim, style]} />;
}
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View accessibilityLabel={t.loading} accessibilityRole="progressbar" style={{ gap: 12 }}>
      {Array.from({ length: rows }, (_, i) => (
        <Card key={i} style={{ padding: space.lg, flexDirection: "row", gap: 12, alignItems: "center" }}>
          <Skeleton h={40} w={40} r={20} />
          <View style={{ flex: 1, gap: 8 }}><Skeleton h={14} w="62%" /><Skeleton h={12} w="88%" /></View>
        </Card>
      ))}
    </View>
  );
}
export function EmptyState({ icon: Icon = Inbox, title, text, action, onAction }: { icon?: IconType; title: string; text?: string; action?: string; onAction?: () => void }) {
  return (
    <Rise style={{ alignItems: "center", paddingVertical: 36, paddingHorizontal: 24, gap: 6 }}>
      <View style={{ width: 60, height: 60, borderRadius: 18, backgroundColor: c.white, alignItems: "center", justifyContent: "center", marginBottom: 8, borderWidth: 1, borderColor: c.line }}><Icon size={26} color={c.navy} /></View>
      <Txt v="heading" center>{title}</Txt>
      {!!text && <Txt v="small" center>{text}</Txt>}
      {action && <Button title={action} kind="amber" onPress={onAction} style={{ marginTop: 14 }} />}
    </Rise>
  );
}
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const off = error instanceof ApiError && error.offline;
  // "No access" and "not found" are answers, not faults: asking again cannot change them, so no "Try again" and no red.
  const status = error instanceof ApiError ? error.status : -1;
  const final = status === 403 || status === 404;
  const calm = off || final;
  const Icon = off ? WifiOff : final ? Lock : AlertTriangle;
  return (
    <View accessibilityRole="alert" style={{ alignItems: "center", paddingVertical: 36, paddingHorizontal: 24, gap: 6 }}>
      <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: calm ? c.white : c.rose, alignItems: "center", justifyContent: "center", marginBottom: 8 }}><Icon size={24} color={calm ? c.navy : c.danger} /></View>
      <Txt v="heading" center>{off ? "No connection" : status === 403 ? "Not available for your account" : status === 404 ? "We could not find that" : "That did not work"}</Txt>
      <Txt v="small" center>{error instanceof ApiError ? error.message : "Something went wrong. Please try again."}</Txt>
      {onRetry && !final && <Button title={t.tryAgain} kind="outline" small onPress={onRetry} style={{ marginTop: 14 }} />}
    </View>
  );
}
export function OfflineBanner() {
  return (
    <View accessibilityRole="alert" style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.peach, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, marginBottom: space.md }}>
      <WifiOff size={16} color={c.umber} /><Txt v="small" color={c.umber} style={{ flex: 1, fontFamily: font.medium }}>{t.offline}</Txt>
    </View>
  );
}
/** The four states every list and detail screen has: loading, empty, error, and offline with saved information. */
export function Load<T>({ q, children, empty, skeleton, isEmpty }: {
  q: { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown; showingSaved?: boolean };
  children: (data: T) => ReactNode; empty?: ReactNode; skeleton?: ReactNode; isEmpty?: (data: T) => boolean;
}) {
  if (q.data === undefined) return q.isPending ? <>{skeleton ?? <ListSkeleton />}</> : <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const nothing = isEmpty ? isEmpty(q.data) : Array.isArray(q.data) && q.data.length === 0;
  return <>{q.showingSaved && <OfflineBanner />}{nothing && empty ? empty : children(q.data)}</>;
}

// ----------------------------------------------------------------------------------- layout
/** Translucent bands and an amber square, as in the website's hero. */
export function Bands({ accent }: { accent?: boolean }) {
  const drift = useSharedValue(0);
  const reduce = useReducedMotion();
  useEffect(() => { if (!reduce) drift.value = withRepeat(withSequence(withTiming(1, { duration: 7000, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 7000, easing: Easing.inOut(Easing.quad) })), -1); }, [drift, reduce]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: drift.value * -12 }, { translateX: drift.value * 8 }, { rotate: "18deg" }] }));
  const b = useAnimatedStyle(() => ({ transform: [{ translateY: drift.value * -8 }] }));
  const d = useAnimatedStyle(() => ({ transform: [{ translateY: drift.value * 10 }, { rotate: "24deg" }] }));
  return (
    <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      <Animated.View style={[{ position: "absolute", right: -70, top: -60, width: 220, height: 220, borderRadius: 6, backgroundColor: "rgba(26,95,168,0.55)" }, a]} />
      <View style={{ position: "absolute", left: -80, bottom: -110, width: 220, height: 200, borderRadius: 6, backgroundColor: "rgba(8,76,152,0.7)", transform: [{ rotate: "-14deg" }] }} />
      <Animated.View style={[{ position: "absolute", right: -50, bottom: -130, width: 170, height: 210, borderRadius: 6, backgroundColor: "rgba(144,169,153,0.2)" }, d]} />
      {accent && <Animated.View style={[{ position: "absolute", right: 26, top: 58, width: 14, height: 14, borderRadius: 2, backgroundColor: c.amber }, b]} />}
    </View>
  );
}

/** The royal-blue top of the tab screens, with the logo icon and the full company name. */
export function Hero({ title, subtitle, children, right }: { title?: string; subtitle?: string; children?: ReactNode; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const sample = useSampleOrg();
  return (
    <LinearGradient colors={[c.royal, c.navy]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top + 12, paddingHorizontal: space.xl, paddingBottom: 22, borderBottomLeftRadius: 26, borderBottomRightRadius: 26, overflow: "hidden" }}>
      <StatusBar style="light" />
      <Bands />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Image source={require("../../assets/logo-icon-white.png")} style={{ width: 26, height: 30 }} resizeMode="contain" accessibilityIgnoresInvertColors />
        <Text maxFontSizeMultiplier={1.4} style={{ flex: 1, fontFamily: font.semibold, fontSize: 13.5, color: "rgba(255,255,255,0.92)", letterSpacing: 0.3 }}>{COMPANY}</Text>
        {right}
      </View>
      {sample && <View style={{ alignSelf: "flex-start", marginTop: 10 }}><SampleBadge /></View>}
      {title && <Txt v="display" color={c.white} accessibilityRole="header" style={{ marginTop: sample ? 10 : 16 }}>{title}</Txt>}
      {subtitle && <Txt color="rgba(255,255,255,0.85)" style={{ marginTop: 2, fontSize: 14.5 }}>{subtitle}</Txt>}
      {children}
    </LinearGradient>
  );
}

/** The top of every other screen: back, title, and an optional action. */
export function TopBar({ title, right, onBack }: { title: string; right?: ReactNode; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const sample = useSampleOrg();
  return (
    <View style={{ backgroundColor: c.white, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.powder }}>
      <StatusBar style="dark" />
      <View style={{ paddingTop: insets.top + 4, paddingHorizontal: 8, paddingBottom: 8, flexDirection: "row", alignItems: "center" }}>
        <Tap label={t.back} onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))} style={{ width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" }}><ArrowLeft size={22} color={c.navy} /></Tap>
        <Txt v="title" numberOfLines={1} accessibilityRole="header" style={{ flex: 1, minWidth: 0, fontSize: 19, marginLeft: 2, marginRight: 8 }}>{title}</Txt>
        {right}
      </View>
      {/* Sample data is always labelled. The label has a line of its own, so a long title is never cut short by it. */}
      {sample && (
        <Text maxFontSizeMultiplier={1.4} testID="sample-strip" style={{ backgroundColor: c.peachSoft, color: c.umber, fontFamily: font.bold, fontSize: 12, letterSpacing: 0.3, textAlign: "center", paddingVertical: 3 }}>{t.sampleData}</Text>
      )}
    </View>
  );
}

/** A scrolling page on the ice background, with pull to refresh. */
export function Page({ children, onRefresh, refreshing, pad = true, footer, keyboard, header }: { children: ReactNode; onRefresh?: () => unknown; refreshing?: boolean; pad?: boolean; footer?: ReactNode; keyboard?: boolean; header?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <ScrollView keyboardShouldPersistTaps={keyboard ? "handled" : "never"} contentContainerStyle={{ paddingBottom: (footer ? 16 : insets.bottom) + 28 }}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={() => { void onRefresh(); }} tintColor={header ? c.white : c.navy} colors={[c.navy]} /> : undefined}>
        {/* The header scrolls away with the page; the blue above it shows when the page is pulled down. */}
        {header ? <><View style={{ position: "absolute", top: -600, left: 0, right: 0, height: 600, backgroundColor: c.royal }} />{header}</> : null}
        <View style={{ padding: pad ? space.lg : 0 }}>{children}</View>
      </ScrollView>
      {/* Keeps the clock and battery readable when the header has scrolled away. */}
      {header && insets.top > 0 ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, backgroundColor: c.royal }} /> : null}
      {footer && <View style={{ paddingHorizontal: space.lg, paddingTop: 10, paddingBottom: insets.bottom + 10, backgroundColor: c.white, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.powder }}>{footer}</View>}
    </View>
  );
}

// ------------------------------------------------------------------------------------ toast
type ToastItem = { id: number; text: string; tone: "ok" | "error" | "info" };
let pushToast: (item: Omit<ToastItem, "id">) => void = () => {};
export const toast = (text: string, tone: ToastItem["tone"] = "ok") => { pushToast({ text, tone }); if (tone !== "info") haptic(tone === "ok" ? "success" : "warning"); };
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [item, setItem] = useState<ToastItem | null>(null);
  const y = useSharedValue(-120);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    pushToast = (next) => {
      setItem({ ...next, id: Date.now() });
      y.value = withSequence(withSpring(0, { damping: 16, stiffness: 180 }), withDelay(next.tone === "error" ? 4200 : 2800, withTiming(-120, { duration: 260 })));
      clearTimeout(timer);
      timer = setTimeout(() => setItem(null), 5200);
    };
    return () => { clearTimeout(timer); pushToast = () => {}; };
  }, [y]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  if (!item) return null;
  const bg = item.tone === "error" ? c.danger : item.tone === "info" ? c.navy : c.forest;
  return (
    <Animated.View pointerEvents="none" accessibilityLiveRegion="assertive" accessibilityRole="alert" style={[{ position: "absolute", left: 14, right: 14, top: insets.top + 8, zIndex: 50, backgroundColor: bg, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 13 }, shadow, anim]}>
      <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: font.semibold, fontSize: 14.5, color: c.white }}>{item.text}</Text>
    </Animated.View>
  );
}
export const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : "Something went wrong. Please try again.", "error");
