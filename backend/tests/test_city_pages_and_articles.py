"""15 Dec 2026 release: Boston and Washington DC pages, articles 03-05, article covers, llms.txt.
Runs against an in-memory database (no server needed):

    cd backend && python -m pytest tests/test_city_pages_and_articles.py -n 0
"""
import asyncio
import html as html_lib
import json
import re
from pathlib import Path

import pytest

mongomock_motor = pytest.importorskip("mongomock_motor")

import content_updates                                   # noqa: E402
import ssr_render                                        # noqa: E402
from location_pages import LOCATION_PAGES                # noqa: E402
from ssr import FAQS, ROUTES                             # noqa: E402

REPO = Path(__file__).resolve().parents[2]
BASE = "https://intrinsicamerica.com"
TEMPLATE = ('<html><head><title>x</title><meta name="description" content="x" /><meta name="keywords" content="x" />'
            '<meta property="og:title" content="x" /><meta property="og:description" content="x" /><meta property="og:url" content="x" />'
            '<meta property="og:type" content="x" /><meta property="og:image" content="x" /><meta name="twitter:title" content="x" />'
            '<meta name="twitter:description" content="x" /><meta name="twitter:image" content="x" /><meta name="robots" content="index, follow" />'
            '</head><body><div id="root"></div></body></html>')
SEO = {"canonical_base": BASE, "site_name": "Intrinsic Technology Group", "title_template": "{title} | Intrinsic Technology Group",
       "default_title": "Home title", "default_description": "Home description.", "robots_default": "index, follow",
       "geo": {"site_summary": "A managed service provider.", "faqs": [{"q": "Where are you?", "a": "New York."}]}, "pages": {}}
NEW_ARTICLES = {
    "when-to-change-it-service-provider": "When to Change Your IT Service Provider | Intrinsic Technology Group",
    "cybersecurity-wealth-management-firms": "Cybersecurity for Wealth Management Firms | Intrinsic Technology Group",
    "managed-it-vs-co-managed-it": "Managed IT vs. Co-Managed IT Services | Intrinsic Technology Group",
}


def run(coro):
    return asyncio.run(coro)


def fresh_db():
    return mongomock_motor.AsyncMongoMockClient()["intrinsic_test"]


def render(path, db=None):
    return run(ssr_render.render(path, "intrinsicamerica.com", db if db is not None else fresh_db(), SEO, TEMPLATE))["html"]


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from strings(v)


class TestCityPages:
    def test_server_copy_is_the_same_text_as_the_page_code(self):
        source = (REPO / "frontend/src/pages/LocationPage.jsx").read_text(encoding="utf-8")
        for path, page in LOCATION_PAGES.items():
            for text in strings({k: v for k, v in page.items() if k not in ("path", "label")}):
                assert text in source, f"{path}: not in LocationPage.jsx: {text[:70]}"

    def test_routes_titles_and_descriptions(self):
        assert set(LOCATION_PAGES) == {"/service-areas/boston", "/service-areas/washington-dc", "/service-areas/new-york",
                                       "/service-areas/new-jersey", "/service-areas/paterson-nj", "/industries/law-firms"}
        for path, page in LOCATION_PAGES.items():
            route = ROUTES[path]
            assert route["kind"] == ("industry" if path.startswith("/industries/") else "location") and route["title"] == page["title"]
            html = render(path)
            title = html_lib.unescape(re.search(r"<title>(.*?)</title>", html, re.S).group(1))
            description = html_lib.unescape(re.search(r'<meta name="description" content="([^"]*)"', html).group(1))
            assert title == page["seo_title"] and title.endswith(" | Intrinsic Technology Group")
            assert description == page["description"] and len(description) >= 60
            assert f'<link rel="canonical" href="{BASE}{path}"' in html
            assert 'content="index, follow"' in html

    def test_full_page_text_is_in_the_page_source(self):
        for path, page in LOCATION_PAGES.items():
            html = html_lib.unescape(render(path))
            assert html.count("<h1>") == 1 and f"<h1>{page['title']}</h1>" in html
            for text in strings({k: v for k, v in page.items() if k not in ("path", "label", "seo_title", "description", "city")}):
                if not text.startswith("/"):
                    assert text in html, f"{path}: missing from the page source: {text[:70]}"
            for item in page["services"]["items"]:
                assert f'<a href="{item["to"]}">{item["title"]}</a>' in html and item["to"] in ROUTES
            assert f'<a href="{page["case_study"]["to"]}">Read the Case Study</a>' in html
            assert '<a href="/contact">Talk to Our Team</a>' in html

    def test_structured_data_matches_the_visible_page(self):
        for path, page in LOCATION_PAGES.items():
            html = render(path)
            blocks = [json.loads(b) for b in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S)]
            flat = [x for b in blocks for x in (b if isinstance(b, list) else b.get("@graph", [b]))]
            faq = next(x for x in flat if x.get("@type") == "FAQPage")
            assert [(q["name"], q["acceptedAnswer"]["text"]) for q in faq["mainEntity"]] == [(f["q"], f["a"]) for f in page["faqs"]]
            assert FAQS[path] == [(f["q"], f["a"]) for f in page["faqs"]]
            service = next(x for x in flat if x.get("@type") == "Service")
            assert service["name"] == page["title"] and service["areaServed"] == page["city"] and service["url"] == BASE + path
            crumbs = next(x for x in flat if x.get("@type") == "BreadcrumbList")
            assert crumbs["itemListElement"][-1]["name"] == ROUTES[path]["label"]

    def test_every_page_links_to_the_service_areas(self):
        html = render("/about")
        for path in ("/service-areas/new-york", "/service-areas/new-jersey", "/service-areas/boston", "/service-areas/washington-dc"):
            assert f'<a href="{path}">' in html

    def test_sitemap_and_admin_list_include_the_city_pages(self):
        server = (REPO / "backend/server.py").read_text(encoding="utf-8")
        routes = server[server.index("SEO_STATIC_ROUTES = ["): server.index("DEFAULT_SEO = {")]
        assert '"/service-areas/boston"' in routes and '"/service-areas/washington-dc"' in routes
        front = (REPO / "frontend/src/lib/seoRoutes.js").read_text(encoding="utf-8")
        assert 'path: "/service-areas/boston"' in front and 'path: "/service-areas/washington-dc"' in front


