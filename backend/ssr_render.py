"""Request-time render orchestrator for public pages (used by /api/ssr)."""
from __future__ import annotations
import re
from ssr import (ROUTES, INTRO, FAQS, REDIRECTS, REDIRECT_PREFIXES, OLD_JOB_PATHS, ORG, PREFERRED_BASE,
                 esc, titlecase, normalize, breadcrumb_ld, faq_ld, _ld,
                 _nav_and_contact, _faq_html, _crumbs_html)
from location_pages import LOCATION_PAGES
from pricing_page import PRICING_PAGE
import md_html
import publishing

COMPANY = "Intrinsic Technology Group"

# Service pages that link to a published article (rendered only while that article is published).
_PARTNER = ("choosing-it-services-partner", "Choosing an IT services partner")
_CYBER = ("cybersecurity-managed-it", "Cybersecurity as part of effective IT management")
_CHANGE = ("when-to-change-it-service-provider", "When to change your IT service provider")
_MODELS = ("managed-it-vs-co-managed-it", "Managed IT vs. co-managed IT")
_WEALTH = ("cybersecurity-wealth-management-firms", "Cybersecurity for wealth management firms")
# Month 2 articles (Jan 2027). They are scheduled, so each link appears on the day its article goes public.
_SUPPORT = ("operational-impact-of-ineffective-it-support", "The operational impact of ineffective IT support")
_INCLUDE = ("what-should-managed-it-services-include", "What managed IT services should include")
_HIPAA = ("hipaa-compliance-healthcare-it-cybersecurity", "HIPAA compliance: IT and cybersecurity responsibilities")
_SOC = ("how-24-7-security-operations-center-works", "How a 24/7 security operations center works")
_RANSOMWARE = ("ransomware-recovery-business-preparedness", "Ransomware recovery: is your business prepared?")
_ROADMAP = ("building-a-technology-roadmap", "Building a technology roadmap")
# The pages each article's publishing brief asks to link from ("Links into the article").
RELATED_ARTICLES = {
    "/services/managed-it": [_PARTNER, _CYBER, _CHANGE, _MODELS, _INCLUDE],
    "/services/co-managed-it": [_PARTNER, _CYBER, _MODELS, _CHANGE],
    "/services/cybersecurity": [_CYBER, _WEALTH, _SOC],
    "/services/security-governance-compliance": [_WEALTH],
    "/industries/financial-services": [_WEALTH],
    "/industries/healthcare": [_HIPAA],
    "/services/threat-detection-response": [_SOC, _RANSOMWARE],
    "/services/backup-disaster-recovery": [_RANSOMWARE],
    "/services/vcio-vciso": [_ROADMAP],
    # Articles that point to other articles, as their briefs ask ("cross-links"). Shown under the
    # article as "Related reading"; nothing is added to the client's copy.
    "/blog/operational-impact-of-ineffective-it-support": [_PARTNER, _CHANGE, _MODELS],
    "/blog/what-should-managed-it-services-include": [_PARTNER, _MODELS, _SUPPORT, _ROADMAP],
    "/blog/hipaa-compliance-healthcare-it-cybersecurity": [_INCLUDE],
    "/blog/ransomware-recovery-business-preparedness": [_SOC],
}
# Pages that link to a case study (rendered only while that case study exists): the pages its
# publishing brief names. Keys are page paths; values are case study slugs.
_TRANSITION_CASE = "transitioning-to-managed-it-services"
RELATED_CASE_STUDIES = {
    "/services/managed-it": [_TRANSITION_CASE],
    "/blog/when-to-change-it-service-provider": [_TRANSITION_CASE],
    "/blog/choosing-it-services-partner": [_TRANSITION_CASE],
    "/blog/managed-it-vs-co-managed-it": [_TRANSITION_CASE],
}


def _city_page_sections(page: dict) -> tuple[list[str], str]:
    """Full text of a city page for the page source: (sections before the FAQs, closing section)."""
    def section(title, inner):
        return f"<section><h2>{esc(title)}</h2>{inner}</section>"
    paras = lambda items: "".join(f"<p>{esc(x)}</p>" for x in items)
    out = [f"<p><strong>{esc(page['tagline'])}</strong></p>", paras(page["intro"])]
    if page.get("office"):
        out.append(f"<p>Office: {esc(page['office'])}</p>")
    cov = page["coverage"]
    out.append(section(cov["title"], paras(([cov["lead"]] if cov.get("lead") else []) + cov["body"])))
    if page.get("areas"):
        ar = page["areas"]
        items = "".join(f"<li><h3>{esc(x['name'])}</h3><p>{esc(x['body'])}</p></li>" for x in ar["items"])
        note = ""
        if ar.get("note"):
            n = ar["note"]
            note = f'<p>{esc(n["text"])} <a href="{esc(n["to"])}">{esc(n["label"])}</a></p>'
        out.append(section(ar["title"], paras([ar["intro"]]) + f"<ul>{items}</ul>" + note))
    svc = page["services"]
    items = "".join(f'<li><h3><a href="{esc(it["to"])}">{esc(it["title"])}</a></h3><p>{esc(it["body"])}</p></li>' for it in svc["items"])
    out.append(section(svc["title"], paras(svc["intro"]) + f"<ul>{items}</ul>"))
    cs = page["case_study"]
    out.append(section(cs["title"], paras(cs["body"]) + f'<p><a href="{esc(cs["to"])}">Read the Case Study</a></p>'))
    if page.get("visibility"):
        vis = page["visibility"]
        out.append(section(vis["title"], paras(vis["body"]) + "<ul>" + "".join(f"<li>{esc(x)}</li>" for x in vis["points"]) + "</ul>"))
    if page.get("steps"):
        steps = page["steps"]
        out.append(section(steps["title"], "<ol>" + "".join(f"<li><strong>{esc(x['title'])}</strong> {esc(x['body'])}</li>" for x in steps["items"]) + "</ol>"))
    cta = page["cta"]
    closing = section(cta["title"], paras([cta["body"]]) + '<p><a href="/contact">Talk to Our Team</a></p>')
    return out, closing


