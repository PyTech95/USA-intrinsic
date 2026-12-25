// Larger pieces shared by several screens: request cards, the timeline, ratings, charts, files.
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { Camera, Check, FileText, Film, ImageIcon, Mic, Paperclip, Square, Star, Video, X } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, Modal, Platform, Pressable, View } from "react-native";
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { ApiError, fileRequest, type Approval, type Attachment, type LocalFile, type Ticket, type TicketDetail } from "../api";
import { date, fileSize, smart, time } from "../format";
import { t } from "../strings";
import { c, font, radius, space } from "../theme";
import { Button, Card, Chip, CountUp, fail, Mark, StatusChip, Tap, toast, Txt, UrgentChip } from "./ui";

// ------------------------------------------------------------------------- request cards
export function RequestCard({ ticket, onPress, showRequester }: { ticket: Ticket; onPress: () => void; showRequester?: boolean }) {
  return (
    <Card onPress={onPress} hint="Opens the request" testID={`request-${ticket.number}`} style={{ padding: space.lg, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <Txt v="heading" numberOfLines={2} style={{ flex: 1 }}>{ticket.subject}</Txt>
        {!!ticket.unread && <Mark says={`${ticket.unread} new ${ticket.unread === 1 ? "message" : "messages"}`} style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: c.danger, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}><Txt v="small" color={c.white} style={{ fontFamily: font.bold, fontSize: 12 }}>{String(ticket.unread)}</Txt></Mark>}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{ticket.urgent && <UrgentChip />}<StatusChip status={ticket.status} label={ticket.status_label} /></View>
      <Txt v="small" numberOfLines={1}>#{ticket.number} · {ticket.category_label}{showRequester ? ` · ${ticket.requester.name}` : ""} · {smart(ticket.created_at)}</Txt>
    </Card>
  );
}

export function ApprovalCard({ approval, onApprove, onDecline, busy, details }: { approval: Approval; onApprove: () => void; onDecline: () => void; busy?: boolean; details?: ReactNode }) {
  return (
    <Card style={{ padding: space.lg, gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}><Chip tone="amber">{approval.type_label}</Chip>{approval.status !== "waiting" && <StatusChip status={approval.status} label={approval.status === "approved" ? "Approved" : "Declined"} />}</View>
      <Txt v="heading">{approval.title}</Txt>
      {!!approval.summary && <Txt v="small">{approval.summary}</Txt>}
      <Txt v="small">Asked by {approval.requested_by.name} · {smart(approval.created_at)}{approval.ticket_number ? ` · #${approval.ticket_number}` : ""}</Txt>
      {details}
      {approval.status !== "waiting" && <Txt v="small">{approval.status === "approved" ? "Approved" : "Declined"} by {approval.decided_by?.name ?? "a manager"}{approval.decided_at ? ` on ${date(approval.decided_at)}` : ""}{approval.comment ? `: ${approval.comment}` : "."}</Txt>}
      {approval.can_decide && (
        <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
          <Button title={t.approve} kind="success" onPress={onApprove} loading={busy} style={{ flex: 1 }} label={`${t.approve} ${approval.title}`} testID="approve" />
          <Button title={t.decline} kind="outline" onPress={onDecline} disabled={busy} style={{ flex: 1 }} label={`${t.decline} ${approval.title}`} testID="decline" />
        </View>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------------------- timeline
export function Timeline({ steps }: { steps: NonNullable<TicketDetail["timeline"]> }) {
  return (
    <View>
      {steps.map((s, i) => <Step key={s.key} step={s} last={i === steps.length - 1} i={i} />)}
    </View>
  );
}
function Step({ step, last, i }: { step: NonNullable<TicketDetail["timeline"]>[number]; last: boolean; i: number }) {
  const pulse = useSharedValue(0);
  const reduce = useReducedMotion();
  useEffect(() => { if (step.state === "current" && !reduce) pulse.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1); }, [step.state, pulse, reduce]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - pulse.value), transform: [{ scale: 1 + pulse.value * 1.3 }] }));
  const enter = useSharedValue(reduce ? 1 : 0);
  useEffect(() => { enter.value = withDelay(i * 90, withTiming(1, { duration: 320 })); }, [enter, i]);
  const fade = useAnimatedStyle(() => ({ opacity: enter.value, transform: [{ translateX: (1 - enter.value) * -8 }] }));
  const when = step.at ? (smart(step.at) === time(step.at) ? time(step.at) : `${smart(step.at)}, ${time(step.at)}`) : null;
  return (
    <Animated.View style={[{ flexDirection: "row", gap: 14 }, fade]} accessible accessibilityLabel={`${step.label}. ${step.state === "done" ? "Done" : step.state === "current" ? "Current step" : "Not yet"}. ${[when, step.detail].filter(Boolean).join(". ")}`}>
      <View style={{ alignItems: "center", width: 26 }}>
        <View style={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}>
          {step.state === "current" && <Animated.View style={[{ position: "absolute", width: 22, height: 22, borderRadius: 11, backgroundColor: c.amber }, ring]} />}
          <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: step.state === "done" ? c.success : step.state === "current" ? c.navy : c.white, borderWidth: step.state === "todo" ? 2 : 0, borderColor: c.powder }}>
            {step.state === "done" ? <Check size={13} color={c.white} strokeWidth={3} /> : step.state === "current" ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.white }} /> : null}
          </View>
        </View>
        {!last && <View style={{ flex: 1, width: 2, minHeight: 18, backgroundColor: step.state === "done" ? c.success : c.powder }} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : 16 }}>
        <Txt v="heading" color={step.state === "todo" ? c.muted : c.midnight} style={{ fontSize: 15.5 }}>{step.label}</Txt>
        {(when || step.detail) && <Txt v="small">{[when, step.detail].filter(Boolean).join(" · ")}</Txt>}
      </View>
    </Animated.View>
  );
}

