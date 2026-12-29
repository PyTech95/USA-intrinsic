import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { ScrollProgress, Reveal } from "../components/common";
import { ArrowRight } from "lucide-react";
import { api, imgUrl } from "../lib/api";
import { slugify, blogPath, isGuide, casePath } from "../lib/slug";

const ts = (v) => {
  if (!v) return 0;
  const t = Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
};

// Shown when an item has no picture of its own: flat blocks in the brand colours.
const BLOCK_ART = [
  [[0, 0, 160, 100, "#dbe7f5"], [0, 0, 52, 100, "#00388e"], [52, 40, 50, 60, "#1e56b8"], [102, 16, 34, 50, "#8fb4e6"], [118, 66, 42, 34, "#7c9484"], [84, 24, 6, 34, "#f2a91c"]],
  [[0, 0, 160, 100, "#eef3fa"], [96, 0, 64, 100, "#00388e"], [20, 30, 54, 54, "#8fb4e6"], [48, 52, 54, 48, "#1e56b8"], [112, 22, 30, 30, "#dbe7f5"], [20, 22, 54, 6, "#f2a91c"]],
  [[0, 0, 160, 100, "#e8e4d8"], [0, 58, 160, 42, "#00388e"], [24, 24, 36, 56, "#7c9484"], [68, 36, 36, 44, "#8fb4e6"], [112, 14, 30, 66, "#dbe7f5"], [112, 9, 30, 5, "#f2a91c"]],
];
const BlockArt = ({ i }) => (
  <svg viewBox="0 0 160 100" preserveAspectRatio="none" className="w-full h-full block" aria-hidden="true">
    {BLOCK_ART[i % BLOCK_ART.length].map(([x, y, w, h, fill], n) => <rect key={n} x={x} y={y} width={w} height={h} fill={fill} />)}
  </svg>
);

