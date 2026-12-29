import React, { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plus, Trash2, Save, Upload, KeyRound, X, Send, Search, RefreshCw, Inbox, FileUser, FileText, ExternalLink, CheckCircle2, ShieldAlert, Undo2 } from "lucide-react";
import { AdminLayout, ADMIN_TABS } from "../components/admin/AdminLayout";
import { AdminOverview } from "../components/admin/AdminOverview";
import TypographySettings from "../components/editor/TypographySettings";
import CustomCssPanel from "../components/admin/CustomCssPanel";
import MigrationPanel from "../components/admin/MigrationPanel";
import AdminVisitors from "../components/admin/AdminVisitors";
import { api, getToken, clearToken, errMsg, imgUrl } from "../lib/api";
import { FeedbackView } from "./FeedbackView";
import { ModesView } from "./ModesView";
import SeoManager from "../components/admin/SeoManager";
import RichTextEditor from "../components/admin/RichTextEditor";
import { blogPath } from "../lib/slug";

const SEO_FIELDS = [
  { k: "seo_title", label: "SEO Title — search & social (blank = use the title above)", type: "text" },
  { k: "seo_description", label: "SEO / GEO Meta Description (~155 chars; also read by AI engines)", type: "textarea" },
  { k: "seo_keywords", label: "SEO Keywords (comma separated)", type: "text" },
  { k: "geo_summary", label: "GEO AI Summary — a concise, factual answer AI engines can cite", type: "textarea" },
  { k: "og_image", label: "Social share image (Open Graph / Twitter)", type: "image" },
];

// ---- Publication time of an article (see backend/publishing.py) ----
const NEW_YORK = "America/New_York";
const two = (n) => String(n).padStart(2, "0");
// A moment as the value of a datetime-local input (the admin's own time zone), and back to stored UTC text.
const toLocalInput = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
const fromLocalInput = (v) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? `${d.toISOString().slice(0, 19)}Z` : ""; };
const whenText = (d, timeZone) => new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
const isScheduled = (post) => Boolean(post && post.published !== false && post.publish_at && new Date(post.publish_at).getTime() > Date.now());

const SCHEMAS = {
  blogs: {
    label: "Blogs",
    fields: [
      { k: "category", label: "Category", type: "text" },
      { k: "catColor", label: "Tag Color", type: "color" },
      { k: "title", label: "Title", type: "text" },
      { k: "published", label: "Publish on the website", type: "checkbox", onLabel: "Published", offLabel: "Draft" },
      { k: "publish_at", label: "Publication time — leave blank to publish now, or set a later time to schedule", type: "schedule" },
      { k: "slug", label: "URL slug — the page address after /blog/ (blank = made from the title)", type: "text" },
      { k: "resource_type", label: "Show under (Resources and Insights menu)", type: "select", options: [
        { value: "article", label: "Articles and insights" },
        { value: "guide", label: "Guides and checklists — guide" },
        { value: "checklist", label: "Guides and checklists — checklist" },
      ] },
      { k: "excerpt", label: "Excerpt", type: "textarea" },
      { k: "content", label: "Article body", type: "richtext" },
      { k: "author", label: "Author", type: "text" },
      { k: "date", label: "Date", type: "text" },
      { k: "read", label: "Read time", type: "text" },
      { k: "image", label: "Image", type: "image" },
      { k: "image_alt", label: "Image description for screen readers (blank = the title)", type: "text" },
      { k: "image_fit", label: "Cover picture", type: "select", options: [
        { value: "", label: "Fill the frame (photo)" },
        { value: "contain", label: "Show the whole picture on white (illustration)" },
      ] },
      { k: "company", label: "Company block under the article (optional; shown apart from the article text)", type: "richtext" },
      ...SEO_FIELDS,
    ],
  },
  testimonials: {
    label: "Testimonials",
    fields: [
      { k: "quote", label: "Quote", type: "textarea" },
      { k: "role", label: "Role", type: "text" },
      { k: "since", label: "Client since", type: "text" },
    ],
  },
  jobs: {
    label: "Job Listings",
    fields: [
      { k: "title", label: "Job Title", type: "text" },
      { k: "slug", label: "URL Slug (e.g. security-analyst)", type: "text" },
      { k: "category", label: "Category (e.g. Cybersecurity)", type: "text" },
      { k: "type", label: "Employment Type (e.g. Full Time)", type: "text" },
      { k: "location", label: "Location", type: "text" },
      { k: "published", label: "Visible on Careers page", type: "checkbox" },
      { k: "overview", label: "Overview", type: "textarea" },
      { k: "responsibilities", label: "What you'll do (one per line)", type: "list" },
      { k: "requirements", label: "Who you are (one per line)", type: "list" },
      { k: "preferred", label: "Preferred qualifications (one per line)", type: "list" },
      ...SEO_FIELDS,
    ],
  },
  "service-briefs": {
    label: "Service Briefs",
    fields: [
      { k: "title", label: "Title", type: "text" },
      { k: "service", label: "Service (filter label, e.g. Managed IT)", type: "text" },
      { k: "subtitle", label: "Subtitle (one line)", type: "text" },
      { k: "pages", label: "Page count (e.g. 2 pages)", type: "text" },
      { k: "summary", label: "Summary", type: "textarea" },
      { k: "points", label: "Key points (one per line)", type: "list" },
      { k: "cover", label: "Cover image (page 1 preview)", type: "image" },
      { k: "file", label: "Brief PDF", type: "pdf" },
      { k: "available", label: "Available for download", type: "checkbox" },
      ...SEO_FIELDS,
    ],
  },
  "case-studies": {
    label: "Case Studies",
    fields: [
      { k: "tag", label: "Tag (industry · service)", type: "text" },
      { k: "title", label: "Title", type: "text" },
      { k: "stat", label: "Stat highlight", type: "text" },
      { k: "summary", label: "Card summary (short, shown on cards)", type: "textarea" },
      { k: "body", label: "Summary / opening (one paragraph per line)", type: "textarea" },
      { k: "challenge", label: "The challenge", type: "textarea" },
      { k: "approach", label: "What we did", type: "textarea" },
      { k: "results", label: "Results (one per line)", type: "list" },
      { k: "quote", label: "Client quote (optional)", type: "textarea" },
      { k: "quote_author", label: "Quote attribution", type: "text" },
      { k: "image", label: "Image (optional)", type: "image" },
      { k: "pdf", label: "Case study PDF (optional, offered as a download)", type: "pdf" },
      ...SEO_FIELDS,
    ],
  },
};