def _pricing_sections(page: dict) -> tuple[list[str], str]:
    """Managed IT pricing page in the page source: price table, estimator note, cost drivers,
    pricing models and the worked example (the intro paragraphs come from INTRO)."""
    def section(title, inner):
        return f"<section><h2>{esc(title)}</h2>{inner}</section>"
    items = lambda xs: "<ul>" + "".join(f"<li><h3>{esc(x['name'])}</h3><p>{esc(x['body'])}</p></li>" for x in xs) + "</ul>"
    t = page["tiers"]
    rows = "".join(f"<tr><th scope=\"row\">{esc(r['level'])}</th><td>{esc(r['range'])}</td><td>{esc(r['includes'])}</td><td>{esc(r['fits'])}</td></tr>" for r in t["rows"])
    table = ("<table><thead><tr><th scope=\"col\">Level</th><th scope=\"col\">Typical range, per user a month</th>"
             "<th scope=\"col\">What it usually includes</th><th scope=\"col\">Usually fits</th></tr></thead>"
             f"<tbody>{rows}</tbody></table>")
    out = [f"<p><strong>{esc(page['tagline'])}</strong></p>",
           section(t["title"], f"<p>{esc(t['intro'])}</p>{table}<p>{esc(t['note'])}</p>"),
           section(page["estimator"]["title"], f"<p>{esc(page['estimator']['intro'])}</p><p>{esc(page['estimator']['disclaimer'])}</p>"),
           section(page["factors"]["title"], items(page["factors"]["items"])),
           section(page["models"]["title"], items(page["models"]["items"]) + f"<p>{esc(page['models']['note'])}</p>")]
    ex = page["example"]
    out.append(section(ex["title"], "".join(f"<p>{esc(x)}</p>" for x in ex["body"])
                       + f'<p>Source: <a href="{esc(ex["source"]["to"])}">{esc(ex["source"]["label"])}</a></p>'))
    cta = page["cta"]
    closing = section(cta["title"], f"<p>{esc(cta['body'])}</p>" + '<p><a href="/contact">Talk to Our Team</a></p>')
    return out, closing


def _slug(s: str) -> str:
    s = (s or "").lower().replace("&", "and")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def _blog_slug(post: dict) -> str:
    """Canonical article slug: the custom slug if set, else derived from the title."""
    return _slug(post.get("slug") or "") or _slug(post.get("title", ""))


def _case_slug(cs: dict) -> str:
    """Canonical case study slug: its own slug if set, else derived from the title."""
    return _slug(cs.get("slug") or "") or _slug(cs.get("title", ""))


_INLINE_LINK = re.compile(r"\[([^\]]+)\]\(([^)\s]+)\)")
_OWN_SITE = re.compile(r"^https?://(www\.)?intrinsicamerica\.com", re.I)


def _rich(text) -> str:
    """Escaped text in which links written as [text](address) become real links."""
    out, last = [], 0
    text = str(text or "")
    for m in _INLINE_LINK.finditer(text):
        href = _OWN_SITE.sub("", m.group(2)) or "/"
        out.append(esc(text[last:m.start()]) + f'<a href="{esc(href)}">{esc(m.group(1))}</a>')
        last = m.end()
    return "".join(out) + esc(text[last:])


async def _related_articles_html(db, p: str) -> str:
    """"Related reading" links for page `p`, for the articles that are public."""
    links = []
    for slug, label in RELATED_ARTICLES.get(p, []):
        post = await _find_blog(db, slug)
        if post:
            links.append(f'<a href="/blog/{esc(_blog_slug(post))}">{esc(label)}</a>')
    return f'<p>Related reading: {" · ".join(links)}</p>' if links else ""


async def _related_cases_html(db, p: str) -> str:
    """"Related case study" links for page `p`, for the case studies that exist."""
    links = []
    for slug in RELATED_CASE_STUDIES.get(p, []):
        cs = await _find_by_slug(db.case_studies, slug)
        if cs:
            links.append(f'<a href="/case-studies/{esc(_case_slug(cs))}">{esc(cs.get("title"))}</a>')
    return f'<p>Related case study: {" · ".join(links)}</p>' if links else ""


def _paras(text) -> list:
    return [p for p in re.split(r"\n+", str(text or "")) if p.strip()]