const ResourceCard = ({ item, i }) => {
  // Open layout on a white page: picture, type label, title, summary, and an arrow. The whole
  // item is one link; the arrow carries the action name for screen readers.
  const inner = (
    <>
      <div
        className="relative overflow-hidden border border-powder"
        style={{ background: item.tint, aspectRatio: "16 / 10" }}
        data-testid={`resource-card-image-${i}`}
      >
        {item.image ? (
          <img
            src={imgUrl(item.image)}
            alt={item.title}
            className={`w-full h-full ${item.fit || "object-cover"} ${item.pos || ""} transition-transform duration-[800ms] group-hover:scale-[1.04]`}
            loading="lazy"
          />
        ) : (
          <BlockArt i={i} />
        )}
      </div>
      <p className="font-sans font-bold text-[13px] tracking-[0.16em] uppercase text-[#a16a07] mt-6" data-testid={`resource-card-kind-${i}`}>{item.kind}</p>
      <div role="heading" aria-level={3} data-testid={`resource-card-title-${i}`} className="font-serif text-[23px] sm:text-[25px] leading-[1.24] text-royal mt-2.5 group-hover:text-navy transition-colors">{item.title}</div>
      {item.desc && <p data-testid={`resource-card-description-${i}`} className="mt-4 line-clamp-4">{item.desc}</p>}
      <div className="mt-auto pt-6 flex items-center justify-between gap-4">
        <span className="text-[12.5px] tracking-[0.02em] text-slatesage" data-testid={`resource-card-meta-${i}`}>{item.meta || ""}</span>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy text-white transition-all duration-300 group-hover:bg-[#f2a91c] group-hover:text-midnight group-hover:translate-x-1" data-testid={`resource-card-arrow-${i}`}>
          <ArrowRight size={19} aria-hidden="true" /><span className="sr-only">{item.action}</span>
        </span>
      </div>
    </>
  );

  const cls = "group flex flex-col h-full";

  if (item.to) return <Link to={item.to} className={cls} data-testid={`resource-item-${i}`}>{inner}</Link>;
  return <div className={cls} data-testid={`resource-item-${i}`}>{inner}</div>;
};

// Order matches the "Resources and Insights" menu. "hash" is the deep link used by the menu
// (e.g. /resources#articles) and by links elsewhere on the site.
const TYPE_DEFS = [
  { key: "All", hash: "" },
  { key: "Articles and insights", hash: "articles" },
  { key: "Case studies", hash: "case-studies" },
  { key: "Service briefs", hash: "service-briefs" },
  { key: "Guides and checklists", hash: "guides" },
];
const TYPES = TYPE_DEFS.map((t) => t.key);

const Resources = () => {
  const [posts, setPosts] = useState([]);
  const [briefs, setBriefs] = useState([]);
  const [cases, setCases] = useState([]);
  const [type, setType] = useState("All");
  const [sort, setSort] = useState("Featured");
  const { hash, key: locationKey } = useLocation();

  // Menu links such as /resources#articles pre-select the matching list.
  // (Scrolling to the list is handled globally via the anchor targets rendered below.)
  useEffect(() => {
    const h = (hash || "").replace(/^#/, "").toLowerCase();
    const match = TYPE_DEFS.find((t) => t.hash && t.hash === h);
    if (match) setType(match.key);
    else if (!h) setType("All");
  }, [hash, locationKey]);

  useEffect(() => {
    api.get("/content/blogs").then(({ data }) => setPosts(data || [])).catch(() => {});
    api.get("/content/service-briefs").then(({ data }) => setBriefs(data || [])).catch(() => {});
    api.get("/content/case-studies").then(({ data }) => setCases(data || [])).catch(() => {});
  }, []);

  // Featured = the most recent case study, shown as a large highlight (not repeated in the grid).
  const gridCases = useMemo(() => [...cases], [cases]);

  const items = useMemo(() => {
    const cs = gridCases.map((c, i) => ({
      type: "Case studies", kind: "Case Study",
      tag: c.tag, title: c.card_title || c.stat || c.title, desc: c.summary || c.body,
      image: c.image, tint: c.heroBg || "#eef2f8", fit: "object-contain", pos: "",
      to: casePath(c), action: "Read the Case Study",
      order: 0, date: ts(c.created_at) || (Date.now() - i * 1000),
    }));
    const sb = briefs
      .filter((b) => b.available !== false && b.has_file && b.title)
      .map((b) => ({
        type: "Service briefs", kind: "Service Brief",
        tag: b.service, title: b.title, desc: b.summary || b.subtitle,
        image: b.cover || null, tint: "#e9edf3", fit: "object-cover", pos: "object-top",
        to: `/contact?brief=${encodeURIComponent(b.id)}#contact-form-section`, action: "Request the Brief", meta: b.pages || null,
        order: 1, date: ts(b.created_at),
      }));
    // "image_fit: contain" = an illustration that is shown whole on white, not cropped to the card.
    const wholeCover = (p) => String(p.image_fit || "").toLowerCase() === "contain";
    const bl = posts.map((p) => {
      const guide = isGuide(p);
      const checklist = String(p.resource_type || "").toLowerCase() === "checklist";
      return {
        type: guide ? "Guides and checklists" : "Articles and insights",
        kind: checklist ? "Checklist" : guide ? "Guide" : "Article",
        tag: p.category, title: p.title, desc: p.excerpt,
        image: p.image || null, tint: wholeCover(p) ? "#ffffff" : (p.catColor || "#eef2f8"), fit: wholeCover(p) ? "object-contain" : "object-cover", pos: "",
        to: p.to || blogPath(p), action: checklist ? "View Checklist" : guide ? "Read Guide" : "Read Article", meta: p.read || p.date,
        order: guide ? 3 : 2, date: ts(p.date) || ts(p.created_at),
      };
    });
    return [...cs, ...sb, ...bl];
  }, [gridCases, briefs, posts]);

  const filtered = useMemo(() => {
    let list = type === "All" ? items : items.filter((it) => it.type === type);
    list = [...list].sort((a, b) => {
      if (sort === "Newest") return b.date - a.date;
      if (sort === "Oldest") return a.date - b.date;
      return a.order - b.order || b.date - a.date; // Featured: case studies first
    });
    return list;
  }, [items, type, sort]);

  const countFor = (t) => (t === "All" ? items.length : items.filter((it) => it.type === t).length);

  return (
    <div className="bg-white page-in" data-testid="resources-page">
      <ScrollProgress />
      <Navbar />
      <main>
        {/* All resources */}
        <section id="all-resources" className="no-hero-fill relative bg-white pt-[calc(var(--nav-h)+44px)] lg:pt-[calc(var(--nav-h)+64px)] pb-16 lg:pb-24 scroll-mt-[var(--nav-h)]" data-testid="resources-list">
          {/* Anchor targets so /resources#articles, #case-studies, #service-briefs and #guides land on the list */}
          {TYPE_DEFS.filter((t) => t.hash).map((t) => (
            <span key={t.hash} id={t.hash} aria-hidden="true" className="absolute top-0 left-0 h-0 w-0 scroll-mt-[var(--nav-h)]" />
          ))}
          <div className="container-x">
            <h1 className="font-serif text-royal" data-testid="resources-title">Resources and Insights</h1>

            {/* Controls */}
            <div className="flex flex-wrap items-center gap-2.5 mt-8 pb-8 mb-12 border-b border-powder" data-testid="resource-type-filters">
              {TYPES.map((t) => (
                <button
                  key={t}
                  onClick={() => setType(t)}
                  data-testid={`resource-type-${slugify(t)}`}
                  className={`px-3.5 py-1.5 text-[13px] font-medium border transition-all duration-200 ${type === t ? "bg-navy text-white border-navy" : "bg-white text-midnight border-powder hover:border-navy hover:text-navy"}`}
                >
                  {t} <span className="opacity-60">({countFor(t)})</span>
                </button>
              ))}
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                data-testid="resource-sort"
                className="px-3 py-1.5 text-[13px] font-medium bg-white text-midnight border border-powder focus:outline-none focus:border-navy cursor-pointer lg:ml-auto"
              >
                <option>Featured</option>
                <option>Newest</option>
                <option>Oldest</option>
              </select>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-10 lg:gap-x-14 gap-y-16" data-testid="resource-grid">
              {filtered.map((it, i) => (
                <Reveal key={`${it.type}-${it.title}-${i}`} delay={(i % 3) * 70}>
                  <ResourceCard item={it} i={i} />
                </Reveal>
              ))}
            </div>
            {filtered.length === 0 && (
              <p className="text-slatesage mt-8" data-testid="resources-empty">
                {type === "All" ? "Resources are coming soon." : `${type} are coming soon.`}
              </p>
            )}
          </div>
        </section>

      </main>
      <Footer />
    </div>
  );
};

export default Resources;
