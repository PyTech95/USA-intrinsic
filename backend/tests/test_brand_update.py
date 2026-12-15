"""Tests for the one-time brand update (final logo, full name "Intrinsic Technology Group").
Runs against an in-memory database (no server needed):

    cd backend && python -m pytest tests/test_brand_update.py -n 0
"""
import asyncio
import copy

import pytest

mongomock_motor = pytest.importorskip("mongomock_motor")

import content_updates                        # noqa: E402
import ssr_render                             # noqa: E402
from ssr import ORG, ROUTES                   # noqa: E402

KEY = "brand-intrinsic-technology-group-v1"
FULL = "Intrinsic Technology Group"

# What the live site had saved on 15 Dec 2026 (shortened).
SEO = {
    "key": "seo",
    "site_name": "Intrinsic Technology",
    "title_template": "{title} | Intrinsic Technology",
    "default_title": "Managed IT & Cybersecurity in New York | Intrinsic",
    "canonical_base": "https://intrinsicamerica.com",
    "organization": {"name": "Intrinsic Technology", "legal_name": "Intrinsic Technology Group, Inc.",
                     "logo": "/favicon-512.png",
                     "same_as": ["https://www.linkedin.com/company/intrinsic-tech-group"]},
    "geo": {"site_summary": "Intrinsic Technology Group is a women-owned and minority-owned managed service provider.",
            "faqs": [{"q": "Where is Intrinsic Technology located?", "a": "Intrinsic Technology is headquartered at 14 Wall Street."},
                     {"q": "Does Intrinsic Technology support HIPAA?", "a": "Yes. Intrinsic aligns security governance to HIPAA."}]},
    "pages": {"/about": {"title": "About Intrinsic | Managed IT in NYC",
                         "description": "Intrinsic Technology manages IT, cybersecurity and cloud for organizations."},
              "/contact": {"title": "Contact Intrinsic | IT Support New York",
                           "description": "Talk to Intrinsic about managed IT, cybersecurity, cloud or AI."}},
}

HEADER = '[data-testid="site-header"] > div > div:nth-of-type(2) > a > img'
FOOTER = '[data-testid="footer-logo"] img'
UPLOAD = "/api/files/intrrinsic/uploads/"
LOGO_SWAPS = [
    {"id": "a", "path": "/about", "selector": HEADER, "label": "Top navigation › Image: Intrrinsic", "props": {"src": UPLOAD + "1.svg"}},
    {"id": "b", "path": "/services/threat-detection-response", "selector": HEADER, "label": "Top navigation › Image: Intrrinsic", "props": {"src": UPLOAD + "2.svg"}},
    {"id": "c", "path": "/services/identity-endpoint-security", "selector": HEADER, "label": "Top navigation › Image: Intrrinsic", "props": {"src": UPLOAD + "3.png"}},
    {"id": "d", "path": "/services/identity-endpoint-security", "selector": FOOTER, "label": "Footer › Image: Intrrinsic", "props": {"src": UPLOAD + "4.png"}},
    {"id": "e", "path": "/", "selector": HEADER, "label": "Top navigation › Image: Intrrinsic", "props": {"src": UPLOAD + "5.png"}},
    {"id": "f", "path": "/", "selector": FOOTER, "label": "Footer › Image: Intrrinsic", "props": {"src": UPLOAD + "6.png"}},
]
OTHER_EDITS = [
    {"id": "g", "path": "/", "selector": '[data-testid="partner-logos"] img', "label": "Partners › Image: Microsoft", "props": {"src": UPLOAD + "ms.png"}},
    {"id": "h", "path": "/about", "selector": '[data-testid="about-partner"] p', "label": "About › Text", "props": {"text": "Intrinsic Technology Group is a managed IT services partner."}},
    {"id": "i", "path": "/resources", "selector": '[data-testid="resources-all"]', "label": "Resources › Section", "props": {"backgroundColor": "#eef1f3"}},
    {"id": "j", "path": "/careers", "selector": FOOTER, "label": "Footer › Image: Intrinsic", "props": {"src": UPLOAD + "7.png", "width": "180px"}},
    {"id": "k", "path": "/contact", "selector": '[data-testid="contact-intro"] p', "label": "Contact › Text", "props": {"text": "Intrinsic Technology answers within one business day."}},
    {"id": "l", "path": "/about", "selector": HEADER, "label": "Top navigation › Image: Intrrinsic", "props": {"opacity": "0.9"}},
]


