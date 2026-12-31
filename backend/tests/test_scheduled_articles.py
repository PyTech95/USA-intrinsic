"""Tests for scheduled articles and for the six Month 2 articles scheduled across January 2027:
the publishing rules, the content, the one-time database update, and what the site shows before
and after each publication time. Runs against an in-memory database (no server needed):

    cd backend && python -m pytest tests/test_scheduled_articles.py -n 0
"""
import asyncio
import html as html_lib
import json
import os
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path

import pytest

mongomock_motor = pytest.importorskip("mongomock_motor")

import content_updates                                                          # noqa: E402
import publishing                                                               # noqa: E402
import ssr_render                                                               # noqa: E402
from ssr import ROUTES                                                          # noqa: E402
from scripts.seed_month2_articles import ARTICLES, page_style                   # noqa: E402

BASE = "https://intrinsicamerica.com"
NAME = "Intrinsic Technology Group"
REPO = Path(__file__).resolve().parents[2]
PUBLIC = REPO / "frontend" / "public"
SEO = {"canonical_base": BASE, "title_template": "{title} | Intrinsic Technology Group",
       "default_title": "Intrinsic Technology Group", "default_description": "Default.", "robots_default": "index, follow",
       "geo": {"faqs": []}, "pages": {}}
TEMPLATE = ('<html><head><title>x</title><meta name="description" content="x" /><meta property="og:title" content="x" />'
            '<meta property="og:description" content="x" /><meta property="og:url" content="x" /><meta property="og:type" content="x" />'
            '<meta property="og:image" content="x" /><meta name="twitter:title" content="x" /><meta name="twitter:description" content="x" />'
            '<meta name="twitter:image" content="x" /><meta name="robots" content="index, follow" /></head><body><div id="root"></div></body></html>')
SHORT_NAME = re.compile(r"(?<![@./#\w-])Intrinsic\b(?! Tech| America)")
POSTS = [a for _, a in ARTICLES]
BY_SLUG = {a["slug"]: a for a in POSTS}
SUPPORT, INCLUDE, HIPAA, SOC, RANSOMWARE, ROADMAP = [a["slug"] for a in POSTS]
# the days the client chose, 9:00 in New York (UTC-5 in January)
DAYS = {SUPPORT: "2027-01-05", INCLUDE: "2027-01-08", HIPAA: "2027-01-14", SOC: "2027-01-19", RANSOMWARE: "2027-01-22", ROADMAP: "2027-01-28"}


def run(coro):
    return asyncio.run(coro)


def fresh_db():
    return mongomock_motor.AsyncMongoMockClient()["intrinsic_test"]


@pytest.fixture
def clock(monkeypatch):
    """Set the site's clock: clock("2027-01-05T13:59:59Z")."""
    def set_to(text):
        moment = datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        monkeypatch.setattr(publishing, "now", lambda: moment)
    return set_to


def plain(markdown):
    return re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", markdown)


