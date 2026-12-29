"""One-time content updates that ship with the code.

The live database is seeded only once (see seed() in server.py), so content that
must go live with a release — for example an article supplied by the client — is
applied here on startup, exactly once per update key.

Rules:
- An update is recorded in the `content_updates` collection before it is applied,
  so it never runs twice (also safe with several server workers starting together).
- Existing content is never overwritten: if an article with the same URL slug or
  title is already in the database, it is left exactly as the admin has it.
- If an admin later edits, unpublishes or deletes the article, it stays that way.
- One exception, for an article that never went live: a "publish" update (see below) may
  replace an UNPUBLISHED draft of the same article. The draft is copied to the
  `content_backups` collection first, so nothing is lost. A published article is never touched.
- A "schedule" update is a "publish" update for an article with a publication time
  (`publish_at`): it is entered now and goes public by itself at that time (see publishing.py).
  The date printed on it is its publication day, and its page gets the house type sizes.

Brand update (Dec 2026): the client supplied the final logo and asked for the company name to
be written in full, "Intrinsic Technology Group". The code carries the new logo and name, but
three things live only in the database and are corrected here, once (see apply_brand_update):
- saved settings that still say "Intrinsic Technology" without "Group";
- visual-editor overrides that swap the header or footer logo for an uploaded image of the old
  logo on some pages (they would keep the old logo on screen after the release);
- the misspelling "Intrrinsic" in visible content.
Every document is copied to `content_backups` before it is changed or removed.

Case studies (Dec 2026): the live site was seeded once, so a case study supplied later is added
here (see insert_case_study). It is added at the end of the list and only if no case study with
the same address exists; an existing one is never changed.

Page style (Dec 2026): the published article and case study pages carry type sizes set with the
site's visual editor (stored per page in `live_edits`). A page added here gets the same settings
(see add_page_style), only where the page has none for that element; the admin can change them in
the visual editor afterwards.
"""
from __future__ import annotations
import logging
import re
import uuid
from datetime import datetime, timezone

from pymongo.errors import DuplicateKeyError

import publishing

from scripts.seed_it_partner_article import ARTICLE as IT_PARTNER_ARTICLE
from scripts.seed_cybersecurity_article import ARTICLE as CYBERSECURITY_ARTICLE
from scripts.seed_change_it_provider_article import ARTICLE as CHANGE_PROVIDER_ARTICLE
from scripts.seed_wealth_management_cybersecurity_article import ARTICLE as WEALTH_MANAGEMENT_ARTICLE
from scripts.seed_managed_vs_co_managed_article import ARTICLE as MANAGED_VS_CO_MANAGED_ARTICLE
from scripts.seed_month2_articles import ARTICLES as MONTH2_ARTICLES, page_style as month2_page_style
from scripts.seed_managed_it_transition_case_study import (CASE_STUDY as MANAGED_IT_TRANSITION_CASE_STUDY,
                                                           PATH as MANAGED_IT_TRANSITION_PATH,
                                                           PAGE_STYLE as MANAGED_IT_TRANSITION_PAGE_STYLE)

logger = logging.getLogger(__name__)

