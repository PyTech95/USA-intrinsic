"""Tests for the case study "Managed IT Transition for a Multi-Site Organization" (the client's
revised version, 29 Dec 2026): its content, its exhibits, the one-time database update and its
page source. Runs against an in-memory database (no server needed):

    cd backend && python -m pytest tests/test_managed_it_transition_case_study.py -n 0
"""
import asyncio
import html as html_lib
import json
import re
from pathlib import Path

import pytest

mongomock_motor = pytest.importorskip("mongomock_motor")

import content_updates                                                          # noqa: E402
import ssr_render                                                               # noqa: E402
from scripts.seed_managed_it_transition_case_study import CASE_STUDY, PAGE_STYLE, PATH, SLUG, SUPPLIED   # noqa: E402
from scripts.seed_legal_case_study import UPDATE as LEGAL                       # noqa: E402
from scripts.seed_change_it_provider_article import ARTICLE as CHANGE_PROVIDER  # noqa: E402

BASE = "https://intrinsicamerica.com"
KEY = "case-study-managed-it-transition-v2"
TITLE = "Managed IT Transition for a Multi-Site Organization"
TITLE_SLUG = "managed-it-transition-for-a-multi-site-organization"
NAME = "Intrinsic Technology Group"
PUBLIC = Path(__file__).resolve().parents[2] / "frontend" / "public"
SEO = {"canonical_base": BASE, "title_template": "{title} | Intrinsic Technology Group",
       "default_title": "Intrinsic Technology Group", "default_description": "Default.", "robots_default": "index, follow",
       "geo": {"faqs": []}, "pages": {}}
TEMPLATE = ('<html><head><title>x</title><meta name="description" content="x" /><meta property="og:title" content="x" />'
            '<meta property="og:description" content="x" /><meta property="og:url" content="x" /><meta property="og:type" content="x" />'
            '<meta property="og:image" content="x" /><meta name="twitter:title" content="x" /><meta name="twitter:description" content="x" />'
            '<meta name="twitter:image" content="x" /><meta name="robots" content="index, follow" /></head><body><div id="root"></div></body></html>')
SHORT_NAME = re.compile(r"(?<![@./#\w-])Intrinsic\b(?! Tech| America)")


def run(coro):
    return asyncio.run(coro)


def fresh_db():
    return mongomock_motor.AsyncMongoMockClient()["intrinsic_test"]


def blocks(kind, heading=None):
    return [b for s in CASE_STUDY["sections"] if heading in (None, s["heading"]) for b in s["blocks"] if b["type"] == kind]


def text_of(html):
    return re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", html)))


