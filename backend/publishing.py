"""When an article is public, and scheduling one for a later day.

An article is public when it is published and its publication time, if it has one, has come.
An article that is published with a later `publish_at` is "scheduled": the admin sees it, but it
is not on the site, in the sitemap, in llms.txt, in a link-share image or in any page source
until that moment. Nothing has to run at that moment: pages are rendered from the database on
each request, so the article appears by itself.

`publish_at` is stored as UTC text, always in the form 2027-01-05T14:00:00Z. Text in this one
form sorts in time order, so the database can compare it with the current time.
"""
from __future__ import annotations
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

FORMAT = "%Y-%m-%dT%H:%M:%SZ"
OFFICE_TZ = ZoneInfo("America/New_York")      # the company's time zone: the date printed on an article follows it


def now() -> datetime:
    return datetime.now(timezone.utc)


def stamp(moment: datetime | None = None) -> str:
    """A moment (default: now) in the stored form."""
    return (moment or now()).astimezone(timezone.utc).strftime(FORMAT)


def parse(value) -> datetime | None:
    """The moment written in `value`, or None when it is empty. Accepts the stored form, any ISO
    date-time with an offset, and one without a zone (read as UTC). Raises ValueError otherwise."""
    text = str(value or "").strip()
    if not text:
        return None
    moment = datetime.fromisoformat(text.replace("Z", "+00:00").replace("z", "+00:00"))
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc)


def normalize(value) -> str:
    """`value` in the stored form ("" when empty). Raises ValueError if it is not a date and time."""
    moment = parse(value)
    return stamp(moment) if moment else ""


def live_query() -> dict:
    """Database filter for the articles that are public right now."""
    return {"published": True,
            "$or": [{"publish_at": {"$exists": False}}, {"publish_at": None}, {"publish_at": ""},
                    {"publish_at": {"$lte": stamp()}}]}


def is_scheduled(post: dict) -> bool:
    """Published, with a publication time that has not come yet."""
    return bool(post.get("published") is True and post.get("publish_at") and str(post["publish_at"]) > stamp())


def is_live(post: dict) -> bool:
    return post.get("published") is True and not is_scheduled(post)


def display_date(value) -> str:
    """The date printed on the article for a publication time, in the company's time zone: "05 Jan 2027"."""
    moment = parse(value)
    return moment.astimezone(OFFICE_TZ).strftime("%d %b %Y") if moment else ""
