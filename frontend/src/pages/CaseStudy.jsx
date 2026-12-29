import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, ArrowDown, Maximize2, Minimize2, X } from "lucide-react";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { ScrollProgress, Reveal } from "../components/common";
import { api, imgUrl, API } from "../lib/api";
import { slugify, caseSlug, casePath } from "../lib/slug";
import { usePageSeo } from "../lib/SeoContext";
import { fitTitle, fitDescription } from "../lib/seoText";

const FALLBACK_ART = ["/images/cases/case-bi.webp", "/images/cases/case-crm.webp", "/images/cases/case-m365.webp"];

const paras = (text) => String(text || "").split(/\n+/).filter(Boolean);

// Copy may carry links written as [text](address). Addresses on this website become in-site links.
const OWN_SITE = /^https?:\/\/(www\.)?intrinsicamerica\.com/i;
const rich = (text) => {
  const str = String(text || "");
  const out = []; const re = /\[([^\]]+)\]\(([^)\s]+)\)/g; let last = 0; let m;
  while ((m = re.exec(str))) {
    if (m.index > last) out.push(str.slice(last, m.index));
    const href = m[2].replace(OWN_SITE, "") || "/";
    out.push(href.startsWith("/")
      ? <Link key={m.index} to={href} className="cs-link">{m[1]}</Link>
      : <a key={m.index} href={href} target="_blank" rel="noopener noreferrer" className="cs-link">{m[1]}</a>);
    last = re.lastIndex;
  }
  if (!out.length) return str;
  if (last < str.length) out.push(str.slice(last));
  return out;
};

const Block = ({ label, children, testId }) => (
  <Reveal className="mt-11" data-testid={testId}>
    <h2 className="font-serif font-semibold text-[22px] sm:text-[25px] leading-snug text-royal">{label}</h2>
    <div className="text-[#2e3745] text-[16.5px] leading-[1.8] space-y-5 mt-4">{children}</div>
  </Reveal>
);

/* ---- Free sections ----
   A case study can carry `sections` instead of the fixed Challenge / Solution / Results blocks:
   [{ heading, level (2-4), id?, divider?, blocks: [{type: "p" | "list" | "table", ...}] }].
   The same data is written to the page source by backend/ssr_render.py. */
// Heading sizes and fonts come from the site typography settings (h2 = section heading,
// h3 and h4 = subheading). Level 3 is set apart as a ruled, upper-case label so the three
// levels still read differently.
const HEADING_CLASS = {
  2: "font-serif font-semibold text-[22px] sm:text-[25px] leading-snug text-royal",
  3: "font-sans font-bold text-[15px] uppercase tracking-[0.12em] text-navy",
  4: "font-sans font-bold text-[15px] text-navy",
};
const SECTION_GAP = { 2: "mt-11", 3: "mt-12 pt-8 border-t border-powder/70", 4: "mt-7" };

const ListItemText = ({ item }) => (
  typeof item === "string" ? item : <><strong className="font-semibold text-midnight">{item.lead}:</strong> {item.text}</>
);
const itemKey = (item) => (typeof item === "string" ? item : item.lead);