def _meta_head(template: str, *, title: str, description: str, canonical: str,
               robots: str, og_image: str, og_type: str, extra_ld: list, keywords: str = "") -> str:
    html = template
    html = re.sub(r"<title>[\s\S]*?</title>", f"<title>{esc(title)}</title>", html, count=1)
    html = re.sub(r'<meta name="description"[^>]*>', f'<meta name="description" content="{esc(description)}" />', html, count=1)
    if keywords:
        html = re.sub(r'<meta name="keywords"[^>]*>', f'<meta name="keywords" content="{esc(keywords)}" />', html, count=1)
    html = re.sub(r'<meta property="og:title"[^>]*>', f'<meta property="og:title" content="{esc(title)}" />', html, count=1)
    html = re.sub(r'<meta property="og:description"[^>]*>', f'<meta property="og:description" content="{esc(description)}" />', html, count=1)
    html = re.sub(r'<meta property="og:url"[^>]*>', f'<meta property="og:url" content="{esc(canonical)}" />', html, count=1)
    html = re.sub(r'<meta property="og:type"[^>]*>', f'<meta property="og:type" content="{esc(og_type)}" />', html, count=1)
    html = re.sub(r'<meta property="og:image"[^>]*>', f'<meta property="og:image" content="{esc(og_image)}" />', html, count=1)
    html = re.sub(r'<meta name="twitter:title"[^>]*>', f'<meta name="twitter:title" content="{esc(title)}" />', html, count=1)
    html = re.sub(r'<meta name="twitter:description"[^>]*>', f'<meta name="twitter:description" content="{esc(description)}" />', html, count=1)
    html = re.sub(r'<meta name="twitter:image"[^>]*>', f'<meta name="twitter:image" content="{esc(og_image)}" />', html, count=1)
    ld = "\n".join(_ld(o) for o in extra_ld if o)
    inject = (f'<link rel="canonical" href="{esc(canonical)}" data-ssr="1" />\n'
              f'<meta name="robots" content="{esc(robots)}" data-ssr="1" />\n{ld}\n</head>')
    # remove the template's default static robots meta to avoid duplicates
    html = re.sub(r'\s*<meta name="robots"[^>]*>', "", html, count=1)
    return html.replace("</head>", inject, 1)


def _inject_body(template: str, inner: str) -> str:
    return re.sub(r'<div id="root">[\s\S]*?</div>', f'<div id="root">{inner}</div>', template, count=1)


async def render(path: str, host: str, db, seo: dict, template: str) -> dict:
    """Return {status, location?, html?, content_type} for a public path."""
    base = (seo.get("canonical_base") or PREFERRED_BASE).rstrip("/")
    p = normalize(path)

    # 1) www / host canonicalization (defense in depth; nginx also 301s)
    if host and host.lower().startswith("www."):
        return {"status": 301, "location": base + (path if path.startswith("/") else "/" + path)}

    # 2) legacy redirects. Old addresses were not case-sensitive (/Home), so match in lower case.
    legacy = p.lower()
    if legacy in REDIRECTS:
        return {"status": 301, "location": base + REDIRECTS[legacy]}
    for prefix, target in REDIRECT_PREFIXES.items():
        if legacy.startswith(prefix):
            return {"status": 301, "location": base + target}

    # 3) old individual job URLs -> the same role under Careers if it is open, else Careers.
    #    The old job feed is the one exception: it is gone, not moved.
    if p.startswith("/jobs/"):
        slug = p.split("/jobs/", 1)[1]
        if slug == "feed":
            return {"status": 410, "html": _error_html(template, 410, base), "content_type": "text/html; charset=utf-8"}
        job = await db.jobs.find_one({"slug": slug, "published": {"$ne": False}})
        return {"status": 301, "location": base + (f"/careers/{slug}" if job else "/careers")}

    # 3b) one address per page: /careers/ is the same page as /careers, so send the
    #     trailing-slash form to the plain one (Search Console listed /careers/ as a duplicate).
    raw = (path or "/").split("#")[0]
    raw_path, _, query = raw.partition("?")
    if len(raw_path) > 1 and raw_path.endswith("/"):
        return {"status": 301, "location": base + p + (f"?{query}" if query else "")}

    og_title = ((seo.get("pages") or {}).get(p) or {}).get("title") or ROUTES.get(p, {}).get("title", ORG["name"])
    og_default = f"{base}/api/og/page.png?title={_q(og_title)}&label=Intrinsic%20Technology%20Group"

    # 4) known static routes
    r = ROUTES.get(p)
    if r:
        meta = page_meta(p, r, seo, base, og_default)
        inner, extra_ld = await _static_body(p, r, base, db, seo)
        html = _meta_head(template, title=meta["title"], description=meta["description"], canonical=meta["canonical"],
                          robots=meta["robots"], og_image=meta["og_image"], og_type=meta["og_type"], extra_ld=extra_ld,
                          keywords=meta["keywords"])
        return {"status": 200, "html": _inject_body(html, inner), "content_type": "text/html; charset=utf-8"}

    # 5) dynamic case studies
    if p.startswith("/case-studies/"):
        slug = p.split("/case-studies/", 1)[1]
        cs = await _find_by_slug(db.case_studies, slug, include_prev=True)
        if cs:
            canonical = f"/case-studies/{_case_slug(cs)}"
            if cs.get("slug") and p != canonical:        # a case study with its own address has only that one
                return {"status": 301, "location": base + canonical}
            return _dynamic_page(template, base, p, _case_study_view(cs, base), crumbs_ld=_trail_ld(_case_trail(cs), base))

    # 6) dynamic blog posts (published only)
    if p.startswith("/blog/"):
        slug = p.split("/blog/", 1)[1]
        post = await _find_blog(db, slug)
        if post:
            canonical = f"/blog/{_blog_slug(post)}"
            if p != canonical:
                return {"status": 301, "location": base + canonical}
            related = (await _related_articles_html(db, p)) + (await _related_cases_html(db, p))
            return _dynamic_page(template, base, p, _blog_view(post, base, related), crumbs_ld=_article_crumbs_ld(post, base))

    # 7) dynamic job detail
    if p.startswith("/careers/") and p != "/careers":
        slug = p.split("/careers/", 1)[1]
        job = await db.jobs.find_one({"slug": slug, "published": {"$ne": False}}, {"_id": 0})
        if job:
            return _dynamic_page(template, base, p, _job_view(job, base))

    # 8) unknown -> genuine 404
    return {"status": 404, "html": _error_html(template, 404, base), "content_type": "text/html; charset=utf-8"}


