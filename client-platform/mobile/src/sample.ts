// Is the signed-in account part of the sample organization? The session sets this; the two
// screen headers read it and show the "Sample data" label, so that every screen of a demo
// says what it is. A real organization never sees the label.
import { useSyncExternalStore } from "react";

let sample = false;
const listeners = new Set<() => void>();

export function setSampleOrg(value: boolean) {
  if (value === sample) return;
  sample = value;
  listeners.forEach((tell) => tell());
}

const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
const read = () => sample;

export const useSampleOrg = () => useSyncExternalStore(subscribe, read, read);