class TestContent:
    def test_company_name_is_written_in_full(self):
        text = json.dumps(CASE_STUDY, ensure_ascii=False)
        assert "ITG" not in text
        assert not SHORT_NAME.search(text)                         # never "Intrinsic" alone
        assert text.count(NAME) >= 6
        # what the client supplied is kept beside it, for the record
        assert SUPPLIED["seo_title"].endswith("| Intrinsic") and "Intrinsic’s approach" in SUPPLIED["seo_description"]

    def test_the_four_headings_of_the_copy(self):
        assert [(s["heading"], s["level"]) for s in CASE_STUDY["sections"]] == [
            ("The Challenge", 2), ("The Transition Approach", 2), ("The Outcome", 2)]          # the fourth is the About block
        assert "Intended Transition Outcomes" not in json.dumps(CASE_STUDY)
        assert not CASE_STUDY["challenge"] and not CASE_STUDY["approach"] and CASE_STUDY["results"] == []
        assert not blocks("list") and not blocks("table")

    def test_the_outcome_is_the_text_the_client_sent(self):
        outcome = [b["text"] for b in blocks("p", "The Outcome")]
        assert len(outcome) == 3
        assert outcome[0] == SUPPLIED["outcome_first_paragraph"].replace("Intrinsic’s managed IT services", f"{NAME}’s managed IT services")
        assert outcome[0].startswith("The structured transition enabled the client to move to Intrinsic Technology Group’s managed IT services")
        assert outcome[1].startswith("The transfer of critical technical knowledge reduced dependency on the outgoing provider")
        assert outcome[2].endswith("a foundation for ongoing technology planning aligned with its business priorities.")
        assert not re.search(r"\d", " ".join(outcome))             # no figures

    def test_the_opening_keeps_the_clients_qualification(self):
        first, second = CASE_STUDY["body"].split("\n")
        assert first.startswith("Transitioning a multi-site organization to a new managed IT services provider")
        assert "This representative scenario illustrates" in second
        assert second.endswith("The exhibits are illustrative planning documents, not completed client records.")

    def test_exhibits_are_where_the_brief_puts_them(self):
        approach = next(s for s in CASE_STUDY["sections"] if s["heading"] == "The Transition Approach")["blocks"]
        places = [(i, b) for i, b in enumerate(approach) if b["type"] == "exhibit"]
        assert [b["number"] for _, b in places] == [1, 2, 3] and len(blocks("exhibit")) == 3
        before = {1: "begins with discovery and documentation", 2: "The security review addresses", 3: "vCIO reviews"}
        for i, b in places:
            assert before[b["number"]] in approach[i - 1]["text"]
        assert places[-1][0] == len(approach) - 1                  # Exhibit 3 closes the approach, before The Outcome
        assert [b["display"] for _, b in places] == ["compact", "wide", "compact"]           # Exhibit 2 large, 1 and 3 as previews
        assert [b["title"] for _, b in places] == [
            "Exhibit 1 — Transition Readiness & Dependencies.", "Exhibit 2 — Technical Deployment & Validation Plan.",
            "Exhibit 3 — Operational Handover & Service Readiness."]
        assert [b["image"] for _, b in places] == [
            "/images/cases/transition-readiness-dependencies.webp", "/images/cases/technical-deployment-validation-plan.webp",
            "/images/cases/operational-handover-service-readiness.webp"]
        assert places[0][1]["alt"] == "Pre-deployment dependency register showing required inputs, verification evidence and the monitoring pilot readiness decision."
        for _, b in places:
            assert b["text"].startswith("The illustrative plan ") and b["alt"].endswith(".") and (b["width"], b["height"]) == (2400, 1560)

    def test_pictures_are_in_the_site_at_full_size(self):
        from PIL import Image
        for b in blocks("exhibit"):
            with Image.open(PUBLIC / b["image"].lstrip("/")) as im:
                assert im.size == (2400, 1560) and im.format == "WEBP"
        with Image.open(PUBLIC / CASE_STUDY["image"].lstrip("/")) as im:
            assert im.format == "WEBP" and im.size[0] >= 1400
        assert CASE_STUDY["image"] == "/images/cases/managed-it-transition-onboarding.webp" and CASE_STUDY["image_alt"].endswith(".")
        assert not (PUBLIC / "images/cases/case-managed-it-transition.webp").exists()          # the earlier version's cover is gone

    def test_links_in_the_copy(self):
        text = json.dumps(CASE_STUDY, ensure_ascii=False)
        assert sorted(re.findall(r"\[([^\[\]]+)\]\(([^)]+)\)", text)) == [
            ("Speak with our team", "/contact"), ("managed IT services", "/services/managed-it"), ("vCIO reviews", "/services/vcio-vciso")]
        assert CASE_STUDY["closing"] == "[Speak with our team](/contact) about transitioning your organization to managed IT services."

    def test_card_address_and_search_fields(self):
        assert CASE_STUDY["slug"] == SLUG == "transitioning-to-managed-it-services" and PATH == f"/case-studies/{SLUG}"
        assert CASE_STUDY["title"] == CASE_STUDY["card_title"] == TITLE                        # the card shows the H1, not the callout
        assert CASE_STUDY["tag"] == "Managed IT Services — Client Transition and Onboarding"
        assert CASE_STUDY["stat"] == "Structured IT Transition"
        assert CASE_STUDY["summary"] == ("A structured managed IT transition for a multi-site environment, covering discovery, "
                                         "access handover, security review and support onboarding.")
        assert CASE_STUDY["seo_title"] == f"Managed IT Transition and Client Onboarding | {NAME}"
        assert CASE_STUDY["seo_description"] == SUPPLIED["seo_description"].replace("Intrinsic’s", f"{NAME}’s")
        assert len(CASE_STUDY["about"].split("\n")) == 2 and CASE_STUDY["about"].startswith(f"{NAME} is a managed IT services and cybersecurity partner")
        assert "cta" not in CASE_STUDY and "related" not in CASE_STUDY and "contact_phone" not in CASE_STUDY


