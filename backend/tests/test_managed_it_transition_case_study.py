"""Tests for the case study "Managed IT Transition and Client Onboarding" (Dec 2026): its
content, the one-time database insert and its page source. Runs against an in-memory database
(no server needed):

    cd backend && python -m pytest tests/test_managed_it_transition_case_study.py -n 0
"""
import asyncio
import html as html_lib
import json
import re

import pytest

mongomock_motor = pytest.importorskip("mongomock_motor")

import content_updates                                                          # noqa: E402
import ssr_render                                                               # noqa: E402
from scripts.seed_managed_it_transition_case_study import CASE_STUDY           # noqa: E402
from scripts.seed_legal_case_study import UPDATE as LEGAL                       # noqa: E402

BASE = "https://intrinsicamerica.com"
KEY = "case-study-managed-it-transition-v1"
SLUG = "managed-it-transition-and-client-onboarding"
NAME = "Intrinsic Technology Group"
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


def headings(level=None):
    return [s["heading"] for s in CASE_STUDY["sections"] if level is None or s["level"] == level]


def blocks(kind):
    return [b for s in CASE_STUDY["sections"] for b in s["blocks"] if b["type"] == kind]


class TestContent:
    def test_company_name_is_written_in_full(self):
        text = json.dumps(CASE_STUDY, ensure_ascii=False)
        assert "ITG" not in text                                   # the documents' abbreviation is spelled out
        assert not SHORT_NAME.search(text)                         # never "Intrinsic" alone
        assert text.count(NAME) >= 6

    def test_overview_comes_first_then_the_full_case_study(self):
        assert headings(2) == ["The challenge", "Our approach", "What we manage", "What the client gains", "Full case study"]
        assert headings(3) == ["Executive summary", "Engagement profile", "The challenge", "Transition approach", "Indicative timeline",
                               "Roles and responsibilities", "Risks and mitigations", "Technical details", "Governance and communication",
                               "Intended outcomes", "Measuring success", "Next steps"]
        assert headings(4) == ["Monitoring and patching", "Identity and devices", "Security", "Backup and recovery", "Documentation"]
        order = headings()
        assert order.index("What the client gains") < order.index("Full case study") < order.index("Executive summary")
        divider = next(s for s in CASE_STUDY["sections"] if s.get("divider"))
        assert divider["id"] == "full-case-study" and divider["blocks"] == []

    def test_tables_are_complete(self):
        tables = blocks("table")
        assert [(t["columns"][0], len(t["columns"]), len(t["rows"])) for t in tables] == [
            ("Environment", 2, 6), ("Phase", 3, 5), ("Period", 2, 5), ("Role", 2, 6), ("Risk", 2, 6), ("Measure", 2, 6)]
        for t in tables:
            assert all(len(row) == len(t["columns"]) and all(cell.strip() for cell in row) for row in t["rows"])
        phases = [row[0] for row in tables[1]["rows"]]
        assert phases == ["0. Pre-transition", "1. Discovery and tooling", "2. Security and cloud", "3. Help desk go-live", "4. Steady state"]
        assert tables[3]["columns"][1] == f"{NAME} responsibility"
        assert [row[0] for row in tables[2]["rows"]][1:4] == ["Weeks 1\u20132", "Weeks 2\u20133", "Weeks 3\u20134"]

    def test_lists(self):
        lists = blocks("list")
        steps = next(b for b in lists if b["ordered"])
        assert [i["lead"] for i in steps["items"]] == ["Discover", "Stabilize", "Protect", "Go live", "Improve"]
        assert sum(1 for b in lists if b["ordered"]) == 1
        manage = next(b for b in lists if b["items"] and isinstance(b["items"][0], dict) and b["items"][0]["lead"] == "Help desk")
        assert len(manage["items"]) == 6
        assert sum(len(b["items"]) for b in lists) == 5 + 6 + 4 + 5 + 13 + 3 + 4

    def test_it_is_a_representative_engagement_without_result_figures(self):
        assert CASE_STUDY["stat"] == "Representative engagement"
        assert CASE_STUDY["results"] == [] and CASE_STUDY["challenge"] == "" and CASE_STUDY["approach"] == ""
        assert "representative engagement" in CASE_STUDY["body"]
        text = " ".join(b["text"] for b in blocks("p"))
        assert "representative engagement rather than a single named client" in text
        assert not re.search(r"\d+\s?%", json.dumps(CASE_STUDY))   # no percentages were supplied, so none are shown

    def test_card_and_search_fields(self):
        assert CASE_STUDY["title"] == CASE_STUDY["card_title"] == "Managed IT Transition and Client Onboarding"
        assert CASE_STUDY["summary"] == f"How {NAME} moves a multi-site organization to managed IT while support keeps running."
        assert CASE_STUDY["seo_title"].endswith(f"| {NAME}") and CASE_STUDY["seo_title"].count(NAME) == 1
        assert len(CASE_STUDY["seo_description"]) <= 155 and CASE_STUDY["seo_description"].startswith(CASE_STUDY["summary"][:-1])
        assert CASE_STUDY["image"] == "/images/cases/case-managed-it-transition.webp"
        assert CASE_STUDY["cta"]["to"] == "/contact" and CASE_STUDY["cta"]["link_text"] == f"Talk to {NAME}"
        assert [r["to"] for r in CASE_STUDY["related"]] == ["/blog/when-to-change-it-service-provider", "/services/managed-it", "/managed-it-pricing"]
        assert "founded in 2006" in CASE_STUDY["about"] and "(MWBE)" in CASE_STUDY["about"]