# (update key, article document, mode). Add new entries at the end; never reuse a key.
#   "insert"  - add the article unless one with the same slug or title exists.
#   "publish" - as "insert", and if the existing one is an unpublished draft, back it up,
#               replace it with this article and publish it.
#   "schedule" - as "publish", for an article with a publication time: public from that time on.
ARTICLE_UPDATES = [
    ("article-choosing-it-services-partner-v1", IT_PARTNER_ARTICLE, "insert"),
    ("article-cybersecurity-managed-it-v1", CYBERSECURITY_ARTICLE, "insert"),
    # 20 Nov 2026 release: the v1 update found an article with this title or address already in the
    # live database and skipped it, but nothing was published, so /blog/choosing-it-services-partner
    # returned 404. The client supplied this article for publication.
    ("article-choosing-it-services-partner-v2", IT_PARTNER_ARTICLE, "publish"),
    # 15 Dec 2026 release: articles 03, 04 and 05, supplied by the client with publishing briefs.
    ("article-when-to-change-it-service-provider-v1", CHANGE_PROVIDER_ARTICLE, "publish"),
    ("article-cybersecurity-wealth-management-firms-v1", WEALTH_MANAGEMENT_ARTICLE, "publish"),
    ("article-managed-it-vs-co-managed-it-v1", MANAGED_VS_CO_MANAGED_ARTICLE, "publish"),
    # 30 Dec 2026 release: the six Month 2 articles, approved by the client on 29 Dec 2026 and
    # scheduled on the days the client chose (5, 8, 14, 19, 22 and 28 January 2027, 9:00 New York).
    *[(key, article, "schedule") for key, article in MONTH2_ARTICLES],
]


async def _insert_article(db, article: dict) -> bool:
    """Insert the article unless one with the same slug or title already exists."""
    existing = await db.blogs.find_one({"$or": [{"slug": article["slug"]}, {"title": article["title"]}]})
    if existing:
        return False
    last = await db.blogs.find_one({}, {"_id": 0, "order": 1}, sort=[("order", -1)])
    now = datetime.now(timezone.utc)
    doc = {
        **article,
        "id": str(uuid.uuid4()),
        "order": (last["order"] + 1) if last and isinstance(last.get("order"), int) else 0,
        "date": _publication_date(article, now),   # publication date = the day it goes live
        "created_at": now.isoformat(),
    }
    await db.blogs.insert_one(doc)
    return True


def _publication_date(article: dict, now: datetime) -> str:
    """The date printed on the article: its scheduled day if it has a publication time, else today."""
    return publishing.display_date(article.get("publish_at")) or now.strftime("%d %b %Y")


async def _publish_article(db, key: str, article: dict) -> str:
    """Make sure the article is live. Returns what was done: "inserted", "draft replaced" or
    "already published"."""
    existing = await db.blogs.find_one({"$or": [{"slug": article["slug"]}, {"title": article["title"]}]})
    if not existing:
        await _insert_article(db, article)
        return "inserted"
    if existing.get("published") is True:
        return "already published"
    now = datetime.now(timezone.utc)
    backup = {k: v for k, v in existing.items() if k != "_id"}
    await db.content_backups.insert_one({"collection": "blogs", "update_key": key, "saved_at": now.isoformat(), "doc": backup})
    fields = {**article, "date": _publication_date(article, now)}   # publication date = the day it goes live
    if not existing.get("id"):
        fields["id"] = str(uuid.uuid4())
    if not existing.get("created_at"):
        fields["created_at"] = now.isoformat()
    await db.blogs.update_one({"_id": existing["_id"]}, {"$set": fields})
    return "draft replaced"