class TestNewArticles:
    def publish(self):
        async def go():
            db = fresh_db()
            applied = await content_updates.apply_content_updates(db)
            # the articles of this release; the scheduled January 2027 articles have their own tests
            return db, applied, [p async for p in db.blogs.find({"published": True, "publish_at": {"$exists": False}}, {"_id": 0}).sort("order", 1)]
        return run(go())

    def test_three_articles_are_published_with_the_brief_setup(self):
        db, applied, posts = self.publish()
        by_slug = {p["slug"]: p for p in posts}
        assert len(posts) == 5 and set(NEW_ARTICLES) <= set(by_slug)
        for slug, seo_title in NEW_ARTICLES.items():
            post = by_slug[slug]
            assert post["seo_title"] == seo_title and seo_title.endswith(" | Intrinsic Technology Group")
            # the client's meta description, used as written (article 05's is 163 characters)
            assert 100 <= len(post["seo_description"]) <= 165 and post["excerpt"] == post["seo_description"]
            assert not re.search(r"\bIntrinsic\b(?! Technology Group)", post["content"] + post["seo_title"] + post["seo_description"])
            assert post["author"] == "Intrinsic Technology Group" and post["resource_type"] == "article"
            assert post["image"] == f"/images/articles/{slug}.svg" and (REPO / "frontend/public" / post["image"].lstrip("/")).exists()
            assert re.fullmatch(r"\d{2} [A-Z][a-z]{2} \d{4}", post["date"])
            assert not re.search(r"(?m)^# ", post["content"]) and "PUBLISHING BRIEF" not in post["content"].upper()

    def test_links_inside_the_articles_point_at_real_pages(self):
        db, applied, posts = self.publish()
        slugs = {p["slug"] for p in posts}
        for post in posts:
            if post["slug"] not in NEW_ARTICLES:
                continue
            links = re.findall(r"\]\(([^)\s]+)\)", post["content"])
            internal = [u for u in links if u.startswith("/")]
            assert len(internal) >= 6, post["slug"]
            for url in internal:
                assert "?" not in url and "utm_" not in url, url
                assert url in ROUTES or (url.startswith("/blog/") and url[len("/blog/"):] in slugs), f"{post['slug']} links to an unknown page: {url}"
        wealth = next(p for p in posts if p["slug"] == "cybersecurity-wealth-management-firms")
        assert any(u.startswith("https://www.sec.gov/") for u in re.findall(r"\]\(([^)\s]+)\)", wealth["content"]))

    def test_article_pages_in_the_page_source(self):
        db, applied, posts = self.publish()
        for slug, seo_title in NEW_ARTICLES.items():
            html = render(f"/blog/{slug}", db)
            assert html_lib.unescape(re.search(r"<title>(.*?)</title>", html, re.S).group(1)) == seo_title
            post = next(p for p in posts if p["slug"] == slug)
            assert html_lib.unescape(re.search(r'<meta name="description" content="([^"]*)"', html).group(1)) == post["seo_description"]
            assert f'<link rel="canonical" href="{BASE}/blog/{slug}"' in html and html.count("<h1") == 1
            assert '"@type": "Article"' in html or '"@type":"Article"' in html or "BlogPosting" in html
        listing = render("/resources", db)
        assert listing.count("<h1>") == 1 and "<h1>Resources and Insights</h1>" in listing
        for slug in NEW_ARTICLES:
            assert f'href="/blog/{slug}"' in listing

    def test_service_pages_link_to_the_articles_once_published(self):
        db, applied, posts = self.publish()
        wanted = {"/services/managed-it": ["when-to-change-it-service-provider", "managed-it-vs-co-managed-it"],
                  "/services/co-managed-it": ["managed-it-vs-co-managed-it", "when-to-change-it-service-provider"],
                  "/services/cybersecurity": ["cybersecurity-wealth-management-firms"],
                  "/services/security-governance-compliance": ["cybersecurity-wealth-management-firms"],
                  "/industries/financial-services": ["cybersecurity-wealth-management-firms"]}
        for path, slugs in wanted.items():
            html, before = render(path, db), render(path)
            for slug in slugs:
                assert f'href="/blog/{slug}"' in html, (path, slug)
                assert f'href="/blog/{slug}"' not in before            # never a link to an unpublished article