def run(coro):
    return asyncio.run(coro)


def fresh_db():
    return mongomock_motor.AsyncMongoMockClient()["intrinsic_test"]


async def seeded():
    db = fresh_db()
    await db.settings.insert_one(copy.deepcopy(SEO))
    await db.settings.insert_one({"key": "email", "enabled": True, "gmail_address": "team@example.com", "smtp_password": "app-pass-not-real",
                                  "from_name": "Intrrinsic Team", "subject": "Thanks for reaching out to Intrinsic",
                                  "body": "Hi {{name}},\n\nIntrinsic Technology has your message.\n\nRegards"})
    await db.live_edits.insert_many(copy.deepcopy(LOGO_SWAPS + OTHER_EDITS))
    await db.jobs.insert_one({"id": "job-1", "title": "Sales Representative",
                              "responsibilities": ["Manage the pipeline", "Represent Intrrinsic with professionalism and integrity"]})
    await db.testimonials.insert_one({"id": "t-1", "quote": "Intrinsic Technology feels like an extension of our business. Intrrinsic responds quickly."})
    await db.service_briefs.insert_one({"id": "sb-1", "title": "Managed IT Services", "file": UPLOAD + "brief.pdf",
                                        "summary": "How Intrinsic Technology operates and secures your systems."})
    await db.blogs.insert_one({"id": "b-1", "title": "An article", "author": "Intrinsic Technology", "published": True,
                               "seo_title": "An Article | Intrinsic", "content": "Intrinsic serves organizations across healthcare."})
    return db