# ---- helpers ----
def _q(s: str) -> str:
    from urllib.parse import quote
    return quote(str(s or "")[:120])


def _full_title(r: dict, seo: dict, override: dict = None) -> str:
    override = override or {}
    tmpl = seo.get("title_template") or "{title} | Intrinsic Technology Group"
    custom = (override.get("title") or "").strip()
    if COMPANY in custom:
        return custom                  # the saved title already names the company: used as written
    if r.get("kind") == "home":
        if custom:
            return tmpl.replace("{title}", custom)
        return (seo.get("default_title") or "").strip() or "Intrinsic Technology Group | Managed IT, Cybersecurity & Cloud Services"
    if not custom and r.get("seo_title"):
        return r["seo_title"]          # a full title tag that already carries the brand: used as written
    return tmpl.replace("{title}", custom or r["title"])


def page_meta(p: str, r: dict, seo: dict, base: str, og_default: str) -> dict:
    """Head tags for a standard page. What the admin enters under SEO & GEO > Per-page overrides
    (seo["pages"][path]) wins over the built-in defaults, exactly as it does in the browser
    (frontend/src/lib/SeoContext.jsx) — so crawlers reading the page source see the same title
    and description that visitors' browsers show."""
    ov = (seo.get("pages") or {}).get(p) or {}
    text = lambda key: (ov.get(key) or "").strip()
    if r.get("kind") == "home":
        description = text("description") or (seo.get("default_description") or "").strip() or r["description"]
    else:
        description = text("description") or r["description"]
    og_image = text("og_image")
    if og_image and not og_image.startswith("http"):
        og_image = base + (og_image if og_image.startswith("/") else f"/api/files/{og_image}")
    return {
        "title": _full_title(r, seo, ov),
        "description": description,
        "keywords": text("keywords") or (seo.get("default_keywords") or "").strip(),
        "canonical": base + p,
        "robots": text("robots") or (seo.get("robots_default") or "").strip() or "index, follow",
        "og_image": og_image or og_default,
        "og_type": "website",
    }


async def _find_by_slug(coll, slug, include_prev=False, published_only=False):
    q = {"published": True} if published_only else {}
    docs = [doc async for doc in coll.find(q, {"_id": 0})]
    for doc in docs:                                   # its own address first
        if doc.get("slug") and _slug(doc["slug"]) == slug:
            return doc
    for doc in docs:
        if _slug(doc.get("title", "")) == slug or doc.get("id") == slug:
            return doc
        if include_prev and any(_slug(t) == slug for t in (doc.get("previous_titles") or [])):
            return doc
    return None


async def _find_blog(db, slug):
    """Public article (published and, if scheduled, due) by custom slug first, then by title slug or id."""
    posts = [doc async for doc in db.blogs.find(publishing.live_query(), {"_id": 0})]
    return (next((d for d in posts if _blog_slug(d) == slug), None)
            or next((d for d in posts if _slug(d.get("title", "")) == slug or d.get("id") == slug), None))