class TestPublishingRules:
    def test_publication_time_is_kept_in_one_form(self):
        assert publishing.normalize("2027-01-05T14:00:00Z") == "2027-01-05T14:00:00Z"
        assert publishing.normalize("2027-01-05T09:00:00-05:00") == "2027-01-05T14:00:00Z"          # New York time
        assert publishing.normalize("2027-01-05T19:30:00+05:30") == "2027-01-05T14:00:00Z"          # India time
        assert publishing.normalize("2027-01-05T14:00") == "2027-01-05T14:00:00Z"                   # no zone: UTC
        assert publishing.normalize("2027-01-05T14:00:00.250Z") == "2027-01-05T14:00:00Z"
        assert publishing.normalize("") == "" and publishing.normalize(None) == "" and publishing.normalize("  ") == ""
        for wrong in ("tomorrow", "05 Jan 2027", "2027-13-40T00:00:00Z"):
            with pytest.raises(ValueError):
                publishing.normalize(wrong)

    def test_the_printed_date_follows_new_york(self):
        assert publishing.display_date("2027-01-05T14:00:00Z") == "05 Jan 2027"
        assert publishing.display_date("2027-01-06T01:00:00Z") == "05 Jan 2027"                     # 8 pm on the 5th in New York
        assert publishing.display_date("2027-07-01T03:59:00Z") == "30 Jun 2027"                     # summer time
        assert publishing.display_date("") == ""

    def test_which_articles_are_public(self, clock):
        clock("2027-01-05T14:00:00Z")
        docs = [{"id": "plain", "published": True},
                {"id": "blank", "published": True, "publish_at": ""}, {"id": "none", "published": True, "publish_at": None},
                {"id": "due", "published": True, "publish_at": "2027-01-05T14:00:00Z"},
                {"id": "past", "published": True, "publish_at": "2026-12-01T00:00:00Z"},
                {"id": "later", "published": True, "publish_at": "2027-01-05T14:00:01Z"},
                {"id": "draft", "published": False}, {"id": "draft-past", "published": False, "publish_at": "2026-12-01T00:00:00Z"},
                {"id": "no-flag"}]

        async def go():
            db = fresh_db()
            await db.blogs.insert_many([dict(d) for d in docs])
            return sorted([d["id"] async for d in db.blogs.find(publishing.live_query())])
        assert run(go()) == ["blank", "due", "none", "past", "plain"]
        by_id = {d["id"]: d for d in docs}
        assert [k for k, d in by_id.items() if publishing.is_live(d)] == ["plain", "blank", "none", "due", "past"]
        assert [k for k, d in by_id.items() if publishing.is_scheduled(d)] == ["later"]
        clock("2027-01-05T14:00:01Z")
        assert publishing.is_live(by_id["later"]) and not publishing.is_scheduled(by_id["later"])


