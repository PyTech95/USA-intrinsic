"""Managed IT pricing page, law firms page and Paterson page: same copy for visitors and crawlers,
registered everywhere a page has to be (sitemap, admin SEO list, llms.txt, redirects)."""
import asyncio
import html as html_lib
import json
import re
from pathlib import Path

import pytest

mongomock_motor = pytest.importorskip("mongomock_motor")

import ssr_render                                        # noqa: E402
from location_pages import LOCATION_PAGES                # noqa: E402
from pricing_page import PRICING_PAGE                    # noqa: E402
from ssr import FAQS, REDIRECTS, ROUTES                  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
BASE = "https://intrinsicamerica.com"
TEMPLATE = ('<html><head><title>x</title><meta name="description" content="x" /><meta name="robots" content="index, follow" />'
            '</head><body><div id="root"></div></body></html>')
SEO = {"canonical_base": BASE, "site_name": "Intrinsic Technology Group", "title_template": "{title} | Intrinsic Technology Group",
       "default_title": "Home title", "default_description": "Home description.", "robots_default": "index, follow",
       "geo": {}, "pages": {}}


def render(path):
    db = mongomock_motor.AsyncMongoMockClient()["intrinsic_test"]
    return asyncio.run(ssr_render.render(path, "intrinsicamerica.com", db, SEO, TEMPLATE))["html"]


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from strings(v)


def test_react_page_has_the_same_copy():
    front = (REPO / "frontend/src/data/pricingPage.js").read_text(encoding="utf-8")
    data = json.loads(front[front.index("= ") + 2: front.rindex(";")])
    assert data == PRICING_PAGE


def test_pricing_page_source():
    html = html_lib.unescape(render(PRICING_PAGE["path"]))
    assert html.count("<h1>") == 1 and f"<h1>{PRICING_PAGE['title']}</h1>" in html
    title = re.search(r"<title>(.*?)</title>", html, re.S).group(1)
    assert title == PRICING_PAGE["seo_title"]
    for text in strings({k: v for k, v in PRICING_PAGE.items() if k not in ("path", "label", "seo_title", "description", "eyebrow")}):
        if isinstance(text, str) and not text.startswith(("http", "/")):
            assert text in html, f"missing from the page source: {text[:70]}"
    assert "<table>" in html and '<a href="/contact">Talk to Our Team</a>' in html
    assert FAQS[PRICING_PAGE["path"]] == [(f["q"], f["a"]) for f in PRICING_PAGE["faqs"]]


def test_old_calculator_address_goes_to_the_pricing_page():
    assert REDIRECTS["/cost-calculator"] == "/managed-it-pricing"
    app = (REPO / "frontend/src/App.js").read_text(encoding="utf-8")
    assert '<Route path="/cost-calculator" element={<Navigate to="/managed-it-pricing" replace />} />' in app


def test_new_pages_are_listed_everywhere():
    server = (REPO / "backend/server.py").read_text(encoding="utf-8")
    routes = server[server.index("SEO_STATIC_ROUTES = ["): server.index("DEFAULT_SEO = {")]
    front = (REPO / "frontend/src/lib/seoRoutes.js").read_text(encoding="utf-8")
    llms = (REPO / "frontend/public/llms.txt").read_text(encoding="utf-8")
    for path in ("/managed-it-pricing", "/industries/law-firms", "/service-areas/paterson-nj"):
        assert path in ROUTES
        assert f'"{path}"' in routes and f'path: "{path}"' in front and f"{BASE}{path}" in llms


def test_city_and_law_pages_link_to_real_pages():
    for path, page in LOCATION_PAGES.items():
        links = [it["to"] for it in page["services"]["items"]] + [page["case_study"]["to"]]
        if page.get("areas", {}).get("note"):
            links.append(page["areas"]["note"]["to"])
        for to in links:
            assert to in ROUTES or to.startswith("/case-studies/"), f"{path}: {to}"
        html = html_lib.unescape(render(path))
        if page.get("office"):
            assert f"Office: {page['office']}" in html
        for item in page.get("areas", {}).get("items", []):
            assert f"<h3>{item['name']}</h3>" in html


def test_law_firms_page_is_an_industry_page_with_service_markup():
    html = render("/industries/law-firms")
    blocks = [json.loads(b) for b in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S)]
    flat = [x for b in blocks for x in (b if isinstance(b, list) else b.get("@graph", [b]))]
    assert any(x.get("@type") == "Service" for x in flat)
    crumbs = next(x for x in flat if x.get("@type") == "BreadcrumbList")
    assert [i["name"] for i in crumbs["itemListElement"]] == ["Home", "Industries", "Law Firms"]