const SectionList = ({ block }) => {
  if (block.style === "cards") {
    return (
      <ul className="grid sm:grid-cols-2 gap-4">
        {block.items.map((item) => (
          <li key={itemKey(item)} className="p-5 text-[#2e3745] text-[15.5px] leading-[1.65] border-l-2 border-[#f2a91c]" style={{ backgroundColor: "#f7f4ee" }}>
            <ListItemText item={item} />
          </li>
        ))}
      </ul>
    );
  }
  if (block.ordered) {
    return (
      <ol className="space-y-4">
        {block.items.map((item, n) => (
          <li key={itemKey(item)} className="flex gap-4">
            <span className="mt-[3px] flex h-7 w-7 shrink-0 items-center justify-center bg-navy text-white font-sans font-bold text-[13px]" aria-hidden="true">{n + 1}</span>
            <span><ListItemText item={item} /></span>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ul className="space-y-2.5">
      {block.items.map((item) => (
        <li key={itemKey(item)} className="relative pl-5">
          <span className="absolute left-0 top-[0.72em] h-[6px] w-[6px] bg-[#f2a91c]" aria-hidden="true" />
          <ListItemText item={item} />
        </li>
      ))}
    </ul>
  );
};

const SectionTable = ({ block, label }) => {
  const [first, ...rest] = block.columns;
  return (
    <>
      {/* Phones: one card per row, so no sideways scrolling */}
      <div className="md:hidden" data-testid="case-study-table-cards">
        <p className="font-sans font-bold text-[11.5px] tracking-[0.1em] uppercase text-slatesage">{block.columns.join(" / ")}</p>
        <ul className="mt-3 space-y-3">
          {block.rows.map((row) => (
            <li key={row[0]} className="border-t-[3px] border-navy p-4" style={{ backgroundColor: "#f7f4ee" }}>
              <p data-type-role="none" className="font-sans font-bold text-[16px] leading-snug text-midnight">{row[0]}</p>
              {rest.map((col, i) => (
                <p key={col} className="text-[15px] leading-[1.65] text-[#2e3745] mt-2">
                  {rest.length > 1 && <strong className="font-semibold text-midnight">{col}: </strong>}{row[i + 1]}
                </p>
              ))}
            </li>
          ))}
        </ul>
      </div>
      <div className="hidden md:block">
        <table className="w-full text-left border-collapse" aria-label={label} data-testid="case-study-table">
          <thead>
            <tr className="bg-navy text-white">
              <th scope="col" className="px-4 py-3 text-[12.5px] font-bold uppercase tracking-[0.08em]">{first}</th>
              {rest.map((col) => <th key={col} scope="col" className="px-4 py-3 text-[12.5px] font-bold uppercase tracking-[0.08em]">{col}</th>)}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row) => (
              <tr key={row[0]} className="border-b border-powder/70 align-top">
                {row.map((cell, i) => (i === 0
                  ? <th key={i} scope="row" className={`px-4 py-4 font-semibold text-[15px] leading-[1.5] text-midnight ${rest.length > 1 ? "w-[22%]" : "w-[32%]"}`}>{cell}</th>
                  : <td key={i} className="px-4 py-4 text-[15px] leading-[1.65] text-[#2e3745]">{cell}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};

/* ---- Exhibits ----
   A supporting document shown inside the story: {type: "exhibit", number, title, text, image, alt,
   width, height, display: "wide" | "compact"}. "wide" fills the column; "compact" is a preview
   beside its caption. The whole document is always shown (never cropped) and opens in a viewer
   at full size. Without JavaScript the control is a plain link to the picture. */
const Exhibit = ({ ex, onOpen }) => {
  const src = imgUrl(ex.image);
  const open = (e) => { e.preventDefault(); onOpen(ex, e.currentTarget); };
  return (
    <figure className={`cs-exhibit ${ex.display === "wide" ? "cs-exhibit--wide" : "cs-exhibit--compact"}`} data-testid={`case-study-exhibit-${ex.number}`}>
      <a href={src} onClick={open} className="cs-exhibit-frame" aria-haspopup="dialog" aria-label={`View full document: ${ex.title}`} data-testid={`case-study-exhibit-frame-${ex.number}`}>
        <img src={src} alt={ex.alt} width={ex.width} height={ex.height} loading="lazy" decoding="async" />
      </a>
      <figcaption>
        <p className="cs-exhibit-caption" data-type-role="small" data-testid={`case-study-exhibit-caption-${ex.number}`}><strong>{ex.title}</strong> {ex.text}</p>
        <a href={src} onClick={open} className="cs-exhibit-open" aria-haspopup="dialog" data-testid={`case-study-exhibit-open-${ex.number}`}>
          <Maximize2 size={14} aria-hidden="true" /><span>View full document</span>
        </a>
      </figcaption>
    </figure>
  );
};

// The full-size viewer: a dialog over the page. Esc or Close returns to where the reader was.
const ExhibitViewer = ({ ex, onClose }) => {
  const closeRef = useRef(null);
  const boxRef = useRef(null);
  const [actual, setActual] = useState(false);

  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
      if (e.key !== "Tab") return;
      const items = boxRef.current ? [...boxRef.current.querySelectorAll("button, a[href]")] : [];
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = before; document.removeEventListener("keydown", onKey); };
  }, [onClose]);

  // Rendered on <body>, outside the page's own layout and text styles.
  return createPortal(
    <div className="cs-viewer" role="dialog" aria-modal="true" aria-label={ex.title} ref={boxRef} data-testid="case-study-exhibit-viewer"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cs-viewer-bar">
        <p className="cs-viewer-title" data-type-role="none">{ex.title}</p>
        <div className="cs-viewer-actions">
          <button type="button" className="cs-viewer-btn" onClick={() => setActual((v) => !v)} aria-pressed={actual} data-testid="case-study-exhibit-zoom">
            {actual ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
            <span>{actual ? "Fit to width" : "Actual size"}</span>
          </button>
          <button type="button" className="cs-viewer-btn cs-viewer-close" onClick={onClose} ref={closeRef} data-testid="case-study-exhibit-close">
            <X size={16} aria-hidden="true" /><span>Close</span>
          </button>
        </div>
      </div>
      <div className={`cs-viewer-stage ${actual ? "is-actual" : ""}`} data-testid="case-study-exhibit-stage" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <img src={imgUrl(ex.image)} alt={ex.alt} width={ex.width} height={ex.height} data-testid="case-study-exhibit-full" />
      </div>
      <p className="cs-viewer-caption" data-type-role="none"><strong>{ex.title}</strong> {ex.text}</p>
    </div>,
    document.body
  );
};

const Section = ({ sec, index, afterDivider, onOpenExhibit }) => {
  const level = Math.min(Math.max(Number(sec.level) || 2, 2), 4);
  const Heading = `h${level}`;
  const blocks = sec.blocks || [];
  const wrap = sec.divider ? "mt-16 pt-12 border-t-2 border-navy scroll-mt-[calc(var(--nav-h)+12px)]" : afterDivider ? "mt-8" : SECTION_GAP[level];
  return (
    <Reveal className={wrap} id={sec.id || undefined} data-testid={`case-study-section-${index}`}>
      <Heading className={sec.divider ? "font-serif font-semibold text-[28px] sm:text-[34px] leading-tight text-royal" : HEADING_CLASS[level]}>{sec.heading}</Heading>
      {blocks.length > 0 && (
        <div className="text-[#2e3745] text-[16.5px] leading-[1.8] space-y-5 mt-4">
          {blocks.map((b, i) => {
            if (b.type === "p") return <p key={i}>{rich(b.text)}</p>;
            if (b.type === "exhibit") return <Exhibit key={i} ex={b} onOpen={onOpenExhibit} />;
            if (b.type === "list") return <SectionList key={i} block={b} />;
            if (b.type === "table") return <SectionTable key={i} block={b} label={sec.heading} />;
            return null;
          })}
        </div>
      )}
    </Reveal>
  );
};

export default function CaseStudy() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [viewer, setViewer] = useState(null);           // the exhibit open in the viewer
  const opener = useRef(null);                          // the control that opened it (focus returns there)
  const openExhibit = useCallback((ex, from) => { opener.current = from; setViewer(ex); }, []);
  const closeExhibit = useCallback(() => {
    setViewer(null);
    const from = opener.current;
    if (from) window.requestAnimationFrame(() => from.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    api.get("/content/case-studies").then(({ data }) => setList(data || [])).catch(() => setList([]));
  }, []);

  const all = list || [];
  const cs = all.find((c) => caseSlug(c) === slug)
    || all.find((c) => slugify(c.title) === slug || c.id === slug || c.previous_titles?.some((title) => slugify(title) === slug));
  const ownSlug = cs ? caseSlug(cs) : "";
  const others = all.filter((c) => c !== cs).slice(0, 3);
  const hero = cs?.image ? imgUrl(cs.image) : FALLBACK_ART[Math.max(all.indexOf(cs), 0) % 3];
  const sections = Array.isArray(cs?.sections) ? cs.sections : [];
  const fullAnchor = sections.find((s) => s.divider && s.id)?.id;
  const ogImage = cs ? (cs.og_image ? imgUrl(cs.og_image) : `${API}/og/case-studies/${ownSlug}.png`) : "";

  // A case study with its own address (slug) has only that one: its title-based address moves there.
  useEffect(() => {
    if (cs?.slug && ownSlug && slug !== ownSlug) navigate(`/case-studies/${ownSlug}`, { replace: true });
  }, [cs, ownSlug, slug, navigate]);

  usePageSeo(cs ? {
    title: fitTitle(cs.seo_title || cs.title),
    titleExact: true,
    // A description written for the page is used as written; one taken from the page's text is fitted.
    description: cs.seo_description ? String(cs.seo_description).replace(/\s+/g, " ").trim().slice(0, 300) : fitDescription(cs.geo_summary || cs.summary || cs.body),
    keywords: cs.seo_keywords || cs.tag,
    image: ogImage,
    type: "article",
    robots: cs.seo_noindex ? "noindex, nofollow" : undefined,
    jsonLd: [{
      "@context": "https://schema.org",
      "@type": "Article",
      headline: cs.title || cs.seo_title,
      description: cs.seo_description || cs.geo_summary || cs.summary,
      image: ogImage,
      datePublished: cs.created_at || undefined,
      dateModified: cs.updated_at || cs.created_at || undefined,
      author: { "@type": "Organization", name: "Intrinsic Technology Group" },
      publisher: { "@type": "Organization", name: "Intrinsic Technology Group" },
      articleSection: cs.tag || undefined,
    }],
  } : null);

  return (
    <div className="bg-white page-in" data-testid="case-study-page">
      <ScrollProgress />
      <Navbar />
      <main className="pt-[var(--nav-h)]">
        {list && !cs ? (
          <section className="container-x py-24 text-center" data-testid="case-study-missing">
            <h1 className="font-serif font-semibold text-[32px] text-royal">This case study is not published yet.</h1>
            <Link to="/resources#case-studies" className="btn-amber mt-8 inline-flex"><span>Back to Resources and Insights</span><span className="btn-arrow"><ArrowRight size={14} /></span></Link>
          </section>
        ) : cs ? (
          <>
            {/* Header — category + title (Thrive-style) */}
            <section className="no-hero-fill pt-6 lg:pt-10" data-testid="case-study-header">
              <div className="mx-auto w-full max-w-[1000px] px-6 lg:px-10">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-sans">
                  <Link to="/resources#case-studies" className="font-bold tracking-[0.14em] uppercase text-navy hover:text-royal transition-colors" data-testid="case-study-back">Case Studies</Link>
                  {cs.tag && <span className="text-slatesage">/ {cs.tag}</span>}
                </div>
                <Reveal>
                  <h1 className="font-serif font-semibold text-[34px] sm:text-[46px] leading-[1.07] text-royal mt-5" data-testid="case-study-title">{cs.title}</h1>
                </Reveal>
              </div>
            </section>

            {/* Hero image band */}
            <section className="mt-8 lg:mt-10" data-testid="case-study-hero">
              <div className="mx-auto w-full max-w-[1000px] px-6 lg:px-10">
                <Reveal>
                  <div className="w-full flex items-center justify-center overflow-hidden" style={{ backgroundColor: cs.heroBg || "#eef2f8" }}>
                    <img src={hero} alt={cs.image_alt || cs.title} className="w-full h-auto object-contain" data-testid="case-study-image" />
                  </div>
                </Reveal>
              </div>
            </section>

            {/* Body */}
            <section className={`mt-8 lg:mt-10 ${cs.closing ? "pb-12 lg:pb-14" : "pb-4"}`} data-testid="case-study-body">
              <div className="mx-auto w-full max-w-[1000px] px-6 lg:px-10">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-7 border-b border-powder/70">
                  <div className="flex items-center gap-4">
                    <span className="inline-flex shrink-0 items-center whitespace-nowrap bg-navy text-white font-sans font-bold text-[11px] tracking-[0.12em] uppercase px-3 py-1.5" data-testid="case-study-tag">Case Study</span>
                    {cs.stat && <span className="font-sans font-bold text-[13px] tracking-[0.08em] uppercase text-midnight" data-testid="case-study-stat">{cs.stat}</span>}
                  </div>
                </div>

                <div className="mt-8" data-testid="case-study-intro">
                  {paras(cs.body).map((p, i) => (
                    <p key={i} className={i === 0 ? "font-serif text-royal text-[20px] sm:text-[23px] leading-[1.5] font-medium" : "text-[#2e3745] text-[16.5px] leading-[1.8] mt-5"}>{p}</p>
                  ))}
                </div>

                {fullAnchor && (
                  <a
                    href={`#${fullAnchor}`}
                    onClick={(e) => { e.preventDefault(); document.getElementById(fullAnchor)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                    className="group mt-7 inline-flex items-center gap-2 font-sans font-semibold text-[14px] text-navy hover:text-royal transition-colors"
                    data-testid="case-study-jump"
                  >
                    <span className="pb-1 border-b-2 border-[#f2a91c]">Read the full case study</span>
                    <ArrowDown size={15} aria-hidden="true" className="transition-transform duration-300 group-hover:translate-y-0.5" />
                  </a>
                )}

                {sections.map((sec, i) => <Section key={`${sec.heading}-${i}`} sec={sec} index={i} afterDivider={i > 0 && Boolean(sections[i - 1].divider)} onOpenExhibit={openExhibit} />)}

                {cs.challenge && <Block label="The Challenge" testId="case-study-challenge">{paras(cs.challenge).map((p, i) => <p key={i}>{p}</p>)}</Block>}
                {cs.approach && <Block label="The Solution and Impact" testId="case-study-approach">{paras(cs.approach).map((p, i) => <p key={i}>{p}</p>)}</Block>}

                {(cs.results || []).length > 0 && (
                  <Reveal className="mt-11" data-testid="case-study-results">
                    <h2 className="font-serif font-semibold text-[22px] sm:text-[25px] leading-snug text-royal">Results</h2>
                    <ul className="mt-5 grid sm:grid-cols-2 gap-4">
                      {cs.results.map((r) => (
                        <li key={r} className="p-5 text-[#2e3745] text-[15.5px] leading-[1.65] border-l-2 border-[#f2a91c]" style={{ backgroundColor: "#f7f4ee" }}>{r}</li>
                      ))}
                    </ul>
                  </Reveal>
                )}

                {cs.quote && (
                  <Reveal className="mt-11" data-testid="case-study-quote">
                    <div className="border-l-[3px] border-[#f2a91c] pl-6">
                      <p className="font-serif italic text-royal text-[22px] sm:text-[24px] leading-[1.5]">“{cs.quote}”</p>
                      {cs.quote_author && <p className="text-midnight text-[14px] font-semibold mt-4">~ {cs.quote_author}</p>}
                    </div>
                  </Reveal>
                )}

                {cs.cta?.title && (
                  <Reveal className="mt-14" data-testid="case-study-cta">
                    <div className="p-7 sm:p-9 border-l-[3px] border-[#f2a91c]" style={{ backgroundColor: "#f7f4ee" }}>
                      <h2 className="font-serif font-semibold text-[22px] sm:text-[25px] leading-snug text-royal">{cs.cta.title}</h2>
                      <p className="text-[#2e3745] text-[16.5px] leading-[1.8] mt-3">
                        <Link to={cs.cta.to || "/contact"} className="font-semibold text-navy underline underline-offset-4 hover:text-royal transition-colors" data-testid="case-study-cta-link">{cs.cta.link_text}</Link>{" "}{cs.cta.text}
                      </p>
                    </div>
                  </Reveal>
                )}

                {(cs.related || []).length > 0 && (
                  <Reveal className="mt-11" data-testid="case-study-related">
                    <p className="eyebrow text-[#c07f11]">Related</p>
                    <ul className="mt-5 grid sm:grid-cols-3 gap-4">
                      {cs.related.map((r, i) => (
                        <li key={r.to}>
                          <Link to={r.to} className="group flex h-full flex-col border border-powder/70 p-5 transition-all duration-300 hover:-translate-y-1 hover:border-navy/30" data-testid={`case-study-related-${i}`}>
                            {r.kind && <span className="font-sans font-bold text-[11.5px] tracking-[0.12em] uppercase text-[#a16a07]">{r.kind}</span>}
                            <span className="font-serif text-[18px] leading-snug text-midnight mt-2 group-hover:text-navy transition-colors">{r.label}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </Reveal>
                )}

                <Reveal className="mt-14 pt-10 border-t border-powder/70" data-testid="case-study-about">
                  <h2 className="font-serif font-semibold text-[21px] text-midnight">About Intrinsic Technology Group</h2>
                  {cs.about ? paras(cs.about).map((p, i) => (
                    <p key={i} className="text-[#2e3745] text-[15px] leading-[1.75] mt-4" data-testid={i === 0 ? "case-study-about-copy" : `case-study-about-copy-${i}`}>{rich(p)}</p>
                  )) : (
                    <p className="text-[#2e3745] text-[15px] leading-[1.75] mt-4" data-testid="case-study-about-copy">
                      Intrinsic Technology Group provides managed IT services, cybersecurity, cloud services, infrastructure
                      management, endpoint protection, managed print, help desk services, and onsite IT support to small and
                      midsize organizations. Headquartered in New York City, Intrinsic Technology Group works with businesses across healthcare,
                      financial services, legal, construction, nonprofit, and retail sectors through a coordinated technology
                      relationship that reduces the cost and complexity of working with multiple vendors. Intrinsic Technology
                      Group is a proud women-owned and minority-owned business.
                    </p>
                  )}
                  {/* Closing line of the copy, with its link(s): the page's call to action */}
                  {cs.closing && <p className="cs-closing font-serif font-medium text-royal text-[18px] sm:text-[20px] leading-[1.5]" data-testid="case-study-closing">{rich(cs.closing)}</p>}
                  {cs.contact_phone && (
                    <p className="text-[#2e3745] text-[15px] leading-[1.75] mt-4" data-testid="case-study-contact">
                      Contact us at <a href={`tel:${cs.contact_phone.replace(/[^+\d]/g, "")}`} className="text-navy underline underline-offset-4 hover:text-royal transition-colors" data-testid="case-study-phone">{cs.contact_phone}</a>
                      {cs.contact_linkedin && <> or follow us on <a href={cs.contact_linkedin} target="_blank" rel="noopener noreferrer" className="text-navy underline underline-offset-4 hover:text-royal transition-colors" data-testid="case-study-linkedin">@LinkedIn</a></>}.
                    </p>
                  )}
                </Reveal>

              </div>
            </section>

            {others.length > 0 && (
              <section className="py-12 lg:py-16 border-t border-powder/60" data-testid="case-study-more">
                <div className="container-x">
                  <p className="eyebrow text-[#c07f11] mb-8">More client results</p>
                  <div className="grid md:grid-cols-3 gap-6">
                    {others.map((o, i) => (
                      <Link key={o.id} to={casePath(o)} className="group border border-powder/70 p-6 transition-all duration-300 hover:-translate-y-1.5 hover:border-navy/30" data-testid={`case-study-more-${i}`}>
                        {o.stat && <p className="font-sans font-bold text-[12.5px] tracking-[0.1em] uppercase text-royal">{o.stat}</p>}
                        <h3 className="font-serif text-[20px] text-midnight mt-3 leading-snug group-hover:text-navy transition-colors">{o.title}</h3>
                      </Link>
                    ))}
                  </div>
                </div>
              </section>
            )}
            {viewer && <ExhibitViewer ex={viewer} onClose={closeExhibit} />}
          </>
        ) : (
          <section className="container-x py-24" />
        )}
      </main>
      <Footer />
    </div>
  );
}