class TestContent:
    def test_six_articles_on_the_days_the_client_chose(self):
        assert [key for key, _ in ARTICLES] == [f"article-{slug}-v1" for slug in DAYS]
        assert [a["publish_at"] for a in POSTS] == [f"{day}T14:00:00Z" for day in DAYS.values()]     # 9:00 in New York
        weekdays = [publishing.parse(a["publish_at"]).astimezone(publishing.OFFICE_TZ).strftime("%A %H:%M") for a in POSTS]
        assert weekdays == ["Tuesday 09:00", "Friday 09:00", "Thursday 09:00", "Tuesday 09:00", "Friday 09:00", "Thursday 09:00"]
        assert all(a["published"] is True and a["resource_type"] == "article" and a["author"] == NAME for a in POSTS)

    def test_titles_categories_and_addresses(self):
        assert [(a["title"], a["category"]) for a in POSTS] == [
            ("The Operational Impact of Ineffective IT Support", "Managed IT"),
            ("What Should Managed IT Services Include?", "Managed IT"),
            ("HIPAA Compliance for Healthcare Organizations: IT and Cybersecurity Responsibilities", "Healthcare"),
            ("How a 24/7 Security Operations Center (SOC) Works", "Cybersecurity"),
            ("Ransomware Recovery: Is Your Business Prepared?", "Cybersecurity"),
            ("Building a Technology Roadmap That Supports Business Growth", "Strategic IT Planning")]
        assert list(BY_SLUG) == ["operational-impact-of-ineffective-it-support", "what-should-managed-it-services-include",
                                 "hipaa-compliance-healthcare-it-cybersecurity", "how-24-7-security-operations-center-works",
                                 "ransomware-recovery-business-preparedness", "building-a-technology-roadmap"]

    def test_search_fields_use_the_full_company_name(self):
        assert [a["seo_title"] for a in POSTS] == [
            f"The Operational Impact of Ineffective IT Support | {NAME}", f"What Should Managed IT Services Include? | {NAME}",
            f"HIPAA Compliance and Healthcare IT Security | {NAME}", f"How a 24/7 Security Operations Center (SOC) Works | {NAME}",
            f"Ransomware Recovery and Business Preparedness | {NAME}", f"How to Build a Technology Roadmap | {NAME}"]
        for a in POSTS:
            assert a["seo_description"] == a["excerpt"] and 120 <= len(a["excerpt"]) <= 165
            assert a["seo_keywords"] and not a["seo_keywords"].endswith(".")
            text = json.dumps(a, ensure_ascii=False)
            assert not SHORT_NAME.search(text) and "ITG" not in text

    def test_the_three_sentences_are_as_the_client_approved(self):
        support, ransomware = plain(BY_SLUG[SUPPORT]["content"]), plain(BY_SLUG[RANSOMWARE]["content"])
        assert ("Proactive IT management examines recurring incidents, monitors system health, identifies emerging problems "
                "and schedules preventive maintenance.") in support
        assert ("Effective cybersecurity requires coordination with ongoing IT operations, particularly as employees join and leave, "
                "applications change and technology environments evolve.") in support
        assert ("Backup coverage should extend to critical applications, cloud workloads and system configurations required to "
                "restore essential services.") in ransomware
        assert "identifying emerging problems" not in support and "join and leave;" not in support
        assert "critical applications;" not in ransomware

    def test_the_company_block_closes_each_article(self):
        for a in POSTS:
            blocks = [b for b in a["company"].strip().split("\n\n")]
            assert blocks[0] == f"## {NAME}" and blocks[1].startswith(f"{NAME} is a managed IT services and cybersecurity partner")
            assert blocks[-1].startswith("[Speak with our team](/contact) about ") and blocks[-1].endswith(".")
            assert f"## {NAME}" not in a["content"]                     # the description is not an article section
        first = BY_SLUG[SUPPORT]["company"]
        assert first.strip().endswith("[Speak with our team](/contact) about your organization's IT support requirements and operational challenges.")
        assert "wealth management" not in first and "your firm's" not in first and len(first.strip().split("\n\n")) == 4
        assert "wealth management" not in BY_SLUG[SUPPORT]["content"]

    def test_headings_follow_the_briefs(self):
        h2 = [len(re.findall(r"(?m)^## ", a["content"])) for a in POSTS]
        h3 = [len(re.findall(r"(?m)^### ", a["content"])) for a in POSTS]
        assert h2 == [6, 7, 7, 8, 6, 4]
        assert h3[0] >= 1 and h3[4] == 6 and h3[5] == 6 and h3[1] == h3[2] == h3[3] == 0
        for a in POSTS:
            assert not re.search(r"(?m)^# ", a["content"])              # one H1: the title
            assert "PUBLISHING INSTRUCTIONS" not in a["content"].upper() and "<" not in a["content"]
            assert "|" not in a["content"]                              # no tables

    def test_links_point_at_real_pages(self):
        for a in POSTS:
            links = re.findall(r"\]\(([^)\s]+)\)", a["content"] + a["company"])
            assert "/contact" in links
            for url in links:
                if url.startswith("/"):
                    assert url in ROUTES, f"{a['slug']} links to an unknown page: {url}"
                    assert not url.startswith("/blog/")                 # no link to an article that may not be public yet
                else:
                    assert url.startswith("https://") and re.match(r"https://(www\.hhs\.gov|csrc\.nist\.gov|www\.cisa\.gov)/", url), url
        assert "(/services/backup-disaster-recovery)" in BY_SLUG[RANSOMWARE]["content"] + BY_SLUG[RANSOMWARE]["company"]

    def test_covers_are_in_the_site_and_shown_whole(self):
        from PIL import Image
        names = ["operational-impact-of-ineffective-it-support", "what-should-managed-it-services-include", "hipaa-compliance-healthcare-it-cybersecurity",
                 "24-7-security-operations-center", "ransomware-recovery-readiness", "technology-roadmap"]
        assert [a["image"] for a in POSTS] == [f"/images/articles/{n}.webp" for n in names]
        for a in POSTS:
            assert a["image_fit"] == "contain" and a["image_alt"].startswith("Abstract ") and a["image_alt"].endswith(".")
            with Image.open(PUBLIC / a["image"].lstrip("/")) as im:
                assert im.format == "WEBP" and im.size[0] >= 1000
            assert (PUBLIC / a["image"].lstrip("/")).stat().st_size < 300_000