# ---- Brand update: final logo and full company name (Dec 2026) -------------------------------
FULL_NAME = "Intrinsic Technology Group"
_NAME_WITHOUT_GROUP = re.compile(r"Intrinsic Technology(?! Group)")
_MISSPELLING = re.compile(r"Intrrinsic")
# The automatic reply to people who use the contact form: the wording that shipped before this
# release. A saved value is replaced only if it is exactly one of these (admin wording is kept).
_OLD_EMAIL_DEFAULTS = {
    "from_name": {"Intrinsic Team", "Intrinsic", "Intrrinsic Team", "Intrrinsic"},
    "subject": {"Thanks for reaching out to Intrinsic"},
    "body": {("Hi {{name}},\n\n"
              "Thank you for contacting Intrinsic. We've received your message and one of our "
              "experts will get back to you within one business day.\n\n"
              "In the meantime, feel free to reply to this email with anything else on your mind.\n\n"
              "Warm regards,\nThe Intrinsic Team")},
}
_NEW_EMAIL_DEFAULTS = {
    "from_name": FULL_NAME,
    "subject": "Thanks for reaching out to Intrinsic Technology Group",
    "body": ("Hi {{name}},\n\n"
             "Thank you for contacting Intrinsic Technology Group. We've received your message and one of our "
             "experts will get back to you within one business day.\n\n"
             "In the meantime, feel free to reply to this email with anything else on your mind.\n\n"
             "Warm regards,\nThe Intrinsic Technology Group Team"),
}
# A visual-editor override is a logo swap when it sets an image source on the company logo. The
# editor labels an image "… › Image: <alt text>", and the logo's alt text is the company name
# (misspelt "Intrrinsic" in the first version of the site); the footer logo also has its own id.
# Other images, such as the partner logos, never match.
_LOGO_LABEL = re.compile(r"Image: Intrr?insic(?: Technology(?: Group)?)?\s*$")
_LOGO_SELECTOR = re.compile(r'data-testid="(?:site-logo|nav-logo|footer-logo|coming-soon-logo)"')
# Collections whose text is shown on the site. Client quotes get the spelling fix only.
_TEXT_COLLECTIONS = ("blogs", "case_studies", "jobs", "service_briefs", "site", "testimonials")
_SPELLING_ONLY = {"testimonials"}


def _is_link_or_path(text: str) -> bool:
    return text.startswith(("/", "http://", "https://", "mailto:", "tel:"))


def _fix_name(text: str, full_name: bool = True) -> str:
    """Correct the misspelling, and (unless full_name is False) add the missing "Group"."""
    if _is_link_or_path(text):
        return text
    text = _MISSPELLING.sub("Intrinsic", text)
    return _NAME_WITHOUT_GROUP.sub(FULL_NAME, text) if full_name else text


def _rewrite(value, fix):
    """`value` with `fix` applied to every string in it (dicts and lists are walked)."""
    if isinstance(value, str):
        return fix(value)
    if isinstance(value, list):
        return [_rewrite(v, fix) for v in value]
    if isinstance(value, dict):
        return {k: _rewrite(v, fix) for k, v in value.items()}
    return value


async def _backup(db, key: str, collection: str, doc: dict) -> None:
    await db.content_backups.insert_one({"collection": collection, "update_key": key,
                                         "saved_at": datetime.now(timezone.utc).isoformat(),
                                         "doc": {k: v for k, v in doc.items() if k != "_id"}})


async def _update_changed_fields(db, key: str, collection: str, doc: dict, fixed: dict) -> int:
    """Save the fields of `fixed` that differ from `doc` (after a backup). Returns how many."""
    changed = {k: v for k, v in fixed.items() if k != "_id" and doc.get(k) != v}
    if changed:
        await _backup(db, key, collection, doc)
        await db[collection].update_one({"_id": doc["_id"]}, {"$set": changed})
    return len(changed)