const SITE_FIELDS = [
  { k: "hero_h1", label: "Hero heading" },
  { k: "hero_h2", label: "Hero subheading" },
  { k: "hero_paragraph", label: "Hero paragraph" },
  { k: "hero_cta", label: "Hero button label" },
  { k: "resources_heading", label: "Resources heading" },
  { k: "resources_sub", label: "Resources subtext" },
];

const Field = ({ f, value, onChange, testId }) => {
  const [uploading, setUploading] = useState(false);
  const doUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await api.post("/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      onChange(data.path);
    } catch (err) {
      alert(errMsg(err));
    } finally {
      setUploading(false);
    }
  };
  if (f.type === "image") {
    return (
      <div>
        <label className="block text-[12px] font-semibold text-slatesage mb-1">{f.label}</label>
        {value && <img src={imgUrl(value)} alt="" className="w-full h-40 object-cover mb-2 border border-powder" />}
        <label className="btn-outline cursor-pointer inline-flex" data-testid={`${testId}-upload`}>
          <span className="btn-arrow"><Upload size={14} /></span>
          <span>{uploading ? "Uploading..." : "Upload Image"}</span>
          <input type="file" accept="image/*" className="hidden" onChange={doUpload} data-testid={testId} />
        </label>
      </div>
    );
  }
  if (f.type === "pdf") {
    return (
      <div>
        <label className="block text-[12px] font-semibold text-slatesage mb-1">{f.label}</label>
        {value && <a href={imgUrl(value)} target="_blank" rel="noopener noreferrer" className="block text-[13px] text-navy underline mb-2 break-all" data-testid={`${testId}-link`}>View current PDF</a>}
        <label className="btn-outline cursor-pointer inline-flex" data-testid={`${testId}-upload`}>
          <span className="btn-arrow"><Upload size={14} /></span>
          <span>{uploading ? "Uploading..." : "Upload PDF"}</span>
          <input type="file" accept="application/pdf" className="hidden" onChange={doUpload} data-testid={testId} />
        </label>
      </div>
    );
  }
  if (f.type === "checkbox") {
    const on = value !== false;
    return (
      <label className="flex items-center gap-3 cursor-pointer select-none mt-6">
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[#0b3d91]" data-testid={testId} />
        <span className="text-[13px] font-semibold text-midnight">{f.label}</span>
        <span className={`eyebrow text-[10px] px-2 py-0.5 ${on ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`} data-testid={`${testId}-status`}>{on ? (f.onLabel || "Live") : (f.offLabel || "Hidden")}</span>
      </label>
    );
  }
  if (f.type === "list") {
    return (
      <div>
        <label className="block text-[12px] font-semibold text-slatesage mb-1">{f.label}</label>
        <textarea rows={4} value={Array.isArray(value) ? value.join("\n") : value || ""} onChange={(e) => onChange(e.target.value.split("\n"))} onBlur={(e) => onChange(e.target.value.split("\n").map((x) => x.trim()).filter(Boolean))} className="w-full border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid={testId} />
      </div>
    );
  }
  if (f.type === "select") {
    return (
      <div>
        <label className="block text-[12px] font-semibold text-slatesage mb-1">{f.label}</label>
        <select value={value || f.options[0].value} onChange={(e) => onChange(e.target.value)} className="w-full border border-powder bg-white px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid={testId} aria-label={f.label}>
          {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    );
  }
  if (f.type === "schedule") {
    // Stored as UTC text (2027-01-05T14:00:00Z). Edited here in the admin's own time zone; the note
    // also gives New York time, the company's time zone. The website decides what is public.
    const when = value ? new Date(value) : null;
    const valid = when && !Number.isNaN(when.getTime());
    const ahead = valid && when.getTime() > Date.now();
    return (
      <div>
        <label className="block text-[12px] font-semibold text-slatesage mb-1">{f.label}</label>
        <div className="flex flex-wrap items-center gap-2">
          <input type="datetime-local" value={valid ? toLocalInput(when) : ""} onChange={(e) => onChange(fromLocalInput(e.target.value))}
            className="border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid={testId} aria-label={f.label} />
          {value && <button type="button" onClick={() => onChange("")} className="text-[12.5px] font-semibold text-navy underline" data-testid={`${testId}-clear`}>Clear</button>}
          {ahead && <span className="eyebrow text-[10px] px-2 py-0.5 bg-[#fdf0d0] text-[#7a4f00]" data-testid={`${testId}-status`}>Scheduled</span>}
        </div>
        <p className="text-[12.5px] text-slatesage mt-1.5" data-testid={`${testId}-note`}>
          {!valid && "Blank: the article is public as soon as it is published."}
          {ahead && `Goes public by itself on ${whenText(when, NEW_YORK)} New York time (${whenText(when)} your time), if “Publish on the website” is ticked. Until then it is not on the website, in the sitemap or in llms.txt.`}
          {valid && !ahead && `This time has passed (${whenText(when, NEW_YORK)} New York time): the article is public if “Publish on the website” is ticked.`}
        </p>
      </div>
    );
  }
  if (f.type === "richtext") {
    return (
      <div>
        <label className="block text-[12px] font-semibold text-slatesage mb-1">{f.label}</label>
        <RichTextEditor value={value} onChange={onChange} testId={testId} />
      </div>
    );
  }
  return (
    <div>
      <label className="block text-[12px] font-semibold text-slatesage mb-1">{f.label}</label>
      {f.type === "textarea" ? (
        <textarea rows={3} value={value || ""} onChange={(e) => onChange(e.target.value)} className="w-full border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid={testId} aria-label={f.label} />
      ) : (
        <input type={f.type} value={value || ""} onChange={(e) => onChange(e.target.value)} className={`border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy ${f.type === "color" ? "h-10 w-20 p-1" : "w-full"}`} data-testid={testId} aria-label={f.label} />
      )}
    </div>
  );
};

const CollectionEditor = ({ name }) => {
  const schema = SCHEMAS[name];
  const [items, setItems] = useState([]);
  const load = useCallback(async () => {
    const { data } = await api.get(`/admin/content/${name}`);
    setItems((arr) => [...arr.filter((it) => it._new), ...data]);
  }, [name]);
  useEffect(() => { load(); }, [load]);

  const setField = (idx, k, v) => setItems((arr) => arr.map((it, i) => (i === idx ? { ...it, [k]: v } : it)));
  const addNew = () => setItems((arr) => [{ _new: true, ...(name === "blogs" ? { published: false } : {}) }, ...arr]);
  // Fields starting with "_" are editor-only state (e.g. the Word import summary) and are never saved.
  const forSave = (it) => Object.fromEntries(Object.entries(it).filter(([k]) => !k.startsWith("_") && k !== "id"));
  const save = async (idx, overrides = {}) => {
    const it = { ...items[idx], ...overrides };
    try {
      if (it._new || !it.id) {
        await api.post(`/content/${name}`, forSave(it));
        setItems((arr) => arr.filter((_, i) => i !== idx));
      } else {
        await api.put(`/content/${name}/${it.id}`, forSave(it));
      }
      await load();
    } catch (err) { alert(errMsg(err)); }
  };

  // Blogs: read a Word (.docx) article and open it as a ready-to-review draft.
  const wordInput = useRef(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const importWord = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true); setImportError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await api.post("/import/docx", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setItems((arr) => [{ _new: true, ...data.post, _import: { file: file.name, notes: data.notes || [], stats: data.stats || {} } }, ...arr]);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) { setImportError(errMsg(err)); }
    finally { setImporting(false); }
  };
  const remove = async (idx) => {
    const it = items[idx];
    if (!it.id) return setItems((arr) => arr.filter((_, i) => i !== idx));
    if (!window.confirm("Delete this item?")) return;
    try { await api.delete(`/content/${name}/${it.id}`); await load(); } catch (err) { alert(errMsg(err)); }
  };

  return (
    <div data-testid={`editor-${name}`}>
      <div className="flex items-center justify-between mb-5">
        <h2 className="font-serif text-[26px] text-midnight font-semibold">{schema.label}</h2>
        <div className="flex flex-wrap items-center gap-3">
          {name === "blogs" && (
            <>
              <button onClick={() => wordInput.current?.click()} disabled={importing} className="btn-outline" data-testid="import-word-blogs">
                <span className="btn-arrow"><FileText size={14} /></span><span>{importing ? "Reading Word file…" : "Import from Word"}</span>
              </button>
              <input ref={wordInput} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" onChange={importWord} data-testid="import-word-input" />
            </>
          )}
          <button onClick={addNew} className="btn-amber" data-testid={`add-${name}`}>
            <span className="btn-arrow"><Plus size={14} /></span><span>Add New</span>
          </button>
        </div>
      </div>
      {name === "blogs" && (
        <p className="text-slatesage text-[13px] -mt-2 mb-5" data-testid="import-word-help">
          To post an article, click <strong>Import from Word</strong> and choose the .docx file — the title, headings, links, lists and images are filled in for you
          (plus the SEO title, description and URL when the document includes a publishing brief). Or click <strong>Add New</strong> and paste the text into the article body.
          Check it, then click <strong>Save &amp; Publish</strong>.
        </p>
      )}
      {importError && <p className="mb-5 border border-red-200 bg-red-50 text-red-700 text-[13.5px] px-4 py-3" data-testid="import-word-error">{importError}</p>}
      <div className="space-y-5">
        {items.map((it, idx) => (
          <div key={it.id || idx} className="bg-white border border-powder p-5" data-testid={`item-${name}-${idx}`}>
            {it._import && (
              <div className="mb-4 border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13.5px] text-emerald-900" data-testid={`import-summary-${idx}`}>
                <p className="font-semibold flex items-center gap-2"><CheckCircle2 size={15} />Imported from {it._import.file} — not saved yet</p>
                <p className="mt-1">
                  {[
                    it._import.stats.words != null && `${Number(it._import.stats.words).toLocaleString()} words`,
                    it._import.stats.headings != null && `${it._import.stats.headings} headings`,
                    it._import.stats.links != null && `${it._import.stats.links} links`,
                    it._import.stats.images ? `${it._import.stats.images} images` : null,
                  ].filter(Boolean).join(" · ")}
                </p>
                {it._import.notes.length > 0 && <ul className="list-disc pl-5 mt-2 space-y-1">{it._import.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
                <p className="mt-2">Add a category and a cover image if you want them, check the article body below (you can edit it like a Word document), then <strong>Save &amp; Publish</strong>.</p>
              </div>
            )}
            {name === "blogs" && (it.title || it.slug) && (
              <p className="mb-4 text-[12.5px] text-slatesage break-all" data-testid={`blog-url-${idx}`}>
                Page address: <span className="font-mono text-midnight">{blogPath(it)}</span>
                {it.id && it.published !== false && !isScheduled(it) && (
                  <a href={blogPath(it)} target="_blank" rel="noopener noreferrer" className="ml-3 inline-flex items-center gap-1 text-navy underline">View page<ExternalLink size={12} /></a>
                )}
                {isScheduled(it) && (
                  <span className="ml-3 eyebrow text-[10px] px-2 py-0.5 bg-[#fdf0d0] text-[#7a4f00]" data-testid={`blog-scheduled-${idx}`}>
                    Scheduled: {whenText(new Date(it.publish_at), NEW_YORK)} New York time
                  </span>
                )}
              </p>
            )}
            <div className="grid sm:grid-cols-2 gap-4">
              {schema.fields.map((f) => (
                <div key={f.k} className={f.type === "textarea" || f.type === "image" || f.type === "list" || f.type === "pdf" || f.type === "richtext" || f.type === "schedule" ? "sm:col-span-2" : ""}>
                  <Field f={f} value={it[f.k]} onChange={(v) => setField(idx, f.k, v)} testId={`field-${name}-${idx}-${f.k}`} />
                </div>
              ))}
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={() => save(idx)} className="btn-amber" data-testid={`save-${name}-${idx}`}>
                <span className="btn-arrow"><Save size={14} /></span><span>{name === "blogs" && it.published === false ? "Save as Draft" : "Save"}</span>
              </button>
              {name === "blogs" && it.published === false && (
                <button onClick={() => save(idx, { published: true })} className="btn-amber" data-testid={`publish-${name}-${idx}`}>
                  <span className="btn-arrow"><Send size={14} /></span><span>Save &amp; Publish</span>
                </button>
              )}
              <button onClick={() => remove(idx)} className="btn-outline" data-testid={`delete-${name}-${idx}`}>
                <span className="btn-arrow"><Trash2 size={14} /></span><span>Delete</span>
              </button>
            </div>
          </div>
        ))}
        {items.length === 0 && <p className="text-slatesage">No items yet. Click "Add New".</p>}
      </div>
    </div>
  );
};

const SiteEditor = () => {
  const [doc, setDoc] = useState(null);
  useEffect(() => { api.get("/content-site").then(({ data }) => setDoc(data)); }, []);
  const save = async () => {
    try { const { data } = await api.put("/content-site", doc); setDoc(data); alert("Saved!"); }
    catch (err) { alert(errMsg(err)); }
  };
  if (!doc) return null;
  return (
    <div data-testid="editor-site">
      <h2 className="font-serif text-[26px] text-midnight font-semibold mb-5">Hero & Section Text</h2>
      <div className="bg-white border border-powder p-5 space-y-4 max-w-[720px]">
        {SITE_FIELDS.map((f) => (
          <div key={f.k}>
            <label className="block text-[12px] font-semibold text-slatesage mb-1">{f.label}</label>
            <textarea rows={2} value={doc[f.k] || ""} onChange={(e) => setDoc({ ...doc, [f.k]: e.target.value })} className="w-full border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid={`site-${f.k}`} />
          </div>
        ))}
        <button onClick={save} className="btn-amber" data-testid="save-site"><span className="btn-arrow"><Save size={14} /></span><span>Save</span></button>
      </div>
    </div>
  );
};

const EmailSettings = () => {
  const [s, setS] = useState(null);
  const [pwd, setPwd] = useState("");
  const [testTo, setTestTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const { data } = await api.get("/email-settings");
    setS(data); setTestTo(data.gmail_address || "");
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!s) return null;
  const set = (k) => (e) => setS((o) => ({ ...o, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const payload = { ...s };
      if (pwd.trim()) payload.smtp_password = pwd.trim(); else payload.smtp_password = "";
      const { data } = await api.put("/email-settings", payload);
      setS(data); setPwd("");
      setMsg({ ok: true, text: "Email settings saved" });
    } catch (err) { setMsg({ ok: false, text: errMsg(err) }); }
    finally { setBusy(false); }
  };

  const sendTest = async () => {
    setBusy(true); setMsg(null);
    try {
      const { data } = await api.post("/email-settings/test", { to_email: testTo });
      setMsg({ ok: true, text: data.message });
    } catch (err) { setMsg({ ok: false, text: errMsg(err) }); }
    finally { setBusy(false); }
  };

  return (
    <div data-testid="editor-email" className="max-w-[720px]">
      <h2 className="font-serif text-[26px] text-midnight font-semibold mb-2">Email &amp; Inquiry Notifications</h2>
      <p className="text-slatesage text-[14px] mb-6">Choose where new contact-form inquiries are delivered, and optionally auto-send a thank-you email to visitors. Both use the Gmail account configured below.</p>

      <div className="bg-white border border-powder p-5 space-y-4 mb-5" data-testid="notify-card">
        <label className="flex items-center gap-3 cursor-pointer" data-testid="notify-enabled-wrap">
          <input type="checkbox" checked={!!s.notify_enabled} onChange={set("notify_enabled")} className="w-4 h-4 accent-navy" data-testid="notify-enabled" />
          <span className="text-[14px] font-semibold text-midnight">Email me when a new inquiry arrives</span>
        </label>
        <div>
          <label className="block text-[12px] font-semibold text-slatesage mb-1">Send inquiries to</label>
          <input value={s.notify_email || ""} onChange={set("notify_email")} placeholder="you@yourcompany.com" className="w-full border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid="notify-email" />
          <p className="text-slatesage text-[12px] mt-1">Every inquiry is always saved in the Inquiries tab. When enabled, a copy with the full details is emailed here too.</p>
        </div>
      </div>

      <div className="bg-white border border-powder p-5 space-y-4">
        <label className="flex items-center gap-3 cursor-pointer" data-testid="email-enabled-wrap">
          <input type="checkbox" checked={!!s.enabled} onChange={set("enabled")} className="w-4 h-4 accent-navy" data-testid="email-enabled" />
          <span className="text-[14px] font-semibold text-midnight">Send a confirmation email to the visitor</span>
        </label>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[12px] font-semibold text-slatesage mb-1">Gmail address (sender)</label>
            <input value={s.gmail_address || ""} onChange={set("gmail_address")} placeholder="youraccount@gmail.com" className="w-full border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid="email-gmail" />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-slatesage mb-1">From name</label>
            <input value={s.from_name || ""} onChange={set("from_name")} placeholder="Intrinsic Technology Group" className="w-full border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid="email-fromname" />
          </div>
        </div>

        <div>
          <label className="block text-[12px] font-semibold text-slatesage mb-1">Gmail App Password {s.has_password && <span className="text-green-600 font-normal">(saved — leave blank to keep)</span>}</label>
          <input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder={s.has_password ? "•••• •••• •••• ••••" : "16-character app password"} className="w-full border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid="email-password" />
          <p className="text-slatesage text-[12px] mt-1">Create at myaccount.google.com/apppasswords (needs 2-Step Verification on).</p>
        </div>

        <div>
          <label className="block text-[12px] font-semibold text-slatesage mb-1">Subject</label>
          <input value={s.subject || ""} onChange={set("subject")} className="w-full border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid="email-subject" />
        </div>
        <div>
          <label className="block text-[12px] font-semibold text-slatesage mb-1">Message body</label>
          <textarea rows={8} value={s.body || ""} onChange={set("body")} className="w-full border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy font-mono" data-testid="email-body" />
        </div>

        {msg && <p className={`text-[13px] ${msg.ok ? "text-green-600" : "text-red-600"}`} data-testid="email-message">{msg.text}</p>}

        <div className="flex flex-wrap gap-3 pt-1">
          <button onClick={save} disabled={busy} className="btn-amber" data-testid="email-save"><span className="btn-arrow"><Save size={14} /></span><span>{busy ? "Saving..." : "Save Settings"}</span></button>
          <div className="flex items-center gap-2">
            <input value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="test@email.com" className="border border-powder px-3 py-2 text-[14px] focus:outline-none focus:border-navy" data-testid="email-test-to" />
            <button onClick={sendTest} disabled={busy} className="btn-outline" data-testid="email-test-send"><span className="btn-arrow"><Send size={14} /></span><span>Send Test</span></button>
          </div>
        </div>
      </div>
    </div>
  );
};

const InquiriesView = ({ applications = false, selectedId }) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  // Submissions the spam filter held back (backend/inquiry_guard.py). They are kept apart for 30 days.
  const [spam, setSpam] = useState(false);
  const [heldCount, setHeldCount] = useState(0);
  const kind = applications ? 'applications' : 'inquiries';
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [inbox, held] = await Promise.all([api.get('/inquiries', { params: { kind } }), api.get('/inquiries', { params: { kind, spam: true } })]);
      setItems(spam ? held.data : inbox.data); setHeldCount(held.data.length);
    }
    catch (err) { setError(errMsg(err)); }
    finally { setLoading(false); }
  }, [kind, spam]);
  const move = async (id, action) => {
    try { await api.post(`/inquiries/${id}/${action}`); await load(); } catch (err) { setError(errMsg(err)); }
  };
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!loading && selectedId) document.getElementById(`submission-${selectedId}`)?.scrollIntoView({ block: 'start' });
  }, [loading, selectedId]);
  const remove = async (id) => {
    if (!window.confirm(`Delete this ${spam ? 'held submission' : applications ? 'application' : 'inquiry'}? This cannot be undone.`)) return;
    try { await api.delete(`/inquiries/${id}`); await load(); } catch (err) { setError(errMsg(err)); }
  };
  const filtered = items.filter(item => [item.name, item.email, item.company, item.details?.role].filter(Boolean).join(' ').toLowerCase().includes(search.toLowerCase().trim()));
  const EmptyIcon = applications ? FileUser : Inbox;
  return <div data-testid={`editor-${kind}`}>
    <h2 className="font-semibold text-[28px] mb-2">{applications ? 'Job applications' : 'Inquiries'}</h2>
    <p className="text-sm text-slate-500 mb-6">{applications ? 'Meet the people who want to be part of your team.' : 'Contact requests and assessment submissions, all in one place.'}</p>
    <div className="ad-submission-tools">
      <div className="ad-submission-search"><Search size={16} /><input aria-label={`Search ${kind}`} placeholder={applications ? 'Search name, email, or role…' : 'Search name, email, or company…'} value={search} onChange={e => setSearch(e.target.value)} data-testid={`${kind}-search`} /></div>
      <span className="ad-submission-count" data-testid={`${kind}-count`}>{loading ? 'Loading…' : `${filtered.length} ${spam ? 'held as spam' : kind}${items.length === 1000 ? ' · latest 1,000 records' : ''}`}</span>
      <button className="ad-button" onClick={() => setSpam(value => !value)} aria-pressed={spam} data-testid={`${kind}-spam-toggle`}>{spam ? <><Inbox size={14} />Back to inbox</> : <><ShieldAlert size={14} />Spam ({heldCount})</>}</button>
      <button className="ad-button" onClick={load} disabled={loading} data-testid={`${kind}-refresh`}><RefreshCw size={14} />Refresh</button>
    </div>
    {spam && <p className="text-sm text-slate-500 mb-4" data-testid={`${kind}-spam-note`}>Held by the spam filter. No email was sent for these. They are deleted automatically 30 days after they arrive. If one is real, choose “Not spam” to move it to the inbox.</p>}
    {error && <p className="ad-error mb-4" role="alert" data-testid={`${kind}-error`}>{error}</p>}
    {loading ? <p className="text-slate-500 text-sm" data-testid={`${kind}-loading`}>Loading submissions…</p> : !filtered.length ? <div className="ad-panel ad-empty" data-testid={`${kind}-empty`}><EmptyIcon size={28} /><strong>{search ? 'No matching submissions' : spam ? 'Nothing held as spam' : `No ${kind} yet`}</strong><p>{search ? 'Try another name or email address.' : spam ? 'Submissions the spam filter holds back will appear here.' : applications ? 'New candidates will appear here when they apply on your Careers page.' : 'New contact and assessment submissions will appear here.'}</p></div> : <div className="space-y-4">
      {filtered.map(it => <article id={`submission-${it.id}`} key={it.id} data-testid={`inquiry-${it.id}`} className={`ad-submission-card ${selectedId === it.id ? 'is-highlighted' : ''}`}>
        <div className="ad-submission-heading"><div><p className="ad-submission-name">{it.name}<span className={`ad-badge ${applications ? 'ad-badge-amber' : 'ad-badge-teal'}`}>{applications ? 'Application' : it.type === 'assessment' ? 'Assessment' : 'Contact'}</span></p>
          <div className="ad-submission-meta"><a href={`mailto:${it.email}`} data-testid={`inquiry-email-${it.id}`}>{it.email}</a>{it.phone && <span>{it.phone}</span>}{it.company && <span>{it.company}</span>}<time dateTime={it.created_at}>{new Date(it.created_at).toLocaleString()}</time></div></div>
          <div className="flex items-center gap-2 shrink-0">
            {spam ? <button onClick={() => move(it.id, 'not-spam')} className="ad-button" data-testid={`inquiry-not-spam-${it.id}`}><Undo2 size={13} />Not spam</button>
              : <button onClick={() => move(it.id, 'spam')} className="ad-button" data-testid={`inquiry-spam-${it.id}`} title="Move to spam and hold future submissions from this sender"><ShieldAlert size={13} />Spam</button>}
            <button onClick={() => remove(it.id)} className="ad-delete-button" data-testid={`inquiry-delete-${it.id}`} aria-label={`Delete submission from ${it.name}`}><Trash2 size={17} /></button>
          </div></div>
        {it.spam && <p className="text-xs text-slate-500 mt-2" data-testid={`inquiry-reasons-${it.id}`}>Held because: {(it.spam.reasons || []).join(', ')}.</p>}
        {it.details && <div className="ad-submission-details">{Object.entries(it.details).filter(([, value]) => value).map(([key, value]) => key === 'resume' ? <a key={key} href={imgUrl(value)} target="_blank" rel="noreferrer" className="ad-text-link" data-testid={`inquiry-resume-${it.id}`}>Download résumé</a> : <span key={key}><strong className="capitalize">{key.replace(/_/g, ' ')}: </strong>{String(value)}</span>)}</div>}
        {it.message && <p className="ad-submission-message">{it.message}</p>}
      </article>)}
    </div>}
  </div>;
};

