// Form parts: choice chips, a bottom sheet, and a date field with its own small calendar.
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { c, font, radius, shadow, TOUCH } from "../theme";
import { Field, Tap, Txt } from "./ui";

/** One choice out of a few, as chips that wrap. With `multi`, several can be on. */
export function Choices<T extends string>({ value, onChange, options, label, scroll }: { value: T | T[]; onChange: (v: T) => void; options: { value: T; label: string; hint?: string }[]; label: string; scroll?: boolean }) {
  const many = Array.isArray(value);
  const chips = options.map((o) => {
    const on = many ? value.includes(o.value) : value === o.value;
    return (
      <Tap key={o.value} role={many ? "checkbox" : "radio"} selected={on} label={o.hint ? `${o.label}, ${o.hint}` : o.label} onPress={() => onChange(o.value)} testID={`choice-${o.value}`}
        style={{ minHeight: 42, paddingHorizontal: 14, borderRadius: radius.chip, borderWidth: 1, borderColor: on ? c.navy : c.powder, backgroundColor: on ? c.navy : c.white, alignItems: "center", justifyContent: "center" }}>
        <Txt maxFontSizeMultiplier={1.5} style={{ fontFamily: font.semibold, fontSize: 14, color: on ? c.white : c.midnight }}>{o.label}</Txt>
      </Tap>
    );
  });
  if (scroll) return <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel={label} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>{chips}</ScrollView>;
  return <View accessibilityRole={many ? undefined : "radiogroup"} accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{chips}</View>;
}

/** A panel that slides up from the bottom, for short forms and questions. */
export function Sheet({ open, onClose, title, text, children }: { open: boolean; onClose: () => void; title: string; text?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(26,26,46,0.5)" }} />
        <View accessibilityViewIsModal style={[{ backgroundColor: c.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: "88%", paddingBottom: insets.bottom + 14 }, shadow]}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", paddingLeft: 20, paddingRight: 8, paddingTop: 14 }}>
            <View style={{ flex: 1, paddingTop: 6 }}>
              <Txt v="title" accessibilityRole="header">{title}</Txt>
              {!!text && <Txt v="small" style={{ marginTop: 3 }}>{text}</Txt>}
            </View>
            <Tap label="Close" onPress={onClose} style={{ width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" }}><X size={21} color={c.muted} /></Tap>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6, gap: 14 }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const two = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const dayText = (key: string) => { const [y, m, d] = key.split("-").map(Number); return `${MONTHS[m - 1].slice(0, 3)} ${d}, ${y}`; };

/** A date, chosen from a small calendar. The value is "YYYY-MM-DD". */
export function DateField({ label, value, onChange, min, optional, error }: { label: string; value: string; onChange: (v: string) => void; min?: string; optional?: boolean; error?: string | null }) {
  const [open, setOpen] = useState(false);
  const start = value ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, 1) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [month, setMonth] = useState(start);
  const y = month.getFullYear(), m = month.getMonth();
  const blanks = new Date(y, m, 1).getDay();
  const count = new Date(y, m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array<null>(blanks).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const today = dayKey(new Date());
  return (
    <Field label={label} optional={optional} error={error}>
      <Tap onPress={() => { setMonth(start); setOpen(true); }} label={`${label}: ${value ? dayText(value) : "choose a date"}`} testID="date-field"
        style={{ minHeight: 50, borderRadius: radius.button, borderWidth: 1, borderColor: error ? c.danger : c.powder, backgroundColor: c.white, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
        <CalendarDays size={18} color={c.navy} />
        <Txt color={value ? c.midnight : c.muted} style={{ flex: 1 }}>{value ? dayText(value) : "Choose a date"}</Txt>
      </Tap>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Tap label="Previous month" onPress={() => setMonth(new Date(y, m - 1, 1))} style={{ width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" }}><ChevronLeft size={22} color={c.navy} /></Tap>
          <Txt v="heading" accessibilityLiveRegion="polite">{MONTHS[m]} {y}</Txt>
          <Tap label="Next month" onPress={() => setMonth(new Date(y, m + 1, 1))} style={{ width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" }}><ChevronRight size={22} color={c.navy} /></Tap>
        </View>
        <View style={{ flexDirection: "row" }}>{DAYS.map((d) => <Txt key={d} v="small" center style={{ width: `${100 / 7}%`, fontFamily: font.semibold }}>{d}</Txt>)}</View>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {cells.map((d, i) => {
            if (d == null) return <View key={`b${i}`} style={{ width: `${100 / 7}%`, height: 46 }} />;
            const key = `${y}-${two(m + 1)}-${two(d)}`;
            const off = !!min && key < min;
            const on = key === value;
            return (
              <View key={key} style={{ width: `${100 / 7}%`, height: 46, alignItems: "center", justifyContent: "center" }}>
                <Tap disabled={off} role="radio" selected={on} label={`${MONTHS[m]} ${d}, ${y}`} onPress={() => { onChange(key); setOpen(false); }} testID={`day-${d}`}
                  style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.navy : "transparent", borderWidth: key === today && !on ? 1 : 0, borderColor: c.amber }}>
                  <Txt maxFontSizeMultiplier={1.3} style={{ fontFamily: on ? font.bold : font.medium, fontSize: 15, color: on ? c.white : c.midnight }}>{d}</Txt>
                </Tap>
              </View>
            );
          })}
        </View>
      </Sheet>
    </Field>
  );
}