async def apply_brand_update(db, key: str) -> str:
    """Bring what is saved in the database in line with the final logo and the full name."""
    # settings: fields changed; content: documents changed; logo_overrides: image swaps removed;
    # editor_text: texts typed in the visual editor that were corrected
    counts = {"settings": 0, "content": 0, "logo_overrides": 0, "editor_text": 0}

    # 1) Saved SEO settings: site name, title template, company name for Google, FAQ, page texts.
    seo = await db.settings.find_one({"key": "seo"})
    if seo:
        counts["settings"] += await _update_changed_fields(db, key, "settings", seo, _rewrite(seo, _fix_name))

    # 2) Saved email settings: only wording that is still exactly the old default, plus the name fix.
    email = await db.settings.find_one({"key": "email"})
    if email:
        fixed = dict(email)
        for field, old_values in _OLD_EMAIL_DEFAULTS.items():
            if isinstance(fixed.get(field), str):
                fixed[field] = _NEW_EMAIL_DEFAULTS[field] if fixed[field].strip() in old_values else _fix_name(fixed[field])
        counts["settings"] += await _update_changed_fields(db, key, "settings", email, fixed)

    # 3) Site content: articles, case studies, jobs, service briefs, home page text, client quotes.
    for name in _TEXT_COLLECTIONS:
        fix = (lambda t: _fix_name(t, full_name=False)) if name in _SPELLING_ONLY else _fix_name
        async for doc in db[name].find({}):
            counts["content"] += 1 if await _update_changed_fields(db, key, name, doc, _rewrite(doc, fix)) else 0

    # 4) Visual editor: remove image swaps on the logo (the old logo, uploaded page by page), and
    #    apply the name fix to text that was typed in the editor.
    async for edit in db.live_edits.find({}):
        props = edit.get("props") or {}
        if props.get("src") and (_LOGO_LABEL.search(edit.get("label") or "") or _LOGO_SELECTOR.search(edit.get("selector") or "")):
            await _backup(db, key, "live_edits", edit)
            rest = {k: v for k, v in props.items() if k != "src"}
            if rest:
                await db.live_edits.update_one({"_id": edit["_id"]}, {"$set": {"props": rest}})
            else:
                await db.live_edits.delete_one({"_id": edit["_id"]})
            counts["logo_overrides"] += 1
        elif isinstance(props.get("text"), str) and _fix_name(props["text"]) != props["text"]:
            await _backup(db, key, "live_edits", edit)
            await db.live_edits.update_one({"_id": edit["_id"]}, {"$set": {"props.text": _fix_name(props["text"])}})
            counts["editor_text"] += 1

    return ", ".join(f"{name}: {n}" for name, n in counts.items())


# ---- Cover pictures for articles that have none (Dec 2026) -----------------------------------
ARTICLE_COVERS = {
    "choosing-it-services-partner": "/images/articles/choosing-it-services-partner.svg",
    "cybersecurity-managed-it": "/images/articles/cybersecurity-managed-it.svg",
}


async def apply_article_covers(db, key: str) -> str:
    """Give each listed article its cover picture, but only where the article has no picture.
    A picture chosen in the admin panel is never replaced."""
    done = []
    for slug, image in ARTICLE_COVERS.items():
        async for post in db.blogs.find({"slug": slug}):
            if not (post.get("image") or "").strip():
                await _backup(db, key, "blogs", post)
                await db.blogs.update_one({"_id": post["_id"]}, {"$set": {"image": image}})
                done.append(slug)
    return "covers added: " + (", ".join(done) or "none")


# ---- Full company name everywhere (15 Dec 2026) -----------------------------------------------
# The client asked for the name to be written in full wherever the site names the company, in
# page text and in titles and descriptions alike, so that Google and AI assistants read one name:
# "Intrinsic Technology Group". The code carries the new wording; this update corrects the text
# that is saved in the database. Left as they are:
# - client quotes (the testimonials collection and any field named "quote"): a client's words;
# - the home page line "Security Isn't an Add-On. It's Intrinsic.", where the word is an adjective;
# - titles of articles, case studies and jobs, because their web addresses are built from them;
# - web addresses, file paths, email addresses and sign-in details.
_SHORT_NAME = re.compile(r"(?<![@./#\w-])Intrinsic\b(?! Tech| America)")
_ADJECTIVE = re.compile(r"(It(?:'|\u2019)s )Intrinsic\b")
_KEEP_FIELDS = {"quote", "testimonial"}
_ADDRESS_FIELDS = {"title", "slug", "id"}            # in articles, case studies and jobs
_FULL_NAME_COLLECTIONS = ("blogs", "case_studies", "jobs", "service_briefs", "site")


def _full_name(text: str) -> str:
    """`text` with the company named in full (also fixes the misspelling and a missing "Group")."""
    if _is_link_or_path(text):
        return text
    text = _ADJECTIVE.sub(lambda m: m.group(1) + "\x00", _fix_name(text))
    return _SHORT_NAME.sub(FULL_NAME, text).replace("\x00", "Intrinsic")


