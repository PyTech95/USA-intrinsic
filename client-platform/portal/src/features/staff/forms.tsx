// A small form builder for the staff console, so every list of records and every kind of
// published content uses the same fields, the same checks and the same look.
import type { ReactNode } from "react";
import { Field, Input, Select, Textarea, Toggle } from "@/components/ui";

export type FieldDef = {
  key: string; label: string; type?: "text" | "textarea" | "select" | "datetime" | "date" | "number" | "lines" | "tags" | "toggle";
  options?: [string, string][]; required?: boolean; hint?: string; max?: number; placeholder?: string; half?: boolean; rows?: number;
};
export type Values = Record<string, unknown>;

/** ISO time from the API -> the value a datetime-local box needs (the staff member's own time zone). */
export function toLocalInput(iso?: unknown): string {
  if (typeof iso !== "string" || !iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

/** Turn form values into what the API expects. */
export function clean(fields: FieldDef[], values: Values): Values {
  const out: Values = {};
  for (const f of fields) {
    const v = values[f.key];
    if (f.type === "datetime" || f.type === "date") out[f.key] = typeof v === "string" && v ? (f.type === "date" ? new Date(v + "T12:00:00").toISOString() : fromLocalInput(v)) : null;
    else if (f.type === "number") out[f.key] = v === "" || v == null ? null : Number(v);
    else if (f.type === "lines") out[f.key] = String(v ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
    else if (f.type === "tags") out[f.key] = String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    else if (f.type === "toggle") out[f.key] = !!v;
    else out[f.key] = typeof v === "string" ? v.trim() || (f.required ? "" : f.type === "select" ? null : "") : v ?? null;
  }
  return out;
}

/** Turn a record from the API into form values. */
export function toForm(fields: FieldDef[], record?: Values | null): Values {
  const out: Values = {};
  for (const f of fields) {
    const v = record?.[f.key];
    if (f.type === "datetime") out[f.key] = toLocalInput(v);
    else if (f.type === "date") out[f.key] = typeof v === "string" ? toLocalInput(v).slice(0, 10) : "";
    else if (f.type === "lines") out[f.key] = Array.isArray(v) ? v.join("\n") : "";
    else if (f.type === "tags") out[f.key] = Array.isArray(v) ? v.join(", ") : "";
    else if (f.type === "toggle") out[f.key] = v == null ? false : !!v;
    else out[f.key] = v ?? (f.type === "select" ? f.options?.[0]?.[0] ?? "" : "");
  }
  return out;
}

export const missing = (fields: FieldDef[], values: Values) => fields.some((f) => f.required && !String(values[f.key] ?? "").trim());

export function AutoFields({ fields, values, onChange, children }: { fields: FieldDef[]; values: Values; onChange: (v: Values) => void; children?: ReactNode }) {
  const set = (key: string, value: unknown) => onChange({ ...values, [key]: value });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        const value = values[f.key];
        const span = f.half ? "" : "sm:col-span-2";
        if (f.type === "toggle") return <label key={f.key} className={`flex items-center gap-3 font-semibold ${span}`}><Toggle checked={!!value} onChange={(v) => set(f.key, v)} label={f.label} />{f.label}</label>;
        return (
          <div key={f.key} className={span}>
            <Field label={f.label} hint={f.hint} optional={!f.required}>
              {(ids) => f.type === "textarea" || f.type === "lines"
                ? <Textarea ids={ids} value={String(value ?? "")} maxLength={f.max} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} style={{ minHeight: (f.rows ?? 4) * 26 }} />
                : f.type === "select"
                  ? <Select ids={ids} value={String(value ?? "")} onChange={(e) => set(f.key, e.target.value)}>{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
                  : <Input ids={ids} type={f.type === "datetime" ? "datetime-local" : f.type === "date" ? "date" : f.type === "number" ? "number" : "text"} value={String(value ?? "")} maxLength={f.max} placeholder={f.placeholder}
                      min={f.type === "number" ? 0 : undefined} step={f.type === "number" ? "any" : undefined} onChange={(e) => set(f.key, e.target.value)} />}
            </Field>
          </div>
        );
      })}
      {children}
    </div>
  );
}