class TestBrandUpdate:
    def test_saved_seo_settings_get_the_full_name(self):
        async def go():
            db = await seeded()
            await content_updates.apply_brand_update(db, KEY)
            return await db.settings.find_one({"key": "seo"})
        seo = run(go())
        assert seo["site_name"] == FULL
        assert seo["title_template"] == "{title} | " + FULL
        assert seo["organization"]["name"] == FULL
        assert seo["organization"]["legal_name"] == "Intrinsic Technology Group, Inc."          # already complete
        assert seo["organization"]["same_as"] == ["https://www.linkedin.com/company/intrinsic-tech-group"]
        assert seo["geo"]["faqs"][0] == {"q": "Where is Intrinsic Technology Group located?",
                                         "a": "Intrinsic Technology Group is headquartered at 14 Wall Street."}
        assert seo["geo"]["site_summary"].count(FULL) == 1 and "Group Group" not in seo["geo"]["site_summary"]
        assert seo["pages"]["/about"]["description"].startswith(FULL + " manages IT")
        # the short form in running text and in the approved page titles is not part of this update
        assert seo["default_title"] == "Managed IT & Cybersecurity in New York | Intrinsic"
        assert seo["pages"]["/about"]["title"] == "About Intrinsic | Managed IT in NYC"
        assert seo["geo"]["faqs"][1]["a"] == "Yes. Intrinsic aligns security governance to HIPAA."
        assert seo["pages"]["/contact"]["description"] == "Talk to Intrinsic about managed IT, cybersecurity, cloud or AI."

    def test_old_logo_swaps_are_removed_and_everything_else_is_kept(self):
        async def go():
            db = await seeded()
            result = await content_updates.apply_brand_update(db, KEY)
            edits = {e["id"]: e async for e in db.live_edits.find({})}
            backups = [b async for b in db.content_backups.find({"collection": "live_edits"})]
            return result, edits, backups
        result, edits, backups = run(go())
        assert not {"a", "b", "c", "d", "e", "f"} & set(edits)                      # the six logo swaps are gone
        assert edits["g"]["props"] == {"src": UPLOAD + "ms.png"}                    # a partner logo is not ours to touch
        assert edits["h"]["props"]["text"] == "Intrinsic Technology Group is a managed IT services partner."
        assert edits["i"]["props"] == {"backgroundColor": "#eef1f3"}
        assert edits["j"]["props"] == {"width": "180px"}                            # only the image swap is dropped
        assert edits["k"]["props"]["text"] == "Intrinsic Technology Group answers within one business day."
        assert edits["l"]["props"] == {"opacity": "0.9"}                            # no image swap: untouched
        assert "logo_overrides: 7" in result and "editor_text: 1" in result
        saved = {b["doc"]["id"]: b["doc"] for b in backups}
        assert set(saved) == {"a", "b", "c", "d", "e", "f", "j", "k"}
        assert saved["e"]["props"] == {"src": UPLOAD + "5.png"} and all(b["update_key"] == KEY for b in backups)

    def test_content_spelling_and_name(self):
        async def go():
            db = await seeded()
            await content_updates.apply_brand_update(db, KEY)
            return (await db.jobs.find_one({"id": "job-1"}), await db.testimonials.find_one({"id": "t-1"}),
                    await db.service_briefs.find_one({"id": "sb-1"}), await db.blogs.find_one({"id": "b-1"}))
        job, quote, brief, post = run(go())
        assert job["responsibilities"][1] == "Represent Intrinsic with professionalism and integrity"
        # a client's own words: spelling is corrected, the wording is not changed
        assert quote["quote"] == "Intrinsic Technology feels like an extension of our business. Intrinsic responds quickly."
        assert brief["summary"] == "How Intrinsic Technology Group operates and secures your systems."
        assert brief["file"] == UPLOAD + "brief.pdf"                                # a file address is never rewritten
        assert post["author"] == FULL and post["seo_title"] == "An Article | Intrinsic"
        assert post["content"] == "Intrinsic serves organizations across healthcare."

    def test_email_settings(self):
        async def go():
            db = await seeded()
            await content_updates.apply_brand_update(db, KEY)
            first = await db.settings.find_one({"key": "email"})
            other = fresh_db()
            await other.settings.insert_one({"key": "email", "from_name": "Neha at Intrinsic", "subject": "We got your note",
                                             "body": content_updates._NEW_EMAIL_DEFAULTS["body"].replace(" Technology Group", "")})
            await content_updates.apply_brand_update(other, KEY)
            return first, await other.settings.find_one({"key": "email"})
        email, custom = run(go())
        assert email["from_name"] == FULL
        assert email["subject"] == "Thanks for reaching out to Intrinsic Technology Group"
        assert email["body"] == "Hi {{name}},\n\nIntrinsic Technology Group has your message.\n\nRegards"
        assert email["smtp_password"] == "app-pass-not-real" and email["gmail_address"] == "team@example.com"
        # wording the admin wrote is kept; a body that is still the old default gets the new default
        assert custom["from_name"] == "Neha at Intrinsic" and custom["subject"] == "We got your note"
        assert custom["body"] == content_updates._NEW_EMAIL_DEFAULTS["body"]

    def test_runs_once_and_keeps_a_backup_of_every_changed_document(self):
        async def go():
            db = await seeded()
            first = await content_updates.apply_content_updates(db)
            # an admin changes a value afterwards: the next start must not touch it again
            await db.settings.update_one({"key": "seo"}, {"$set": {"site_name": "Intrinsic Technology"}})
            second = await content_updates.apply_content_updates(db)
            seo = await db.settings.find_one({"key": "seo"})
            record = await db.content_updates.find_one({"key": KEY})
            backup = await db.content_backups.find_one({"collection": "settings", "doc.key": "seo"})
            return first, second, seo, record, backup
        first, second, seo, record, backup = run(go())
        assert KEY in first and second == []
        assert seo["site_name"] == "Intrinsic Technology"
        # 5 SEO fields and 3 email fields; job, client quote, service brief and article; 7 image swaps; 1 text
        assert record["result"] == "settings: 8, content: 4, logo_overrides: 7, editor_text: 1"
        assert backup["doc"]["site_name"] == "Intrinsic Technology" and backup["doc"]["title_template"] == "{title} | Intrinsic Technology"

    def test_nothing_to_do_on_a_database_without_saved_settings(self):
        async def go():
            db = fresh_db()
            result = await content_updates.apply_brand_update(db, KEY)
            return result, await db.content_backups.count_documents({})
        assert run(go()) == ("settings: 0, content: 0, logo_overrides: 0, editor_text: 0", 0)