const ChangePasswordModal = ({ onClose }) => {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setMsg(null);
    if (next !== confirm) { setMsg({ ok: false, text: "New passwords do not match" }); return; }
    if (next.length < 6) { setMsg({ ok: false, text: "New password must be at least 6 characters" }); return; }
    setLoading(true);
    try {
      await api.post("/auth/change-password", { current_password: current, new_password: next });
      setMsg({ ok: true, text: "Password updated successfully" });
      setCurrent(""); setNext(""); setConfirm("");
      setTimeout(() => onClose(), 1200);
    } catch (err) {
      setMsg({ ok: false, text: errMsg(err) });
    } finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 px-4" data-testid="change-password-modal" onClick={onClose}>
      <div className="w-full max-w-[440px] bg-white p-8 shadow-2xl relative" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} className="absolute top-4 right-4 text-slatesage hover:text-midnight" data-testid="change-password-close" aria-label="Close"><X size={20} /></button>
        <div className="inline-flex items-center justify-center w-11 h-11 bg-navy text-white mb-4"><KeyRound size={20} /></div>
        <h2 className="font-serif text-midnight text-[24px] font-semibold">Change Password</h2>
        <p className="text-slatesage text-[13px] mt-1 mb-5">Update the admin account password.</p>
        <form onSubmit={submit} className="space-y-4">
          <input data-testid="cp-current" type="password" autoComplete="current-password" required placeholder="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} className="w-full border border-powder px-4 py-3 text-[15px] focus:outline-none focus:border-navy" />
          <input data-testid="cp-new" type="password" autoComplete="new-password" required placeholder="New password" value={next} onChange={(e) => setNext(e.target.value)} className="w-full border border-powder px-4 py-3 text-[15px] focus:outline-none focus:border-navy" />
          <input data-testid="cp-confirm" type="password" autoComplete="new-password" required placeholder="Confirm new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="w-full border border-powder px-4 py-3 text-[15px] focus:outline-none focus:border-navy" />
          {msg && <p className={`text-[13px] ${msg.ok ? "text-green-600" : "text-red-600"}`} data-testid="cp-message">{msg.text}</p>}
          <button data-testid="cp-submit" disabled={loading} className="btn-amber w-full justify-center">
            <span className="btn-arrow"><Save size={14} /></span>
            <span>{loading ? "Updating..." : "Update Password"}</span>
          </button>
        </form>
      </div>
    </div>
  );
};