async def _static_body(p: str, r: dict, base: str, db, seo: dict):
    kind = r.get("kind")
    extra_ld = [] if p == "/" else [breadcrumb_ld(p, base)]
    parts = [_crumbs_html(p), f"<h1>{esc(r.get('h1') or r['title'])}</h1>"]

    if kind == "home":
        site = await db.site.find_one({"key": "content"}, {"_id": 0}) or {}
        parts = [f"<h1>{esc(site.get('hero_h1') or r['title'])}</h1>"]
        if site.get("hero_h2"):
            parts.append(f"<p><strong>{esc(site['hero_h2'])}</strong></p>")
        parts.append(f"<p>{esc(site.get('hero_paragraph') or r['description'])}</p>")
        faqs = [(f["q"], f["a"]) for f in ((seo.get("geo") or {}).get("faqs") or []) if f.get("q") and f.get("a")]
        parts.append(_faq_html(faqs))
        if faqs:
            extra_ld.append(faq_ld(faqs))
        # case study teasers
        teasers = []
        async for c in db.case_studies.find({}, {"_id": 0, "title": 1, "summary": 1, "stat": 1}).limit(5):
            s = _slug(c.get("title", ""))
            teasers.append(f'<li><a href="/case-studies/{s}">{esc(c.get("title"))}</a> — {esc((c.get("summary") or c.get("stat") or "")[:140])}</li>')
        if teasers:
            parts.append(f'<section aria-label="Case studies"><h2>Client case studies</h2><ul>{"".join(teasers)}</ul></section>')
    else:
        city = LOCATION_PAGES.get(p)
        closing = ""
        if city:
            sections, closing = _city_page_sections(city)
            parts += sections
        else:
            for para in INTRO.get(p, [r["description"]]):
                parts.append(f"<p>{esc(para)}</p>")
            if p == PRICING_PAGE["path"]:
                pricing_sections, closing = _pricing_sections(PRICING_PAGE)
                parts += pricing_sections
        faqs = FAQS.get(p)
        if faqs:
            parts.append(_faq_html(faqs))
            extra_ld.append(faq_ld(faqs))
        parts.append(closing)
        if kind in ("service", "location") or city:
            extra_ld.append({"@context": "https://schema.org", "@type": "Service", "name": r["title"],
                             "description": r["description"],
                             "serviceType": "Managed IT Services" if city else r["title"],
                             "provider": {"@id": base + "/#organization"},
                             "areaServed": city["city"] if city else "US", "url": base + p})
        if kind == "resources":
            articles, guides = [], []
            async for b in db.blogs.find(publishing.live_query(), {"_id": 0}).sort("order", 1):
                item = f'<li><a href="/blog/{esc(_blog_slug(b))}">{esc(b.get("title"))}</a>{(" — " + esc(b["excerpt"][:160])) if b.get("excerpt") else ""}</li>'
                (guides if str(b.get("resource_type") or "").lower() in ("guide", "checklist") else articles).append(item)
            cases = []
            async for c in db.case_studies.find({}, {"_id": 0, "title": 1, "slug": 1, "summary": 1, "stat": 1}).sort("order", 1):
                cases.append(f'<li><a href="/case-studies/{_case_slug(c)}">{esc(c.get("title"))}</a>{(" — " + esc((c.get("summary") or c.get("stat") or "")[:160])) if (c.get("summary") or c.get("stat")) else ""}</li>')
            briefs = []
            async for s in db.service_briefs.find({"available": {"$ne": False}}, {"_id": 0, "title": 1, "summary": 1, "subtitle": 1}).sort("order", 1):
                if s.get("title"):
                    briefs.append(f'<li>{esc(s["title"])}{(" — " + esc((s.get("summary") or s.get("subtitle") or "")[:160])) if (s.get("summary") or s.get("subtitle")) else ""}</li>')
            for anchor, heading, items in (("articles", "Articles and insights", articles), ("case-studies", "Case studies", cases),
                                           ("service-briefs", "Service briefs", briefs), ("guides", "Guides and checklists", guides)):
                if items:
                    parts.append(f'<section id="{anchor}" aria-label="{heading}"><h2>{heading}</h2><ul>{"".join(items)}</ul></section>')
        parts.append(await _related_articles_html(db, p))
        parts.append(await _related_cases_html(db, p))
        if kind == "careers":
            jobs = []
            async for j in db.jobs.find({"published": {"$ne": False}}, {"_id": 0}):
                if j.get("slug"):
                    jobs.append(f'<li><a href="/careers/{esc(j["slug"])}">{esc(j.get("title"))}</a> — {esc(j.get("type") or "")} · {esc(j.get("location") or "")}</li>')
            parts.append(f'<section aria-label="Open roles"><h2>Open roles</h2><ul>{"".join(jobs) or "<li>No open roles at this time.</li>"}</ul></section>')

    parts.append(_nav_and_contact(base))
    return "\n".join(x for x in parts if x), extra_ld


def llms_text(seo: dict, base: str, posts: list[dict], cases: list[dict]) -> str:
    """llms.txt: a plain-text guide to the site for AI assistants. Every public page is listed with
    its name and a one-line description, followed by the published articles, the case studies and
    the site FAQ. An admin-supplied text (SEO & GEO > llms.txt) replaces all of this."""
    geo = seo.get("geo") or {}
    if (geo.get("llms_txt") or "").strip():
        return geo["llms_txt"]
    saved = seo.get("pages") or {}
    one_line = lambda text: re.sub(r"\s+", " ", str(text or "")).strip()

    def entry(label, path, description):
        description = one_line(description)
        return f"- [{one_line(label)}]({base}{path})" + (f": {description}" if description else "")

    out = [f"# {seo.get('site_name') or ORG['name']}", ""]
    if geo.get("site_summary"):
        out += [f"> {one_line(geo['site_summary'])}", ""]
    out += ["## Contact", f"- Phone: {ORG['phone']}", f"- Email: {ORG['email']}", ""]
    pages, areas = [], []
    for path, r in ROUTES.items():
        description = (saved.get(path) or {}).get("description") or (seo.get("default_description") if path == "/" else r.get("description"))
        (areas if r.get("kind") == "location" else pages).append(entry(r.get("label") or r.get("title"), path, description))
    out += ["## Pages", *pages, "", "## Service areas", *areas]
    articles = [entry(b.get("title"), f"/blog/{_blog_slug(b)}", b.get("excerpt")) for b in posts if b.get("title")]
    if articles:
        out += ["", "## Articles and insights", *articles]
    studies = [entry(c.get("title"), f"/case-studies/{_case_slug(c)}", c.get("summary") or c.get("stat")) for c in cases if c.get("title")]
    if studies:
        out += ["", "## Case studies", *studies]
    faqs = [f for f in (geo.get("faqs") or []) if f.get("q")]
    if faqs:
        out += ["", "## FAQ"]
        for f in faqs:
            out += [f"### {f['q']}", (f.get("a") or ""), ""]
    return "\n".join(out).rstrip() + "\n"