class TestFullNameEverywhere:
    """15 Dec 2026: the name is written in full in saved text too, in page copy and in SEO fields."""
    V2 = "brand-full-name-everywhere-v2"

    def seeded(self):
        async def go():
            db = fresh_db()
            await db.settings.insert_one({
                "key": "seo", "site_name": FULL, "title_template": "{title} | " + FULL,
                "default_title": "Managed IT & Cybersecurity in New York | Intrinsic",
                "organization": {"name": FULL, "legal_name": "Intrinsic Technology Group, Inc.", "email": "consulting@intrinsicamerica.com",
                                 "same_as": ["https://www.linkedin.com/company/intrinsic-tech-group"]},
                "geo": {"faqs": [{"q": "Does Intrinsic Technology Group support HIPAA?", "a": "Yes. Intrinsic aligns security governance to HIPAA."}]},
                "pages": {"/about": {"title": "About Intrinsic | Managed IT in NYC", "description": "Intrinsic Technology Group manages IT."},
                          "/contact": {"title": "Contact Intrinsic | IT Support New York", "description": "Talk to Intrinsic about managed IT."}}})
            await db.settings.insert_one({"key": "email", "gmail_address": "Intrinsic.Team@example.com", "smtp_password": "Intrinsic not-a-real-password",
                                          "from_name": "The Intrinsic Team", "subject": "Thanks for writing to Intrinsic", "body": "Hi {{name}},\n\nIntrinsic has your message."})
            await db.site.insert_one({"key": "content", "hero_h1": "Security Isn\u2019t an Add-On. It\u2019s Intrinsic.",
                                      "hero_paragraph": "Intrinsic provides complete oversight of your technology environment."})
            await db.blogs.insert_one({"id": "b1", "slug": "working-with-intrinsic", "title": "Working With Intrinsic", "published": True,
                                       "seo_title": "Working With a Provider | Intrinsic", "content": "Intrinsic's team reviews the environment. See [our services](/services/managed-it)."})
            await db.case_studies.insert_one({"id": "c1", "title": "How Intrinsic Consolidated Four Domains", "about": "Intrinsic provides managed IT.",
                                              "approach": ["Intrinsic planned the migration."], "quote": "Intrinsic kept us running.", "pdf": "/briefs/intrinsic-case.pdf"})
            await db.testimonials.insert_one({"id": "t1", "quote": "Intrinsic feels like an extension of our business."})
            await db.service_briefs.insert_one({"id": "s1", "title": "Managed IT Services", "summary": "How Intrinsic operates your systems.", "file": "/briefs/intrinsic-managed-it.pdf"})
            await db.live_edits.insert_many([{"id": "e1", "path": "/services/ai-readiness-assessment", "selector": "p", "label": "Text", "props": {"text": "Intrinsic evaluates these areas."}},
                                             {"id": "e2", "path": "/", "selector": "h2", "label": "Text", "props": {"text": "It\u2019s Intrinsic."}},
                                             {"id": "e3", "path": "/about", "selector": "h2", "label": "The Challenge \u203a Heading: \"About Intrinsic\"", "props": {"fontSize": "22"}}])
            first = await content_updates.apply_full_name_everywhere(db, self.V2)
            second = await content_updates.apply_full_name_everywhere(db, self.V2)
            return db, first, second
        return run(go())

    def test_saved_seo_text_names_the_company_in_full(self):
        db, first, second = self.seeded()
        seo = run(db.settings.find_one({"key": "seo"}))
        assert seo["default_title"] == "Managed IT & Cybersecurity in New York | " + FULL
        assert seo["pages"]["/about"] == {"title": "About " + FULL + " | Managed IT in NYC", "description": FULL + " manages IT."}
        assert seo["pages"]["/contact"] == {"title": "Contact " + FULL + " | IT Support New York", "description": "Talk to " + FULL + " about managed IT."}
        assert seo["geo"]["faqs"][0]["a"] == "Yes. " + FULL + " aligns security governance to HIPAA."
        assert seo["organization"] == {"name": FULL, "legal_name": "Intrinsic Technology Group, Inc.", "email": "consulting@intrinsicamerica.com",
                                       "same_as": ["https://www.linkedin.com/company/intrinsic-tech-group"]}
        assert seo["key"] == "seo" and seo["title_template"] == "{title} | " + FULL
        # a saved title that names the company is then used as written: the name appears once
        html = run(ssr_render.render("/about", "intrinsicamerica.com", db, {**seo, "canonical_base": "https://intrinsicamerica.com"},
                                     '<html><head><title>x</title><meta name="description" content="x" /></head><body><div id="root"></div></body></html>'))["html"]
        assert "<title>About Intrinsic Technology Group | Managed IT in NYC</title>" in html

    def test_page_text_articles_and_case_studies(self):
        db, first, second = self.seeded()
        site, post, case, brief = (run(db.site.find_one({})), run(db.blogs.find_one({})), run(db.case_studies.find_one({})), run(db.service_briefs.find_one({})))
        assert site["hero_paragraph"].startswith(FULL + " provides complete oversight")
        assert site["hero_h1"] == "Security Isn\u2019t an Add-On. It\u2019s Intrinsic."               # the adjective stays
        assert post["content"] == FULL + "'s team reviews the environment. See [our services](/services/managed-it)."
        assert post["seo_title"] == "Working With a Provider | " + FULL
        assert post["title"] == "Working With Intrinsic" and post["slug"] == "working-with-intrinsic"    # the address depends on these
        assert case["about"] == FULL + " provides managed IT." and case["approach"] == [FULL + " planned the migration."]
        assert case["title"] == "How Intrinsic Consolidated Four Domains" and case["pdf"] == "/briefs/intrinsic-case.pdf"
        assert case["quote"] == "Intrinsic kept us running."                                           # a client's words
        assert brief["summary"] == "How " + FULL + " operates your systems." and brief["file"] == "/briefs/intrinsic-managed-it.pdf"

    def test_quotes_sign_in_details_and_the_adjective_are_left_alone(self):
        db, first, second = self.seeded()
        quote, email = run(db.testimonials.find_one({})), run(db.settings.find_one({"key": "email"}))
        edits = {e["id"]: e["props"]["text"] for e in run(db.live_edits.find({}).to_list(10)) if "text" in e["props"]}
        assert quote["quote"] == "Intrinsic feels like an extension of our business."
        assert email["smtp_password"] == "Intrinsic not-a-real-password" and email["gmail_address"] == "Intrinsic.Team@example.com"
        assert email["from_name"] == "The " + FULL + " Team" and email["subject"] == "Thanks for writing to " + FULL
        assert email["body"] == "Hi {{name}},\n\n" + FULL + " has your message."
        assert edits == {"e1": FULL + " evaluates these areas.", "e2": "It\u2019s Intrinsic."}
        note = run(db.live_edits.find_one({"id": "e3"}))                       # the editor's own note about an edited element
        assert note["label"] == "The Challenge \u203a Heading: \"About " + FULL + "\"" and note["props"] == {"fontSize": "22"}

    def test_runs_cleanly_twice_and_keeps_backups(self):
        db, first, second = self.seeded()
        assert first == "settings: 6, content: 4, editor_text: 2" and second == "settings: 0, content: 0, editor_text: 0"
        backups = run(db.content_backups.find({"update_key": self.V2}).to_list(50))
        assert sorted(b["collection"] for b in backups) == ["blogs", "case_studies", "live_edits", "live_edits", "service_briefs", "settings", "settings", "site"]
        saved = next(b for b in backups if b["collection"] == "blogs")
        assert saved["doc"]["seo_title"] == "Working With a Provider | Intrinsic"


class TestNameInServerRenderedPages:
    def test_company_name_and_titles(self):
        assert ORG["name"] == FULL
        assert ssr_render.fit_title("Cloud Solutions Engineer") == "Cloud Solutions Engineer | " + FULL
        # a long title is used alone (never a short form of the name) and is never cut
        assert ssr_render.fit_title("A Title of Exactly Forty-Seven Characters Here!") == "A Title of Exactly Forty-Seven Characters Here!"
        seo = {"title_template": "{title} | " + FULL}
        assert ssr_render._full_title(ROUTES["/about"], seo) == "About Us | " + FULL
        assert ssr_render._full_title(ROUTES["/careers"], seo) == "Careers | " + FULL
        assert ROUTES["/about"]["title"] == "About " + FULL                         # the heading on the page

    def test_no_route_text_names_the_company_without_group(self):
        import re
        text = repr(ROUTES) + repr(ORG)
        assert not re.search(r"Intrinsic Technology(?! Group)", text)