const AdminDashboard = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get('tab');
  const tab = ADMIN_TABS.includes(requestedTab) ? requestedTab : 'overview';
  const setTab = (key, selectedId) => setParams({ ...(key === 'overview' ? {} : { tab: key }), ...(selectedId ? { submission: selectedId } : {}) });
  const [ready, setReady] = useState(false);
  const [showPwd, setShowPwd] = useState(false);

  useEffect(() => {
    if (!getToken()) { navigate("/admin/login"); return; }
    api.get("/auth/me").then(() => setReady(true)).catch(() => { clearToken(); navigate("/admin/login"); });
  }, [navigate]);

  const logout = () => { clearToken(); navigate("/admin/login"); };
  if (!ready) return null;

  return (
    <>
      <AdminLayout tab={tab} onSelect={setTab} onPassword={() => setShowPwd(true)} onLogout={logout}>
        {tab === 'overview' ? <AdminOverview onSelect={setTab} /> : tab === 'visitors' ? <AdminVisitors /> : tab === 'custom-css' ? <CustomCssPanel /> : tab === 'migration' ? <MigrationPanel /> : tab === "typography" ? <div className="bg-white border border-powder rounded-lg p-4 sm:p-7"><TypographySettings /></div> : tab === "site" ? <SiteEditor /> : tab === "inquiries" || tab === 'applications' ? <InquiriesView key={tab} applications={tab === 'applications'} selectedId={params.get('submission')} /> : tab === "feedback" ? <FeedbackView /> : tab === "email" ? <EmailSettings /> : tab === "seo" ? <SeoManager /> : tab === "modes" ? <ModesView /> : <CollectionEditor name={tab} key={tab} />}
      </AdminLayout>
      {showPwd && <ChangePasswordModal onClose={() => setShowPwd(false)} />}
    </>
  );
};

export default AdminDashboard;