def fit_title(title: str, limit: int = 60) -> str:
    """The full title tag for a page whose title the admin writes (case study, job): with the
    company name if it fits in `limit` characters, else the title alone. The name is always
    written in full, and a title that already carries it is left as it is."""
    t = (title or "").strip()
    brand = " | " + COMPANY
    return t + brand if COMPANY not in t and len(t + brand) <= limit else t


def og_title(title: str) -> str:
    """Title printed on a link-share image. The image carries the logo, so a company name at
    the end of the page title ("... | Intrinsic Technology Group") is not printed again."""
    t = (title or "").strip()
    short = re.sub(r"\s*[|\u2013\u2014-]\s*" + re.escape(COMPANY) + r"\s*$", "", t).strip()
    return short or t


def fit_description(text: str, limit: int = 155) -> str:
    """At most `limit` characters: whole sentences if they fill enough of it, otherwise cut at
    the last whole word with an ellipsis. Same rule as frontend/src/lib/seoText.js."""
    t = re.sub(r"\s+", " ", text or "").strip()
    if len(t) <= limit:
        return t
    head = t[:limit + 1]
    stop = max(head.rfind(". "), head.rfind("! "), head.rfind("? "))
    if stop >= 90:
        return head[:stop + 1]
    cut = t[:limit - 1]
    space = cut.rfind(" ")
    return re.sub(r"[\s,;:.\-\u2013\u2014]+$", "", cut[:space] if space > 60 else cut) + "\u2026"


def _dynamic_page(template, base, p, view, crumbs_ld=None):
    title, description, body, ld, og_image = view
    html = _meta_head(template, title=title, description=description, canonical=base + p,
                      robots="index, follow", og_image=og_image or f"{base}/api/og/page.png?title={_q(title)}",
                      og_type="article", extra_ld=[crumbs_ld or breadcrumb_ld(p, base)] + ld)
    return {"status": 200, "html": _inject_body(html, body), "content_type": "text/html; charset=utf-8"}


def _case_blocks_html(blocks) -> str:
    """Paragraphs, lists and tables of one case-study section (see `sections` in
    scripts/seed_managed_it_transition_case_study.py)."""
    out = []
    for b in blocks or []:
        kind = b.get("type")
        if kind == "p":
            out.append(f"<p>{_rich(b.get('text'))}</p>")
        elif kind == "exhibit":                       # the document as a picture, its caption as real text
            size = f' width="{int(b["width"])}" height="{int(b["height"])}"' if b.get("width") and b.get("height") else ""
            out.append(f'<figure><a href="{esc(b.get("image"))}"><img src="{esc(b.get("image"))}" alt="{esc(b.get("alt"))}"{size} loading="lazy" /></a>'
                       f'<figcaption><strong>{esc(b.get("title"))}</strong> {esc(b.get("text"))}</figcaption></figure>')
        elif kind == "list":
            tag = "ol" if b.get("ordered") else "ul"
            items = "".join(
                f"<li><strong>{esc(it.get('lead'))}:</strong> {esc(it.get('text'))}</li>" if isinstance(it, dict) else f"<li>{esc(it)}</li>"
                for it in b.get("items") or [])
            out.append(f"<{tag}>{items}</{tag}>")
        elif kind == "table":
            head = "".join(f'<th scope="col">{esc(c)}</th>' for c in b.get("columns") or [])
            rows = "".join(
                "<tr>" + "".join(f'<th scope="row">{esc(c)}</th>' if i == 0 else f"<td>{esc(c)}</td>" for i, c in enumerate(row)) + "</tr>"
                for row in b.get("rows") or [])
            out.append(f"<table><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table>")
    return "".join(out)


def _case_sections_html(cs) -> list:
    """A case study written as free sections (overview, then the full case study): headings at
    the level the page uses, then the closing call to action, related pages and company note."""
    out = []
    for sec in cs.get("sections") or []:
        level = min(max(int(sec.get("level") or 2), 2), 4)
        anchor = f' id="{esc(sec["id"])}"' if sec.get("id") else ""
        out.append(f"<h{level}{anchor}>{esc(sec.get('heading'))}</h{level}>" + _case_blocks_html(sec.get("blocks")))
    cta = cs.get("cta") or {}
    if cta.get("title"):
        out.append(f'<h2>{esc(cta["title"])}</h2><p><a href="{esc(cta.get("to") or "/contact")}">{esc(cta.get("link_text"))}</a> {esc(cta.get("text"))}</p>')
    if cs.get("related"):
        links = "".join(f'<li><a href="{esc(r["to"])}">{esc(r["label"])}</a></li>' for r in cs["related"] if r.get("to") and r.get("label"))
        out.append(f'<nav aria-label="Related pages"><ul>{links}</ul></nav>')
    if cs.get("about"):
        out.append(f"<h2>About {esc(COMPANY)}</h2>" + "".join(f"<p>{_rich(x)}</p>" for x in _paras(cs["about"])))
    if cs.get("closing"):
        out.append(f"<p>{_rich(cs['closing'])}</p>")
    return out