class TestUpdate:
    def apply(self, before=()):
        async def go():
            db = fresh_db()
            for doc in before:
                await db.blogs.insert_one(dict(doc))
            first = await content_updates.apply_content_updates(db)
            second = await content_updates.apply_content_updates(db)
            posts = {p["slug"]: p async for p in db.blogs.find({"slug": {"$in": list(DAYS)}}, {"_id": 0})}
            records = {r["key"]: r async for r in db.content_updates.find({"key": {"$regex": "^article-"}})}
            styles = [e async for e in db.live_edits.find({}, {"_id": 0})]
            backups = await db.content_backups.count_documents({"collection": "blogs"})
            return first, second, posts, records, styles, backups
        return run(go())

    def test_the_six_are_entered_once_published_and_dated_on_their_day(self):
        first, second, posts, records, styles, backups = self.apply()
        keys = [key for key, _ in ARTICLES]
        assert [k for k in first if k in keys] == keys and not [k for k in second if k in keys]
        assert list(posts) and set(posts) == set(DAYS) and backups == 0
        dates = {slug: posts[slug]["date"] for slug in DAYS}
        assert dates == {SUPPORT: "05 Jan 2027", INCLUDE: "08 Jan 2027", HIPAA: "14 Jan 2027", SOC: "19 Jan 2027", RANSOMWARE: "22 Jan 2027", ROADMAP: "28 Jan 2027"}
        for (key, article) in ARTICLES:
            post = posts[article["slug"]]
            assert post["published"] is True and post["publish_at"] == article["publish_at"] and post["id"] and post["created_at"]
            assert post["content"] == article["content"] and post["company"] == article["company"]
            assert records[key]["inserted"] is True
            assert records[key]["result"] == f"inserted; scheduled for {article['publish_at']}; page style settings added: {len(page_style(article))}"
        orders = [posts[slug]["order"] for slug in DAYS]
        assert orders == sorted(orders) and len(set(orders)) == 6                # in publication order, after the existing articles

    def test_each_page_gets_the_house_type_sizes(self):
        _, _, _, _, styles, _ = self.apply()
        for article in POSTS:
            path = f"/blog/{article['slug']}"
            mine = {e["selector"]: e["props"] for e in styles if e["path"] == path}
            assert mine == dict(page_style(article))
            assert mine['[data-testid="blog-post-title"]'] == {"fontSize": "28"}
            assert mine['[data-testid="blog-post-image"]'] == {"maxHeight": "380"}
            assert mine['[data-testid="blog-post-company"] [data-testid="markdown-body"] > h2'] == {"fontSize": "24"}
            sections = len(re.findall(r"(?m)^## ", article["content"]))
            assert sum(1 for s, p in mine.items() if "blog-post-body" in s and p == {"fontSize": "22"}) == sections

    def test_a_draft_is_replaced_and_a_published_article_is_left_alone(self):
        draft = {"id": "d1", "order": 0, "title": BY_SLUG[SOC]["title"], "content": "Half-finished", "published": False}
        live = {"id": "p1", "order": 1, "slug": HIPAA, "title": "Edited by the admin", "content": "Admin's own version", "published": True}
        _, _, posts, records, styles, backups = self.apply([draft, live])
        assert posts[SOC]["id"] == "d1" and posts[SOC]["content"] == BY_SLUG[SOC]["content"] and posts[SOC]["date"] == "19 Jan 2027" and backups == 1
        assert records[f"article-{SOC}-v1"]["result"].startswith("draft replaced; scheduled for 2027-01-19T14:00:00Z")
        assert posts[HIPAA]["content"] == "Admin's own version" and "publish_at" not in posts[HIPAA]
        assert records[f"article-{HIPAA}-v1"]["result"] == "already published"
        assert not [e for e in styles if e["path"] == f"/blog/{HIPAA}"]


async def site(db=None):
    db = db if db is not None else fresh_db()
    await content_updates.apply_content_updates(db)
    return db