class TestArticleCovers:
    def test_cover_is_added_only_where_an_article_has_no_picture(self):
        async def go():
            db = fresh_db()
            await db.blogs.insert_many([
                {"id": "a", "slug": "cybersecurity-managed-it", "title": "Cybersecurity as Part of Effective IT Management", "published": True},
                {"id": "b", "slug": "choosing-it-services-partner", "title": "What to Look for in an IT Services Partner",
                 "image": "https://images.example.com/photo.jpg", "published": True},
                {"id": "c", "slug": "another-article", "title": "Another", "published": True}])
            result = await content_updates.apply_article_covers(db, "article-covers-v1")
            posts = {p["id"]: p async for p in db.blogs.find({})}
            return result, posts, await db.content_backups.count_documents({"collection": "blogs"})
        result, posts, backups = run(go())
        assert posts["a"]["image"] == "/images/articles/cybersecurity-managed-it.svg"
        assert posts["b"]["image"] == "https://images.example.com/photo.jpg"          # a picture chosen in the admin panel stays
        assert "image" not in posts["c"] and backups == 1
        assert result == "covers added: cybersecurity-managed-it"

    def test_cover_files_exist(self):
        for image in content_updates.ARTICLE_COVERS.values():
            svg = (REPO / "frontend/public" / image.lstrip("/")).read_text(encoding="utf-8")
            assert svg.startswith("<svg") and 'viewBox="0 0 1200 520"' in svg and 'aria-label="' in svg


class TestLlmsTxt:
    def test_lists_every_page_article_and_case_study_with_a_description(self):
        posts = [{"title": "An article", "slug": "an-article", "excerpt": "What it covers."}]
        cases = [{"title": "Case One", "summary": "What was done."}]
        text = ssr_render.llms_text(SEO, BASE, posts, cases)
        assert text.startswith("# Intrinsic Technology Group\n\n> A managed service provider.\n")
        for path, route in ROUTES.items():
            assert f"]({BASE}{path})" in text, path
        assert f"- [Boston IT Services]({BASE}/service-areas/boston): Managed IT services for Boston businesses." in text
        assert f"- [An article]({BASE}/blog/an-article): What it covers." in text
        assert f"- [Case One]({BASE}/case-studies/case-one): What was done." in text
        assert "## FAQ\n### Where are you?\nNew York." in text and f"- [Home]({BASE}/): Home description." in text

    def test_saved_description_and_admin_text_win(self):
        seo = {**SEO, "pages": {"/about": {"description": "Saved in the admin panel."}}}
        assert f"- [About Us]({BASE}/about): Saved in the admin panel." in ssr_render.llms_text(seo, BASE, [], [])
        custom = {**SEO, "geo": {**SEO["geo"], "llms_txt": "# Custom text"}}
        assert ssr_render.llms_text(custom, BASE, [], []) == "# Custom text"


class TestBrowserAndServerUseTheSameDescriptions:
    def test_default_descriptions_match(self):
        front = (REPO / "frontend/src/lib/seoRoutes.js").read_text(encoding="utf-8")
        found = dict(re.findall(r'\{ path: "([^"]+)", label: "[^"]*", title: "[^"]*", description: "((?:[^"\\]|\\.)*)" \}', front))
        assert set(found) == set(ROUTES)
        for path, route in ROUTES.items():
            assert json.loads('"' + found[path] + '"') == route["description"], path