def _case_study_view(cs, base):
    slug = _case_slug(cs)
    title = fit_title(cs.get("seo_title") or cs.get("title"))
    # A description written for the page is used as written; one taken from the page's text is fitted.
    written = re.sub(r"\s+", " ", str(cs.get("seo_description") or "")).strip()
    desc = written[:300] if written else fit_description(cs.get("geo_summary") or cs.get("summary") or str(cs.get("body") or ""))
    og = cs.get("og_image") or f"{base}/api/og/case-studies/{slug}.png"
    crumbs = " / ".join(f'<a href="{path}">{esc(name)}</a>' for path, name in _case_trail(cs))
    sec = [f'<nav aria-label="Breadcrumb">{crumbs}</nav>', f"<h1>{esc(cs.get('title'))}</h1>"]
    if cs.get("image") and cs.get("image_alt"):
        sec.append(f'<img src="{esc(cs["image"])}" alt="{esc(cs["image_alt"])}" />')
    if cs.get("stat"):
        sec.append(f"<p><strong>{esc(cs['stat'])}</strong></p>")
    for para in _paras(cs.get("body")):
        sec.append(f"<p>{esc(para)}</p>")
    if cs.get("challenge"):
        sec.append("<h2>The Challenge</h2>" + "".join(f"<p>{esc(x)}</p>" for x in _paras(cs["challenge"])))
    if cs.get("approach"):
        sec.append("<h2>The Solution and Impact</h2>" + "".join(f"<p>{esc(x)}</p>" for x in _paras(cs["approach"])))
    if cs.get("results"):
        sec.append("<h2>Results</h2><ul>" + "".join(f"<li>{esc(x)}</li>" for x in cs["results"]) + "</ul>")
    if cs.get("sections"):
        sec += _case_sections_html(cs)
    if cs.get("quote"):
        sec.append(f"<blockquote><p>{esc(cs['quote'])}</p>{('<cite>' + esc(cs.get('quote_author')) + '</cite>') if cs.get('quote_author') else ''}</blockquote>")
    sec.append(_nav_and_contact(base))
    ld = [{"@context": "https://schema.org", "@type": "Article", "headline": cs.get("title") or cs.get("seo_title"),
           "description": desc, "image": og, "author": {"@type": "Organization", "name": ORG["name"]},
           "publisher": {"@type": "Organization", "name": ORG["name"]}, "articleSection": cs.get("tag") or None,
           "mainEntityOfPage": base + f"/case-studies/{slug}"}]
    if cs.get("created_at"):                           # the day it was added to the site, and its last change
        ld[0]["datePublished"] = cs["created_at"]
        ld[0]["dateModified"] = cs.get("updated_at") or cs["created_at"]
    return title, desc, "\n".join(sec), ld, og


def _article_trail(post):
    """Articles sit under Resources and Insights: Home / Resources and Insights / <title>."""
    return [("/", "Home"), ("/resources", ROUTES["/resources"]["label"]), (f"/blog/{_blog_slug(post)}", post.get("title") or "Article")]


def _trail_ld(trail, base):
    return {"@context": "https://schema.org", "@type": "BreadcrumbList",
            "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": name, "item": base + path}
                                for i, (path, name) in enumerate(trail)]}


def _article_crumbs_ld(post, base):
    return _trail_ld(_article_trail(post), base)


def _case_trail(cs):
    """Case studies sit under Resources and Insights, like articles (/case-studies itself is not
    a page; it redirects to /resources): Home / Resources and Insights / <title>. The title is
    the real one, not rebuilt from the address ("Managed It Transition ...")."""
    return [("/", "Home"), ("/resources", ROUTES["/resources"]["label"]),
            (f"/case-studies/{_case_slug(cs)}", cs.get("title") or "Case Study")]