def get(db, path):
    return run(ssr_render.render(path, "intrinsicamerica.com", db, SEO, TEMPLATE))


def ld(html, kind):
    data = [json.loads(html_lib.unescape(x)) for x in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S)]
    return next(d for block in data for d in (block if isinstance(block, list) else [block]) if d.get("@type") == kind)


class TestBeforeAndAfter:
    def test_hidden_until_its_time_then_public(self, clock):
        clock("2026-12-30T12:00:00Z")
        db = run(site())
        for slug in DAYS:
            assert get(db, f"/blog/{slug}")["status"] == 404
        resources = get(db, "/resources")["html"]
        assert not any(f"/blog/{slug}" in resources for slug in DAYS)
        clock("2027-01-05T13:59:59Z")                                    # one second before
        assert get(db, f"/blog/{SUPPORT}")["status"] == 404
        clock("2027-01-05T14:00:00Z")                                    # 9:00 in New York on Tuesday 5 January
        assert get(db, f"/blog/{SUPPORT}")["status"] == 200
        assert get(db, f"/blog/{INCLUDE}")["status"] == 404              # the next one waits for Friday
        resources = get(db, "/resources")["html"]
        assert f'<a href="/blog/{SUPPORT}">The Operational Impact of Ineffective IT Support</a>' in resources
        assert f"/blog/{INCLUDE}" not in resources
        clock("2027-01-28T14:00:00Z")
        assert all(get(db, f"/blog/{slug}")["status"] == 200 for slug in DAYS)
        assert all(f"/blog/{slug}" in get(db, "/resources")["html"] for slug in DAYS)

    def test_an_article_page_for_search_engines(self, clock):
        clock("2027-01-22T14:00:00Z")
        db = run(site())
        article = BY_SLUG[RANSOMWARE]
        html = get(db, f"/blog/{RANSOMWARE}")["html"]
        assert html_lib.unescape(re.search(r"<title>(.*?)</title>", html, re.S).group(1)) == f"Ransomware Recovery and Business Preparedness | {NAME}"
        assert html_lib.unescape(re.search(r'<meta name="description" content="([^"]*)"', html).group(1)) == article["excerpt"]
        assert f'<link rel="canonical" href="{BASE}/blog/{RANSOMWARE}"' in html
        assert html.count("<h1>") == 1 and "<h1>Ransomware Recovery: Is Your Business Prepared?</h1>" in html
        assert html.count("<h2>") >= 7 and html.count("<h3>") == 6
        assert f'<img src="{article["image"]}" alt="{html_lib.escape(article["image_alt"])}" />' in html
        assert f'<aside aria-label="About {NAME}"><h2>{NAME}</h2>' in html
        assert '<a href="/services/backup-disaster-recovery">backup and disaster recovery</a>' in html
        assert '<a href="/contact">Speak with our team</a> about your organization&#x27;s ransomware recovery preparedness' in html \
            or "<a href=\"/contact\">Speak with our team</a> about your organization's ransomware recovery preparedness" in html
        assert "By Intrinsic Technology Group · 22 Jan 2027" in html
        post = ld(html, "BlogPosting")
        assert post["headline"] == article["title"] and post["description"] == article["excerpt"]
        assert post["datePublished"] == post["dateModified"] == "2027-01-22T14:00:00Z"
        assert post["author"] == {"@type": "Organization", "name": NAME}
        assert post["publisher"] == {"@type": "Organization", "name": NAME, "logo": {"@type": "ImageObject", "url": f"{BASE}/favicon-512.png"}}
        assert post["mainEntityOfPage"] == f"{BASE}/blog/{RANSOMWARE}" and post["articleSection"] == "Cybersecurity"
        crumbs = ld(html, "BreadcrumbList")
        assert [(i["name"], i["item"]) for i in crumbs["itemListElement"]] == [
            ("Home", BASE + "/"), ("Resources and Insights", BASE + "/resources"), (article["title"], f"{BASE}/blog/{RANSOMWARE}")]
        text = re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", html.split("<body", 1)[1])))
        assert not SHORT_NAME.search(text) and "[" not in text.replace("[data-", "")

    def test_articles_published_earlier_are_unchanged(self, clock):
        clock("2026-12-30T12:00:00Z")
        db = run(site())
        html = get(db, "/blog/managed-it-vs-co-managed-it")["html"]
        post = ld(html, "BlogPosting")
        assert "dateModified" not in post and "logo" not in post["publisher"] and "<aside" not in html

    def test_links_from_service_pages_appear_with_the_article(self, clock):
        db = run(site())
        expected = {"/services/managed-it": (INCLUDE, "What managed IT services should include"),
                    "/industries/healthcare": (HIPAA, "HIPAA compliance: IT and cybersecurity responsibilities"),
                    "/services/threat-detection-response": (SOC, "How a 24/7 security operations center works"),
                    "/services/cybersecurity": (SOC, "How a 24/7 security operations center works"),
                    "/services/backup-disaster-recovery": (RANSOMWARE, "Ransomware recovery: is your business prepared?"),
                    "/services/vcio-vciso": (ROADMAP, "Building a technology roadmap")}
        for page, (slug, label) in expected.items():
            link = f'<a href="/blog/{slug}">{html_lib.escape(label)}</a>'
            clock("2026-12-30T12:00:00Z")
            assert link not in get(db, page)["html"], page
            clock(f"{DAYS[slug]}T14:00:00Z")
            assert link in get(db, page)["html"], page
        clock("2027-01-22T14:00:00Z")
        mdr = get(db, "/services/threat-detection-response")["html"]
        assert f'/blog/{SOC}"' in mdr and f'/blog/{RANSOMWARE}"' in mdr

    def test_related_reading_under_the_articles(self, clock):
        db = run(site())
        clock("2027-01-08T14:00:00Z")
        second = get(db, f"/blog/{INCLUDE}")["html"]
        assert '<p>Related reading: <a href="/blog/choosing-it-services-partner">' in second
        assert f'<a href="/blog/{SUPPORT}">The operational impact of ineffective IT support</a>' in second
        assert f"/blog/{ROADMAP}" not in second                          # not public yet
        clock("2027-01-28T14:00:00Z")
        assert f'<a href="/blog/{ROADMAP}">Building a technology roadmap</a>' in get(db, f"/blog/{INCLUDE}")["html"]
        assert f'<a href="/blog/{SOC}">How a 24/7 security operations center works</a>' in get(db, f"/blog/{RANSOMWARE}")["html"]
        assert "Related reading" not in get(db, f"/blog/{SOC}")["html"] and "Related reading" not in get(db, f"/blog/{ROADMAP}")["html"]

    def test_the_browser_app_links_the_same_pages(self):
        front = (REPO / "frontend/src/components/shared/RelatedArticle.jsx").read_text(encoding="utf-8")
        for slug in DAYS:
            assert f'slug: "{slug}"' in front
        for page in ("ThreatDetection", "HealthcarePage", "VcioVciso", "BackupRecovery", "ManagedSupport", "Cybersecurity"):
            assert "<RelatedArticle items=" in (REPO / f"frontend/src/pages/{page}.jsx").read_text(encoding="utf-8"), page
        for page, slugs in ssr_render.RELATED_ARTICLES.items():
            if page.startswith("/blog/"):
                assert f'"{page[len("/blog/"):]}": [' in front, page