class TestInsert:
    def test_added_once_at_the_end_and_existing_case_studies_are_untouched(self):
        async def go():
            db = fresh_db()
            for i, title in enumerate(["First", "Second", LEGAL["title"]]):
                await db.case_studies.insert_one({"id": f"cs-{i}", "title": title, "order": i, "summary": f"summary {i}"})
            before = await db.case_studies.find({}, {"_id": 0}).sort("order", 1).to_list(10)
            first = await content_updates.apply_content_updates(db)
            second = await content_updates.apply_content_updates(db)
            docs = await db.case_studies.find({}, {"_id": 0}).sort("order", 1).to_list(10)
            record = await db.content_updates.find_one({"key": KEY})
            return before, first, second, docs, record
        before, first, second, docs, record = run(go())
        assert KEY in first and KEY not in second
        assert record["result"] == "inserted"
        assert docs[:3] == before                                              # the others are exactly as they were
        assert len(docs) == 4
        new = docs[3]
        assert new["title"] == CASE_STUDY["title"] and new["order"] == 3 and new["id"] and new["created_at"]
        assert new["sections"] == CASE_STUDY["sections"]

    def test_not_added_when_one_with_the_same_address_exists(self):
        async def go(existing):
            db = fresh_db()
            await db.case_studies.insert_one({"id": "mine", "order": 0, "summary": "edited by the admin", **existing})
            result = await content_updates.insert_case_study(db, CASE_STUDY)
            return result, await db.case_studies.find({}, {"_id": 0}).to_list(10)
        for existing in ({"title": "Managed IT Transition and Client Onboarding"},
                         {"title": "managed it transition & client onboarding"},                       # same address
                         {"title": "Renamed Later", "previous_titles": ["Managed IT Transition and Client Onboarding"]}):
            result, docs = run(go(existing))
            assert result == "already present"
            assert len(docs) == 1 and docs[0]["summary"] == "edited by the admin"

    def test_first_case_study_in_an_empty_list(self):
        async def go():
            db = fresh_db()
            return await content_updates.insert_case_study(db, CASE_STUDY), await db.case_studies.find_one({}, {"_id": 0})
        result, doc = run(go())
        assert result == "inserted" and doc["order"] == 0

    def test_the_stored_copy_is_separate_from_the_code(self):
        async def go():
            db = fresh_db()
            await content_updates.insert_case_study(db, CASE_STUDY)
        run(go())
        assert "id" not in CASE_STUDY and "order" not in CASE_STUDY and "_id" not in CASE_STUDY


def page(db_docs, path=f"/case-studies/{SLUG}"):
    async def go():
        db = fresh_db()
        for d in db_docs:
            await db.case_studies.insert_one(dict(d))
        return (await ssr_render.render(path, "intrinsicamerica.com", db, SEO, TEMPLATE))
    return run(go())