def _blog_view(post, base, related_html: str = ""):
    slug = _blog_slug(post)
    title = post.get("seo_title") or post.get("title") or ""
    if "|" not in title:                      # an SEO title that already carries the brand is used as written
        title += " | Intrinsic Technology Group"
    desc = (post.get("seo_description") or post.get("geo_summary") or post.get("excerpt") or md_html.to_text(post.get("content"))[:180])[:300]
    og = post.get("og_image") or f"{base}/api/og/blogs/{slug}.png"
    crumbs = " / ".join(f'<a href="{path}">{esc(name)}</a>' for path, name in _article_trail(post))
    sec = [f'<nav aria-label="Breadcrumb">{crumbs}</nav>', f"<h1>{esc(post.get('title'))}</h1>"]
    if post.get("author"):
        sec.append(f'<p>By {esc(post["author"])}{(" · " + esc(post.get("date"))) if post.get("date") else ""}</p>')
    if post.get("image") and post.get("image_alt"):          # the cover, with the description written for it
        sec.append(f'<img src="{esc(post["image"])}" alt="{esc(post["image_alt"])}" />')
    if post.get("excerpt"):
        sec.append(f"<p>{esc(post['excerpt'])}</p>")
    if post.get("content"):                   # Markdown body -> real headings, lists and crawlable links
        sec.append(f"<article>{md_html.to_html(post['content'])}</article>")
    if related_html:
        sec.append(related_html)
    if str(post.get("company") or "").strip():               # the company's description, set apart from the article
        sec.append(f'<aside aria-label="About {esc(COMPANY)}">{md_html.to_html(post["company"])}</aside>')
    sec.append(_nav_and_contact(base))
    author = post.get("author") or ORG["name"]
    # A scheduled article is published at its publication time, not when it was entered.
    published = post.get("publish_at") or post.get("created_at") or post.get("date") or None
    ld = [{"@context": "https://schema.org", "@type": "BlogPosting", "headline": post.get("title") or post.get("seo_title"),
           "description": desc, "image": og, "datePublished": published,
           "author": {"@type": "Organization" if "intrinsic" in author.lower() else "Person", "name": author},
           "publisher": {"@type": "Organization", "name": ORG["name"]}, "articleSection": post.get("category") or None,
           "mainEntityOfPage": base + f"/blog/{slug}"}]
    if post.get("publish_at") or post.get("updated_at"):     # articles entered with these fields carry the fuller data
        ld[0]["dateModified"] = post.get("updated_at") or published
        ld[0]["publisher"]["logo"] = {"@type": "ImageObject", "url": f"{base}/favicon-512.png"}
    return title, desc, "\n".join(sec), ld, og


_EMP = {"full time": "FULL_TIME", "full-time": "FULL_TIME", "part time": "PART_TIME", "part-time": "PART_TIME", "contract": "CONTRACTOR", "internship": "INTERN", "temporary": "TEMPORARY"}


def _job_view(job, base):
    slug = job.get("slug")
    title = job.get("title") + " | Intrinsic Technology Group"
    descparts = [job.get("overview")] + list(job.get("responsibilities") or []) + list(job.get("requirements") or [])
    desc = fit_description(job.get("overview") or f"Open role: {job.get('title')}")
    sec = [_crumbs_html(f"/careers/{slug}"), f"<h1>{esc(job.get('title'))}</h1>",
           f"<p><strong>{esc(job.get('type') or '')}</strong> · {esc(job.get('location') or '')} · {esc(job.get('category') or '')}</p>"]
    if job.get("overview"):
        sec.append("<h2>Overview</h2><p>" + esc(job["overview"]) + "</p>")
    for label, key in (("What you'll do", "responsibilities"), ("Who you are", "requirements"), ("Preferred", "preferred")):
        if job.get(key):
            sec.append(f"<h2>{label}</h2><ul>" + "".join(f"<li>{esc(x)}</li>" for x in job[key]) + "</ul>")
    sec.append(f'<p><a href="/careers/{esc(slug)}#apply">Apply for this position</a></p>')
    sec.append(_nav_and_contact(base))
    ld = {"@context": "https://schema.org", "@type": "JobPosting", "title": job.get("title"),
          "description": " ".join([x for x in descparts if x]), "datePosted": job.get("created_at") or None,
          "employmentType": _EMP.get(str(job.get("type") or "").lower().strip(), "FULL_TIME"),
          "hiringOrganization": {"@type": "Organization", "name": ORG["name"], "sameAs": base, "logo": base + "/favicon-512.png"},
          "directApply": True}
    loc = str(job.get("location") or "")
    if re.search(r"remote|telecommute", loc, re.I):
        ld["jobLocationType"] = "TELECOMMUTE"
        ld["applicantLocationRequirements"] = {"@type": "Country", "name": "USA"}
    else:
        bits = [s.strip() for s in re.sub(r"^hybrid[\s—-]*", "", loc, flags=re.I).split(",")]
        ld["jobLocation"] = {"@type": "Place", "address": {"@type": "PostalAddress", "addressLocality": bits[0] if bits else "New York", "addressRegion": bits[1] if len(bits) > 1 else "NY", "addressCountry": "US"}}
    return title, desc, "\n".join(sec), [ld], None


def _error_html(template, code, base):
    title = ("Page Not Found (404)" if code == 404 else "Page No Longer Available (410)") + " | Intrinsic Technology Group"
    msg = ("The page you are looking for could not be found." if code == 404
           else "This page is no longer available.")
    html = _meta_head(template, title=title, description=msg, canonical="", robots="noindex, follow",
                      og_image=f"{base}/api/og/page.png?title=Not%20Found", og_type="website", extra_ld=[])
    body = (f'<main><h1>{code} — {esc(msg)}</h1>'
            f'<p>Try our <a href="/">home page</a>, <a href="/services/managed-it">services</a>, '
            f'<a href="/industries">industries</a>, or <a href="/contact">contact us</a>.</p></main>')
    return _inject_body(html, body)