@pytest.fixture(scope="module")
def server_module():
    """The API module with an in-memory database. Skipped if it cannot be loaded in this environment."""
    import motor.motor_asyncio as motor_asyncio
    # The module reads these settings when it loads. Nothing here is a real value: the database is
    # in memory and the two secret settings are random for this run.
    for key, value in (("MONGO_URL", "in-memory-test-database"), ("DB_NAME", "intrinsic_test"), ("JWT_SECRET", secrets.token_hex(16)),
                       ("CORS_ORIGINS", "http://localhost"), ("ADMIN_EMAIL", "admin@example.test"), ("ADMIN_PASSWORD", secrets.token_hex(16))):
        os.environ.setdefault(key, value)
    real = motor_asyncio.AsyncIOMotorClient
    motor_asyncio.AsyncIOMotorClient = lambda *a, **k: mongomock_motor.AsyncMongoMockClient()
    try:
        import server
    except Exception as e:                                                  # pragma: no cover
        pytest.skip(f"server module not loadable here: {e}")
    finally:
        motor_asyncio.AsyncIOMotorClient = real
    return server


class TestApi:
    def setup_db(self, server, monkeypatch):
        db = fresh_db()
        run(content_updates.apply_content_updates(db))
        monkeypatch.setattr(server, "db", db)
        monkeypatch.setitem(server.COLLECTIONS, "blogs", db.blogs)
        monkeypatch.setitem(server.COLLECTIONS, "case-studies", db.case_studies)
        return db

    def test_list_sitemap_and_llms_follow_the_clock(self, server_module, monkeypatch, clock):
        server = server_module
        self.setup_db(server, monkeypatch)

        class Request:
            headers, query_params, url = {}, {}, type("U", (), {"scheme": "https", "netloc": "intrinsicamerica.com"})()
            base_url = "https://intrinsicamerica.com/"

        def state():
            public = [p["slug"] for p in run(server.list_content("blogs"))]
            admin = [p["slug"] for p in run(server.list_admin_content("blogs", admin={}))]
            sitemap = run(server.sitemap_xml(Request())).body.decode()
            llms = run(server.llms_txt(Request())).body.decode()
            return public, admin, sitemap, llms

        clock("2026-12-30T12:00:00Z")
        public, admin, sitemap, llms = state()
        assert not set(public) & set(DAYS) and set(DAYS) <= set(admin)      # the admin sees them, the site does not
        assert not any(f"/blog/{slug}" in sitemap + llms for slug in DAYS)
        clock("2027-01-14T14:00:00Z")
        public, admin, sitemap, llms = state()
        assert [s for s in public if s in DAYS] == [SUPPORT, INCLUDE, HIPAA]
        for slug in (SUPPORT, INCLUDE, HIPAA):
            assert f"/blog/{slug}</loc>" in sitemap and f"/blog/{slug})" in llms
        for slug in (SOC, RANSOMWARE, ROADMAP):
            assert f"/blog/{slug}" not in sitemap + llms

    def test_share_image_only_once_public(self, server_module, monkeypatch, clock):
        from fastapi import HTTPException
        server = server_module
        self.setup_db(server, monkeypatch)
        clock("2026-12-30T12:00:00Z")
        with pytest.raises(HTTPException) as hidden:
            run(server.og_image("blogs", ROADMAP))
        assert hidden.value.status_code == 404
        clock("2027-01-28T14:00:00Z")
        assert run(server.og_image("blogs", ROADMAP)).media_type == "image/png"

    def test_the_admin_form_schedules_an_article(self, server_module, clock):
        from fastapi import HTTPException
        server = server_module
        clock("2026-12-30T12:00:00Z")
        body = {"title": "Later", "slug": "Later Article", "publish_at": "2027-02-02T09:00:00-05:00", "date": ""}
        server._clean_blog_fields(body)
        assert body == {"title": "Later", "slug": "later-article", "publish_at": "2027-02-02T14:00:00Z", "date": "02 Feb 2027"}
        past = {"publish_at": "2026-12-01T10:00:00Z", "date": "01 Dec 2026"}
        server._clean_blog_fields(past)
        assert past == {"publish_at": "2026-12-01T10:00:00Z", "date": "01 Dec 2026"}             # a past time leaves the printed date alone
        blank = {"publish_at": "", "date": "15 Dec 2026"}
        server._clean_blog_fields(blank)
        assert blank == {"publish_at": "", "date": "15 Dec 2026"}                                # cleared: public as soon as published
        with pytest.raises(HTTPException) as wrong:
            server._clean_blog_fields({"publish_at": "next Tuesday"})
        assert wrong.value.status_code == 400