def _rewrite_fields(value, fix, skip=frozenset()):
    """Like _rewrite, but leaves the values of the fields named in `skip` untouched."""
    if isinstance(value, str):
        return fix(value)
    if isinstance(value, list):
        return [_rewrite_fields(v, fix, skip) for v in value]
    if isinstance(value, dict):
        return {k: (v if k in skip else _rewrite_fields(v, fix, skip)) for k, v in value.items()}
    return value


async def apply_full_name_everywhere(db, key: str) -> str:
    """Write "Intrinsic Technology Group" wherever saved text says only "Intrinsic"."""
    counts = {"settings": 0, "content": 0, "editor_text": 0}

    seo = await db.settings.find_one({"key": "seo"})
    if seo:
        counts["settings"] += await _update_changed_fields(db, key, "settings", seo, _rewrite_fields(seo, _full_name, _KEEP_FIELDS | {"key"}))

    email = await db.settings.find_one({"key": "email"})
    if email:                                         # only the wording; never addresses or the password
        fixed = {**email, **{f: _full_name(email[f]) for f in ("from_name", "subject", "body") if isinstance(email.get(f), str)}}
        counts["settings"] += await _update_changed_fields(db, key, "settings", email, fixed)

    for name in _FULL_NAME_COLLECTIONS:
        skip = _KEEP_FIELDS | (_ADDRESS_FIELDS if name in ("blogs", "case_studies", "jobs") else {"key"})
        async for doc in db[name].find({}):
            counts["content"] += 1 if await _update_changed_fields(db, key, name, doc, _rewrite_fields(doc, _full_name, skip)) else 0

    # Visual editor: text typed in the editor, and the editor's own note of which element was edited
    # (the note quotes the text of that element and is sent to the browser with the page).
    async for edit in db.live_edits.find({}):
        text, label = (edit.get("props") or {}).get("text"), edit.get("label")
        changes = {}
        if isinstance(text, str) and _full_name(text) != text:
            changes["props.text"] = _full_name(text)
        if isinstance(label, str) and _full_name(label) != label:
            changes["label"] = _full_name(label)
        if changes:
            await _backup(db, key, "live_edits", edit)
            await db.live_edits.update_one({"_id": edit["_id"]}, {"$set": changes})
            counts["editor_text"] += 1

    return ", ".join(f"{name}: {n}" for name, n in counts.items())


def _case_slug(title: str) -> str:
    """Same rule as the page address of a case study (frontend/src/lib/slug.js)."""
    return re.sub(r"[^a-z0-9]+", "-", (title or "").lower().replace("&", "and")).strip("-")


def case_study_slug(case_study: dict) -> str:
    """The address of a case study: its own `slug` if it has one, else the one made from its title."""
    return _case_slug(case_study.get("slug") or "") or _case_slug(case_study.get("title") or "")