// --------------------------------------------------------------------------------- ratings
const RATING_WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
export function Stars({ value, onChange, size = 34 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  if (!onChange) return <View accessible accessibilityRole="image" accessibilityLabel={`${value} out of 5`} style={{ flexDirection: "row", gap: 2 }}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} color={n <= value ? c.gold : c.powder} fill={n <= value ? c.gold : "transparent"} />)}</View>;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Your rating">
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 4 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Tap key={n} role="radio" selected={value === n} label={`${n} of 5: ${RATING_WORDS[n]}`} onPress={() => onChange(n)} style={{ width: 52, height: 52, alignItems: "center", justifyContent: "center" }}>
            <Star size={size} color={n <= value ? c.gold : c.powder} fill={n <= value ? c.gold : "transparent"} />
          </Tap>
        ))}
      </View>
      <Txt v="label" center color={c.muted} style={{ marginTop: 2, minHeight: 18 }}>{RATING_WORDS[value]}</Txt>
    </View>
  );
}

// ---------------------------------------------------------------------------------- charts
export function Bars({ data, highlight, height = 130, label }: { data: { label: string; count: number }[]; highlight?: number; height?: number; label: string }) {
  const peak = Math.max(1, ...data.map((d) => d.count));
  const mark = highlight ?? data.findIndex((d) => d.count === peak);
  return (
    <View accessible accessibilityLabel={`${label}. ${data.map((d) => `${d.label}: ${d.count}`).join(", ")}`}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, height }}>
        {data.map((d, i) => <Bar key={d.label + i} fraction={d.count / peak} max={height - 20} navy={i === mark} i={i} count={d.count} />)}
      </View>
      <View style={{ flexDirection: "row", gap: 8, borderTopWidth: 1, borderTopColor: c.powder, paddingTop: 6, marginTop: 2 }}>
        {data.map((d, i) => <Txt key={d.label + i} v="small" center numberOfLines={1} style={{ flex: 1, fontSize: 10.5 }}>{d.label}</Txt>)}
      </View>
    </View>
  );
}
/** One bar. The tallest bar leaves room above it for its number. */
function Bar({ fraction, max, navy, i, count }: { fraction: number; max: number; navy: boolean; i: number; count: number }) {
  const h = useSharedValue(0);
  const reduce = useReducedMotion();
  useEffect(() => { h.value = reduce ? fraction : withDelay(i * 50, withTiming(fraction, { duration: 650, easing: Easing.out(Easing.cubic) })); }, [fraction, h, i, reduce]);
  const anim = useAnimatedStyle(() => ({ height: Math.max(3, h.value * max) }));
  return (
    <View style={{ flex: 1, justifyContent: "flex-end" }}>
      {navy && <Txt v="small" center maxFontSizeMultiplier={1.2} color={c.navy} style={{ fontFamily: font.bold, fontSize: 11.5, lineHeight: 16, marginBottom: 2 }}>{String(count)}</Txt>}
      <Animated.View style={[{ borderTopLeftRadius: 5, borderTopRightRadius: 5, backgroundColor: navy ? c.navy : c.sky }, anim]} />
    </View>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
export function ScoreRing({ score, size = 132 }: { score: number; size?: number }) {
  const r = 52, len = 2 * Math.PI * r;
  const p = useSharedValue(0);
  const reduce = useReducedMotion();
  useEffect(() => { p.value = reduce ? score / 100 : withTiming(score / 100, { duration: 1000, easing: Easing.out(Easing.cubic) }); }, [score, p, reduce]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - p.value) }));
  const color = score >= 85 ? c.success : score >= 65 ? c.warning : c.danger;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${score} out of 100`} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} viewBox="0 0 120 120" style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Circle cx="60" cy="60" r={r} stroke={c.ice} strokeWidth="11" fill="none" />
        <AnimatedCircle cx="60" cy="60" r={r} stroke={color} strokeWidth="11" fill="none" strokeLinecap="round" strokeDasharray={len} animatedProps={props} />
      </Svg>
      <CountUp value={score} style={{ fontFamily: font.display, fontSize: Math.round(size * 0.29), color: c.navy }} />
      {size >= 110 && <Txt v="small" maxFontSizeMultiplier={1.2} style={{ fontSize: 11.5, marginTop: -4 }}>out of 100</Txt>}
    </View>
  );
}

// ----------------------------------------------------------------------------------- files
const KIND = { image: ImageIcon, video: Film, audio: Mic, file: FileText } as const;

/** Open a protected file: photos in the app, everything else through the phone's own viewer. */
export async function openProtected(path: string, name: string, query?: Record<string, string | number | boolean | null | undefined>) {
  try {
    const { uri, headers } = await fileRequest(path, query);
    if (Platform.OS === "web") {                       // browser preview for developers: fetch with the token, then show it
      const resp = await fetch(uri, { headers });
      if (!resp.ok) throw new ApiError(resp.status, "error", "The file could not be opened. Please try again.");
      window.open(URL.createObjectURL(await resp.blob()), "_blank");
      return;
    }
    const safe = name.replace(/[^\w.\- ]+/g, "_");
    const target = new File(new Directory(Paths.cache), safe);
    if (target.exists) target.delete();
    const file = await File.downloadFileAsync(uri, target, { headers });
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { dialogTitle: name });
    else await Linking.openURL(file.uri);
  } catch (e) {
    fail(e instanceof ApiError ? e : new ApiError(0, "offline", "The file could not be opened. Please check your connection and try again."));
  }
}

export function AttachmentThumb({ att }: { att: Attachment }) {
  const [src, setSrc] = useState<{ uri: string; headers: Record<string, string> } | null>(null);
  const [open, setOpen] = useState(false);
  const Icon = KIND[att.kind];
  const label = att.name ?? { image: "Photo", video: "Video", audio: "Voice note", file: "Document" }[att.kind];
  useEffect(() => {
    if (att.kind !== "image") return;
    let alive = true;
    void fileRequest(att.url).then(async (request) => {
      if (Platform.OS !== "web") { if (alive) setSrc(request); return; }
      // The browser preview cannot add a header to a picture, so it fetches the picture first.
      try { const resp = await fetch(request.uri, { headers: request.headers }); if (resp.ok && alive) setSrc({ uri: URL.createObjectURL(await resp.blob()), headers: {} }); } catch { /* the tile shows an icon */ }
    });
    return () => { alive = false; };
  }, [att.kind, att.url]);
  const ext = att.mime === "application/pdf" ? "pdf" : att.mime.split("/")[1]?.replace("quicktime", "mov").replace("jpeg", "jpg") ?? "bin";
  return (
    <>
      <Tap hint="Opens the file" onPress={() => (att.kind === "image" ? setOpen(true) : void openProtected(att.url, att.name ?? `${att.kind}-${att.id.slice(0, 6)}.${ext}`))}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: c.powder, borderRadius: 12, padding: 8, backgroundColor: c.white, maxWidth: 220 }}>
        {att.kind === "image" && src ? <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Image source={src} accessible={false} style={{ width: 46, height: 46, borderRadius: 8 }} contentFit="cover" transition={150} /></View>
          : <View style={{ width: 46, height: 46, borderRadius: 8, backgroundColor: c.ice, alignItems: "center", justifyContent: "center" }}><Icon size={20} color={c.navy} /></View>}
        <View style={{ flexShrink: 1 }}>
          <Txt v="label" numberOfLines={1}>{label}</Txt>
          <Txt v="small" style={{ fontSize: 12 }}>{att.duration_seconds ? `${Math.round(att.duration_seconds)} s · ` : ""}{fileSize(att.size)}</Txt>
        </View>
      </Tap>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close the photo" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: "rgba(26,26,46,0.92)", alignItems: "center", justifyContent: "center" }}>
          {src && <Image source={src} style={{ width: "94%", height: "80%" }} contentFit="contain" accessibilityLabel={label} />}
          <View style={{ position: "absolute", top: 54, right: 18, width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" }}><X size={22} color={c.white} /></View>
        </Pressable>
      </Modal>
    </>
  );
}

/** Make a photo smaller before it is sent: at most 1600 px on the long side, JPEG. */
async function shrink(uri: string, width?: number, height?: number): Promise<{ uri: string; type: string; ext: string }> {
  try {
    const long = Math.max(width ?? 0, height ?? 0);
    const actions = long > 1600 ? [{ resize: (width ?? 0) >= (height ?? 0) ? { width: 1600 } : { height: 1600 } }] : [];
    const out = await ImageManipulator.manipulateAsync(uri, actions, { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG });
    return { uri: out.uri, type: "image/jpeg", ext: "jpg" };
  } catch { return { uri, type: "image/jpeg", ext: "jpg" }; }
}

async function fromPicker(result: ImagePicker.ImagePickerResult): Promise<LocalFile[]> {
  if (result.canceled) return [];
  const out: LocalFile[] = [];
  for (const a of result.assets) {
    const stamp = Date.now().toString(36);
    if (a.type === "video") {
      if ((a.duration ?? 0) > 62_000) { toast("Videos can be up to 60 seconds long.", "error"); continue; }
      out.push({ uri: a.uri, name: a.fileName ?? `video-${stamp}.mp4`, type: a.mimeType ?? "video/mp4", size: a.fileSize, webFile: (a as { file?: Blob }).file });
    } else if (Platform.OS === "web") {
      out.push({ uri: a.uri, name: a.fileName ?? `photo-${stamp}.jpg`, type: a.mimeType ?? "image/jpeg", size: a.fileSize, webFile: (a as { file?: Blob }).file });
    } else {
      const small = await shrink(a.uri, a.width, a.height);
      out.push({ uri: small.uri, name: `photo-${stamp}.${small.ext}`, type: small.type });
    }
  }
  return out;
}

/** The "add a file" choices: camera, library, video, voice note, PDF. */
export function useAttach(onAdd: (files: LocalFile[]) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const elapsed = useRef(0);
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => clearInterval(timer.current), []);

  const camera = async (video: boolean) => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return toast("Allow the camera in your phone's settings to take a photo.", "error");
    try { onAdd(await fromPicker(await ImagePicker.launchCameraAsync({ mediaTypes: video ? ["videos"] : ["images"], quality: 0.8, videoMaxDuration: 60 }))); } catch (e) { fail(e); }
  };
  const library = async () => {
    try { onAdd(await fromPicker(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 0.8, allowsMultipleSelection: true, selectionLimit: 5, videoMaxDuration: 60 }))); } catch (e) { fail(e); }
  };
  const pdf = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true });
      if (!result.canceled) onAdd(result.assets.map((a) => ({ uri: a.uri, name: a.name, type: "application/pdf", size: a.size ?? undefined, webFile: (a as { file?: Blob }).file })));
    } catch (e) { fail(e); }
  };
  const stopVoice = async () => {
    clearInterval(timer.current);
    setRecording(false);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      if (recorder.uri) onAdd([{ uri: recorder.uri, name: `voice-note-${Date.now().toString(36)}.m4a`, type: "audio/mp4" }]);
    } catch (e) { fail(e); }
  };
  const startVoice = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) return toast("Allow the microphone in your phone's settings to record a voice note.", "error");
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      elapsed.current = 0; setSeconds(0); setRecording(true);
      // Voice notes: up to 5 minutes. The recording stops by itself at the limit.
      timer.current = setInterval(() => { elapsed.current += 1; setSeconds(elapsed.current); if (elapsed.current >= 300) stop.current(); }, 1000);
    } catch (e) { fail(e); }
  };
  useEffect(() => { stop.current = () => { void stopVoice(); }; });
  return { camera, library, pdf, startVoice, stopVoice, recording, seconds };
}

type AttachKind = "photo" | "video" | "library" | "voice" | "pdf";
export function AttachBar({ attach, compact, kinds }: { attach: ReturnType<typeof useAttach>; compact?: boolean; kinds?: AttachKind[] }) {
  if (attach.recording) {
    const mm = String(Math.floor(attach.seconds / 60)), ss = String(attach.seconds % 60).padStart(2, "0");
    return (
      <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.rose, borderRadius: 12, padding: 12 }}>
        <RecDot /><Txt v="heading" style={{ flex: 1 }}>Recording {mm}:{ss}</Txt>
        <Button title="Stop" kind="danger" small icon={Square} onPress={() => void attach.stopVoice()} label="Stop recording" />
      </View>
    );
  }
  const all: [AttachKind, string, typeof Camera, () => void][] = [["photo", "Photo", Camera, () => void attach.camera(false)], ["video", "Video", Video, () => void attach.camera(true)],
    ["library", "Library", ImageIcon, () => void attach.library()], ["voice", "Voice note", Mic, () => void attach.startVoice()], ["pdf", "PDF", Paperclip, () => void attach.pdf()]];
  const items = all.filter(([kind]) => (!kinds || kinds.includes(kind)) && !(kind === "voice" && Platform.OS === "web"));
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map(([, label, Icon, run]) => (
        <Tap key={label} onPress={run} label={`Add: ${label}`} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: compact ? 10 : 13, borderRadius: radius.button, borderWidth: 1, borderColor: c.powder, backgroundColor: c.white }}>
          <Icon size={17} color={c.navy} /><Txt v="label" color={c.navy}>{label}</Txt>
        </Tap>
      ))}
    </View>
  );
}
function RecDot() {
  const o = useSharedValue(1);
  useEffect(() => { o.value = withRepeat(withSequence(withTiming(0.25, { duration: 500 }), withTiming(1, { duration: 500 })), -1); }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.danger }, anim]} />;
}

export function FileList({ files, onRemove, progress }: { files: LocalFile[]; onRemove?: (uri: string) => void; progress?: number | null }) {
  if (!files.length) return null;
  return (
    <View style={{ gap: 8 }}>
      {files.map((f) => {
        const Icon = f.type.startsWith("image") ? ImageIcon : f.type.startsWith("video") ? Film : f.type.startsWith("audio") ? Mic : FileText;
        return (
          <View key={f.uri} style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: c.powder, borderRadius: 12, padding: 8, backgroundColor: c.white }}>
            {f.type.startsWith("image") ? <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Image source={{ uri: f.uri }} accessible={false} style={{ width: 42, height: 42, borderRadius: 8 }} contentFit="cover" /></View> : <View style={{ width: 42, height: 42, borderRadius: 8, backgroundColor: c.ice, alignItems: "center", justifyContent: "center" }}><Icon size={19} color={c.navy} /></View>}
            <View style={{ flex: 1 }}><Txt v="label" numberOfLines={1}>{f.type.startsWith("audio") ? "Voice note" : f.name}</Txt>{!!f.size && <Txt v="small" style={{ fontSize: 12 }}>{fileSize(f.size)}</Txt>}</View>
            {onRemove && <Tap label={`Remove ${f.name}`} onPress={() => onRemove(f.uri)} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}><X size={18} color={c.muted} /></Tap>}
          </View>
        );
      })}
      {progress != null && (
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }} style={{ height: 6, borderRadius: 3, backgroundColor: c.powder, overflow: "hidden" }}>
          <View style={{ height: "100%", width: `${Math.max(4, progress * 100)}%`, backgroundColor: c.navy, borderRadius: 3 }} />
        </View>
      )}
    </View>
  );
}

export const whenLine = (iso?: string | null) => (iso ? `${date(iso)}, ${time(iso)}` : "");
