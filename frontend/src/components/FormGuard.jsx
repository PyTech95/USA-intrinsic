import React, { useEffect, useRef } from "react";
import { TRAP_FIELD, prepareFormToken } from "../lib/formGuard";

// Placed as the last child of each public form. Visitors never see or reach this field
// (off-screen, out of the tab order, hidden from screen readers). Automated form-fillers
// complete it, which marks the submission as spam (backend/inquiry_guard.py). Being absolutely
// positioned, it takes no space in the form's layout.
const OFF_SCREEN = { position: "absolute", left: "-10000px", top: "auto", width: "1px", height: "1px", overflow: "hidden" };
const FIRST_USE = ["focusin", "pointerdown", "keydown"];

export const FormGuard = () => {
  const ref = useRef(null);
  useEffect(() => {
    const form = ref.current && ref.current.closest("form");
    if (!form) return undefined;
    const stop = () => FIRST_USE.forEach((type) => form.removeEventListener(type, arm));
    function arm(event) { if (event.isTrusted) { prepareFormToken(); stop(); } }
    FIRST_USE.forEach((type) => form.addEventListener(type, arm, { passive: true }));
    return stop;
  }, []);
  return (
    <div ref={ref} style={OFF_SCREEN} aria-hidden="true">
      <input type="text" name={TRAP_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
    </div>
  );
};

export default FormGuard;