class TestPageSource:
    def test_title_description_and_address(self):
        out = page([{**CASE_STUDY, "id": "x", "order": 0}])
        html = out["html"]
        assert out["status"] == 200
        assert html_lib.unescape(re.search(r"<title>(.*?)</title>", html, re.S).group(1)) == f"Managed IT Transition and Onboarding | {NAME}"
        assert html_lib.unescape(re.search(r'<meta name="description" content="([^"]*)"', html).group(1)) == CASE_STUDY["seo_description"]
        assert f'<link rel="canonical" href="{BASE}/case-studies/{SLUG}"' in html
        assert html.count("<h1>") == 1 and "<h1>Managed IT Transition and Client Onboarding</h1>" in html

    def test_every_section_table_and_list_is_in_the_page_source(self):
        html = page([{**CASE_STUDY, "id": "x", "order": 0}])["html"]
        for sec in CASE_STUDY["sections"]:
            assert f">{html_lib.escape(sec['heading'])}</h{sec['level']}>" in html, sec["heading"]
        assert '<h2 id="full-case-study">Full case study</h2>' in html
        assert html.count("<table>") == 6 and html.count("<ol>") == 1
        assert '<th scope="col">Phase</th><th scope="col">Technical work</th><th scope="col">Deliverable</th>' in html
        assert '<tr><th scope="row">3. Help desk go-live</th><td>Enable ticketing portal; tell staff how to get support; finalize onboarding and offboarding procedures</td><td>Live support</td></tr>' in html
        assert "<li><strong>Discover:</strong> secure the access handover and inventory users, devices, servers and network.</li>" in html
        assert "<li>Review Microsoft Secure Score and remediate gaps.</li>" in html
        text = html_lib.unescape(re.sub(r"<[^>]+>", " ", html))
        for b in blocks("p"):
            assert b["text"] in text
        for t in blocks("table"):
            for row in t["rows"]:
                for cell in row:
                    assert cell in text, cell
        assert '<h2>Planning a change in IT support?</h2><p><a href="/contact">Talk to Intrinsic Technology Group</a> about a transition plan for your organization.</p>' in html
        assert '<nav aria-label="Related pages"><ul><li><a href="/blog/when-to-change-it-service-provider">When Is It Time to Change Your IT Service Provider?</a></li>' in html
        assert f"<h2>About {NAME}</h2><p>{CASE_STUDY['about']}</p>" in html
        body = html.split("<body", 1)[1]
        assert "ITG" not in re.sub(r"<[^>]+>", " ", body)
        assert "The Solution and Impact" not in html and "<h2>Results</h2>" not in html     # the fixed blocks are not used

    def test_other_case_studies_are_rendered_as_before(self):
        html = page([{**LEGAL, "id": "legal", "order": 0}], f"/case-studies/{ssr_render._slug(LEGAL['title'])}")["html"]
        assert "<h2>The Challenge</h2>" in html and "<h2>The Solution and Impact</h2>" in html and "<h2>Results</h2>" in html
        assert "<table>" not in html and 'aria-label="Related pages"' not in html and "<h2>About" not in html

    def test_headline_is_the_title_on_the_page(self):
        html = page([{**CASE_STUDY, "id": "x", "order": 0}])["html"]
        data = [json.loads(html_lib.unescape(x)) for x in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S)]
        article = next(d for block in data for d in (block if isinstance(block, list) else [block]) if d.get("@type") == "Article")
        assert article["headline"] == "Managed IT Transition and Client Onboarding"
        assert article["author"]["name"] == NAME and article["mainEntityOfPage"] == f"{BASE}/case-studies/{SLUG}"

    def test_breadcrumb_uses_the_real_title_under_resources(self):
        for doc in (CASE_STUDY, LEGAL):
            html = page([{**doc, "id": "x", "order": 0}], f"/case-studies/{ssr_render._slug(doc['title'])}")["html"]
            data = [json.loads(html_lib.unescape(x)) for x in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S)]
            crumbs = next(d for block in data for d in (block if isinstance(block, list) else [block]) if d.get("@type") == "BreadcrumbList")
            assert [(i["name"], i["item"]) for i in crumbs["itemListElement"]] == [
                ("Home", BASE + "/"), ("Resources and Insights", BASE + "/resources"),
                (doc["title"], f"{BASE}/case-studies/{ssr_render._slug(doc['title'])}")]
            assert f'<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/resources">Resources and Insights</a> / ' in html
            assert "Managed It " not in html                                   # never the title rebuilt from the address

    def test_share_image_title_does_not_repeat_the_company_name(self):
        assert ssr_render.og_title(CASE_STUDY["seo_title"]) == "Managed IT Transition and Onboarding"
        assert ssr_render.og_title(f"When to Change Your IT Service Provider | {NAME}") == "When to Change Your IT Service Provider"
        assert ssr_render.og_title(NAME) == NAME                                  # the name alone stays
        assert ssr_render.og_title(f"About {NAME}") == f"About {NAME}"            # part of the title, not a suffix
        assert ssr_render.og_title("Managed IT Services") == "Managed IT Services"

    def test_listed_in_llms_txt(self):
        text = ssr_render.llms_text(SEO, BASE, [], [{"title": CASE_STUDY["title"], "summary": CASE_STUDY["summary"], "stat": CASE_STUDY["stat"]}])
        assert f"- [Managed IT Transition and Client Onboarding]({BASE}/case-studies/{SLUG}): {CASE_STUDY['summary']}" in text