class TestUpdate:
    def test_added_once_at_the_end_with_its_page_style(self):
        async def go():
            db = fresh_db()
            for i, title in enumerate(["First", "Second", LEGAL["title"]]):
                await db.case_studies.insert_one({"id": f"cs-{i}", "title": title, "order": i, "summary": f"summary {i}"})
            before = await db.case_studies.find({}, {"_id": 0}).sort("order", 1).to_list(10)
            first = await content_updates.apply_content_updates(db)
            second = await content_updates.apply_content_updates(db)
            docs = await db.case_studies.find({}, {"_id": 0}).sort("order", 1).to_list(10)
            record = await db.content_updates.find_one({"key": KEY})
            style = await db.live_edits.find({"path": PATH}, {"_id": 0}).to_list(50)
            return before, first, second, docs, record, style
        before, first, second, docs, record, style = run(go())
        assert KEY in first and KEY not in second
        assert "case-study-managed-it-transition-v1" not in first             # the earlier version is not registered any more
        assert record["result"] == "inserted; earlier version removed: 0; page style settings added: 6"
        assert docs[:3] == before                                              # the others are exactly as they were
        assert len(docs) == 4
        new = docs[3]
        assert new["title"] == TITLE and new["slug"] == SLUG and new["order"] == 3 and new["id"] and new["created_at"]
        assert new["sections"] == CASE_STUDY["sections"]
        assert sorted((e["selector"], e["props"]) for e in style) == sorted((sel, props) for sel, props in PAGE_STYLE)
        assert all(e["id"] and e["updated_at"] and e["path"] == PATH for e in style)
        assert ('[data-testid="case-study-title"]', {"fontSize": "28"}) in [(e["selector"], e["props"]) for e in style]

    def test_the_earlier_version_is_backed_up_and_removed(self):
        async def go():
            db = fresh_db()
            await db.case_studies.insert_one({"id": "old", "order": 0, "title": "Managed IT Transition and Client Onboarding",
                                              "content_revision": "managed-it-transition-v1", "sections": [{"heading": "Full case study"}]})
            await db.case_studies.insert_one({"id": "other", "order": 1, "title": "Other"})
            result = await content_updates.apply_managed_it_transition_case_study_v2(db, KEY)
            docs = await db.case_studies.find({}, {"_id": 0}).sort("order", 1).to_list(10)
            backups = await db.content_backups.find({"update_key": KEY}, {"_id": 0}).to_list(10)
            return result, docs, backups
        result, docs, backups = run(go())
        assert result == "inserted; earlier version removed: 1; page style settings added: 6"
        assert [d["title"] for d in docs] == ["Other", TITLE]
        assert len(backups) == 1 and backups[0]["collection"] == "case_studies" and backups[0]["doc"]["id"] == "old"

    def test_not_added_when_one_with_the_same_address_exists(self):
        async def go(existing):
            db = fresh_db()
            await db.case_studies.insert_one({"id": "mine", "order": 0, "summary": "edited by the admin", **existing})
            result = await content_updates.apply_managed_it_transition_case_study_v2(db, KEY)
            return result, await db.case_studies.find({}, {"_id": 0}).to_list(10), await db.live_edits.count_documents({})
        for existing in ({"title": TITLE}, {"title": "managed it transition for a multi-site organization"},      # same address
                         {"title": "Something Else", "slug": SLUG},
                         {"title": "Renamed Later", "previous_titles": [TITLE]}):
            result, docs, styles = run(go(existing))
            assert result == "already present; earlier version removed: 0; page style settings added: 0"
            assert len(docs) == 1 and docs[0]["summary"] == "edited by the admin" and styles == 0

    def test_a_style_setting_the_page_already_has_is_kept(self):
        async def go():
            db = fresh_db()
            await db.live_edits.insert_one({"id": "mine", "path": PATH, "selector": '[data-testid="case-study-title"]', "label": "", "props": {"fontSize": "40"}})
            added = await content_updates.add_page_style(db, PATH, PAGE_STYLE)
            again = await content_updates.add_page_style(db, PATH, PAGE_STYLE)
            return added, again, await db.live_edits.find_one({"path": PATH, "selector": '[data-testid="case-study-title"]'})
        added, again, title = run(go())
        assert (added, again) == (len(PAGE_STYLE) - 1, 0) and title["props"] == {"fontSize": "40"} and title["id"] == "mine"

    def test_the_stored_copy_is_separate_from_the_code(self):
        async def go():
            db = fresh_db()
            await content_updates.insert_case_study(db, CASE_STUDY)
        run(go())
        assert "id" not in CASE_STUDY and "order" not in CASE_STUDY and "_id" not in CASE_STUDY


def page(case_studies, path=PATH, blogs=()):
    async def go():
        db = fresh_db()
        for d in case_studies:
            await db.case_studies.insert_one(dict(d))
        for b in blogs:
            await db.blogs.insert_one(dict(b))
        return (await ssr_render.render(path, "intrinsicamerica.com", db, SEO, TEMPLATE))
    return run(go())