async def insert_case_study(db, case_study: dict) -> str:
    """Add a case study at the end of the list unless one with the same address is there already
    (by its slug, its title or one of its earlier titles). An existing case study is left exactly as it is."""
    wanted = {case_study_slug(case_study), _case_slug(case_study["title"])}
    async for existing in db.case_studies.find({}, {"title": 1, "slug": 1, "previous_titles": 1}):
        titles = [existing.get("title") or "", *(existing.get("previous_titles") or [])]
        if wanted & ({_case_slug(t) for t in titles} | {case_study_slug(existing)}):
            return "already present"
    last = await db.case_studies.find_one({}, {"_id": 0, "order": 1}, sort=[("order", -1)])
    doc = {
        **case_study,
        "id": str(uuid.uuid4()),
        "order": (last["order"] + 1) if last and isinstance(last.get("order"), int) else 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.case_studies.insert_one(doc)
    return "inserted"


async def add_page_style(db, path: str, settings) -> int:
    """Store the house type sizes for a new page: one visual-editor setting per (selector, props)
    in `settings`. A setting the page already has for that element is never changed. Returns how
    many were added."""
    added = 0
    for selector, props in settings:
        if await db.live_edits.find_one({"path": path, "selector": selector}):
            continue
        await db.live_edits.insert_one({"id": str(uuid.uuid4()), "path": path, "selector": selector, "label": "",
                                        "props": dict(props), "updated_at": datetime.now(timezone.utc).isoformat()})
        added += 1
    return added


async def apply_managed_it_transition_case_study_v2(db, key: str) -> str:
    """Publish the revised case study "Managed IT Transition for a Multi-Site Organization".
    The earlier, longer version (22 Dec 2026) was never released. Where a copy of the site has it
    (its update ran on a test copy), it is backed up and removed first, so the two never show together."""
    removed = 0
    async for old in db.case_studies.find({"content_revision": "managed-it-transition-v1"}):
        await _backup(db, key, "case_studies", old)
        await db.case_studies.delete_one({"_id": old["_id"]})
        removed += 1
    result = await insert_case_study(db, MANAGED_IT_TRANSITION_CASE_STUDY)
    styled = await add_page_style(db, MANAGED_IT_TRANSITION_PATH, MANAGED_IT_TRANSITION_PAGE_STYLE) if result == "inserted" else 0
    return f"{result}; earlier version removed: {removed}; page style settings added: {styled}"


# (update key, coroutine). Add new entries at the end; never reuse a key.
DATA_UPDATES = [
    ("brand-intrinsic-technology-group-v1", apply_brand_update),
    ("article-covers-v1", apply_article_covers),
    ("brand-full-name-everywhere-v2", apply_full_name_everywhere),
    # 29 Dec 2026 release: case study "Managed IT Transition for a Multi-Site Organization", the client's
    # revised version. ("case-study-managed-it-transition-v1" was the longer version of 22 Dec; it was
    # never released and its key is not reused.)
    ("case-study-managed-it-transition-v2", apply_managed_it_transition_case_study_v2),
]


async def apply_content_updates(db) -> list[str]:
    """Apply any pending updates. Returns the keys applied in this run."""
    await db.content_updates.create_index("key", unique=True)
    applied = []
    for key, article, mode in ARTICLE_UPDATES:
        try:
            await db.content_updates.insert_one({"key": key, "applied_at": datetime.now(timezone.utc).isoformat()})
        except DuplicateKeyError:
            continue                                # already applied (or another worker is applying it)
        try:
            if mode == "publish":
                result = await _publish_article(db, key, article)
            elif mode == "schedule":
                result = await _publish_article(db, key, article)
                if result != "already published":
                    styled = await add_page_style(db, f"/blog/{article['slug']}", month2_page_style(article))
                    result += f"; scheduled for {article['publish_at']}; page style settings added: {styled}"
            else:
                result = "inserted" if await _insert_article(db, article) else "already present"
        except Exception:
            await db.content_updates.delete_one({"key": key})   # let the next start retry
            raise
        await db.content_updates.update_one({"key": key}, {"$set": {"inserted": result.startswith("inserted"), "result": result}})
        logger.info("Content update %s applied (%s)", key, result)
        applied.append(key)
    for key, update in DATA_UPDATES:
        try:
            await db.content_updates.insert_one({"key": key, "applied_at": datetime.now(timezone.utc).isoformat()})
        except DuplicateKeyError:
            continue
        try:
            result = await update(db, key)
        except Exception:
            await db.content_updates.delete_one({"key": key})   # let the next start retry
            raise
        await db.content_updates.update_one({"key": key}, {"$set": {"result": result}})
        logger.info("Content update %s applied (%s)", key, result)
        applied.append(key)
    return applied