STORED = {**CASE_STUDY, "id": "x", "order": 0, "created_at": "2026-12-29T18:30:00+00:00"}


def ld(html, kind):
    data = [json.loads(html_lib.unescape(x)) for x in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S)]
    return next(d for block in data for d in (block if isinstance(block, list) else [block]) if d.get("@type") == kind)


class TestPageSource:
    def test_title_description_and_address(self):
        out = page([STORED])
        html = out["html"]
        assert out["status"] == 200
        assert html_lib.unescape(re.search(r"<title>(.*?)</title>", html, re.S).group(1)) == f"Managed IT Transition and Client Onboarding | {NAME}"
        assert html_lib.unescape(re.search(r'<meta name="description" content="([^"]*)"', html).group(1)) == CASE_STUDY["seo_description"]
        assert f'<link rel="canonical" href="{BASE}{PATH}"' in html
        assert html.count("<h1>") == 1 and f"<h1>{TITLE}</h1>" in html

    def test_the_title_based_address_moves_to_its_own_address(self):
        out = page([STORED], f"/case-studies/{TITLE_SLUG}")
        assert out["status"] == 301 and out["location"] == BASE + PATH
        assert page([STORED], "/case-studies/x")["status"] == 301                # by id, too
        assert page([STORED], "/case-studies/managed-it-transition-and-client-onboarding")["status"] == 404    # the earlier version's address never existed

    def test_copy_exhibits_and_links_are_in_the_page_source(self):
        html = page([STORED])["html"]
        assert [h for h in re.findall(r"<h2>(.*?)</h2>", html) if h in ("The Challenge", "The Transition Approach", "The Outcome", f"About {NAME}")] == [
            "The Challenge", "The Transition Approach", "The Outcome", f"About {NAME}"]
        text = text_of(html)
        for b in blocks("p"):
            assert re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", b["text"]) in text
        for para in CASE_STUDY["body"].split("\n") + CASE_STUDY["about"].split("\n"):
            assert para in text
        for b in blocks("exhibit"):                                  # the picture, its description and its caption as real text
            assert (f'<figure><a href="{b["image"]}"><img src="{b["image"]}" alt="{html_lib.escape(b["alt"])}" width="2400" height="1560" loading="lazy" /></a>'
                    f'<figcaption><strong>{html_lib.escape(b["title"])}</strong> {html_lib.escape(b["text"])}</figcaption></figure>') in html
        assert html.index("begins with discovery and documentation") < html.index("transition-readiness-dependencies.webp") < html.index("Monitoring and automated patch management")
        assert html.index("operational-handover-service-readiness.webp") < html.index("<h2>The Outcome</h2>")
        assert 'ongoing <a href="/services/managed-it">managed IT services</a> encompass' in html
        assert 'Regular <a href="/services/vcio-vciso">vCIO reviews</a> support' in html
        assert '<p><a href="/contact">Speak with our team</a> about transitioning your organization to managed IT services.</p>' in html
        assert f'<img src="{CASE_STUDY["image"]}" alt="{html_lib.escape(CASE_STUDY["image_alt"])}" />' in html
        assert "<p><strong>Structured IT Transition</strong></p>" in html
        body = html.split("<body", 1)[1]
        assert "ITG" not in text_of(body) and not SHORT_NAME.search(text_of(body))
        assert "Intended Transition Outcomes" not in html
        assert "The Solution and Impact" not in html and "<h2>Results</h2>" not in html     # the fixed blocks are not used
        assert "[" not in text_of(body).replace("[data-", "")              # no link is left in its written form

    def test_other_case_studies_are_rendered_as_before(self):
        out = page([{**LEGAL, "id": "legal", "order": 0}], f"/case-studies/{ssr_render._slug(LEGAL['title'])}")
        html = out["html"]
        assert out["status"] == 200
        assert "<h2>The Challenge</h2>" in html and "<h2>The Solution and Impact</h2>" in html and "<h2>Results</h2>" in html
        assert "<figure>" not in html and "<h2>About" not in html
        old = page([{**LEGAL, "id": "legal", "order": 0}], f"/case-studies/{ssr_render._slug(LEGAL['previous_titles'][0])}")
        assert old["status"] == 200                                              # an earlier title still opens the page, as before

    def test_article_data_for_search_engines(self):
        html = page([STORED])["html"]
        article = ld(html, "Article")
        assert article["headline"] == TITLE and article["description"] == CASE_STUDY["seo_description"]
        assert article["author"] == {"@type": "Organization", "name": NAME} and article["publisher"]["name"] == NAME
        assert article["mainEntityOfPage"] == BASE + PATH and article["image"] == f"{BASE}/api/og/case-studies/{SLUG}.png"
        assert article["datePublished"] == article["dateModified"] == "2026-12-29T18:30:00+00:00"
        assert article["articleSection"] == CASE_STUDY["tag"]
        changed = ld(page([{**STORED, "updated_at": "2027-01-10T09:00:00+00:00"}])["html"], "Article")
        assert changed["datePublished"] == "2026-12-29T18:30:00+00:00" and changed["dateModified"] == "2027-01-10T09:00:00+00:00"
        assert "datePublished" not in ld(page([{**LEGAL, "id": "legal", "order": 0}], f"/case-studies/{ssr_render._slug(LEGAL['title'])}")["html"], "Article")

    def test_breadcrumb_uses_the_real_title_and_address(self):
        html = page([STORED])["html"]
        crumbs = ld(html, "BreadcrumbList")
        assert [(i["name"], i["item"]) for i in crumbs["itemListElement"]] == [
            ("Home", BASE + "/"), ("Resources and Insights", BASE + "/resources"), (TITLE, BASE + PATH)]
        assert '<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/resources">Resources and Insights</a> / ' in html

    def test_share_image_title_does_not_repeat_the_company_name(self):
        assert ssr_render.og_title(CASE_STUDY["seo_title"]) == "Managed IT Transition and Client Onboarding"
        assert ssr_render.og_title(f"When to Change Your IT Service Provider | {NAME}") == "When to Change Your IT Service Provider"
        assert ssr_render.og_title(NAME) == NAME                                  # the name alone stays
        assert ssr_render.og_title(f"About {NAME}") == f"About {NAME}"            # part of the title, not a suffix
        assert ssr_render.og_title("Managed IT Services") == "Managed IT Services"

    def test_a_description_written_for_the_page_is_not_cut(self):
        long = CASE_STUDY["seo_description"]
        assert len(long) > 155
        derived = page([{**LEGAL, "id": "legal", "order": 0, "summary": "A sentence. " * 30}], f"/case-studies/{ssr_render._slug(LEGAL['title'])}")["html"]
        assert len(html_lib.unescape(re.search(r'<meta name="description" content="([^"]*)"', derived).group(1))) <= 155

    def test_listed_in_llms_txt_and_on_the_resources_page(self):
        listed = [{"title": TITLE, "slug": SLUG, "summary": CASE_STUDY["summary"], "stat": CASE_STUDY["stat"]},
                  {"title": LEGAL["title"], "summary": "Legal."}]
        text = ssr_render.llms_text(SEO, BASE, [], listed)
        assert f"- [{TITLE}]({BASE}{PATH}): {CASE_STUDY['summary']}" in text
        assert f"- [{LEGAL['title']}]({BASE}/case-studies/{ssr_render._slug(LEGAL['title'])}): Legal." in text
        resources = page([STORED, {**LEGAL, "id": "legal", "order": 1}], "/resources")["html"]
        assert f'<a href="{PATH}">{TITLE}</a>' in resources
        assert f'<a href="/case-studies/{ssr_render._slug(LEGAL["title"])}">' in resources


class TestLinksFromOtherPages:
    """The brief asks for links to the case study from Managed IT Services and three articles."""
    ARTICLE = {**CHANGE_PROVIDER, "id": "a", "order": 0, "published": True, "date": "15 Dec 2026"}

    def test_pages_link_to_the_case_study_while_it_exists(self):
        link = f'<p>Related case study: <a href="{PATH}">{TITLE}</a></p>'
        assert link in page([STORED], "/services/managed-it")["html"]
        assert link in page([STORED], f"/blog/{CHANGE_PROVIDER['slug']}", blogs=[self.ARTICLE])["html"]
        assert set(ssr_render.RELATED_CASE_STUDIES) == {"/services/managed-it", "/blog/when-to-change-it-service-provider",
                                                        "/blog/choosing-it-services-partner", "/blog/managed-it-vs-co-managed-it"}

    def test_no_link_without_the_case_study_or_on_other_pages(self):
        assert "Related case study" not in page([], "/services/managed-it")["html"]
        assert "Related case study" not in page([], f"/blog/{CHANGE_PROVIDER['slug']}", blogs=[self.ARTICLE])["html"]
        assert "Related case study" not in page([STORED], "/services/cybersecurity")["html"]
