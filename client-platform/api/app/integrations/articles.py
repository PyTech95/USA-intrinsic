"""ArticleSource: published articles from the website's public endpoint.

Read-only, over HTTP, exactly like any visitor. The website's database is never touched.
The list is cached for 15 minutes; if the website cannot be reached the last good list is shown.
"""
import logging
import re
from datetime import timedelta

import httpx

from ..util import iso, now

logger = logging.getLogger("client_platform")
CACHE_MINUTES = 15


def slugify(text: str) -> str:
    """Same rule as the website: an explicit slug wins, otherwise it comes from the title."""
    return re.sub(r"[^a-z0-9]+", "-", (text or "").lower().replace("&", "and")).strip("-")


def _image(value: str | None, website_url: str, api_url: str) -> str | None:
    if not value:
        return None
    if value.startswith("http"):
        return value
    if value.startswith("/"):
        return website_url.rstrip("/") + value
    return f"{api_url.rstrip('/')}/files/{value}"


def to_article(doc: dict, website_url: str, api_url: str) -> dict | None:
    title = (doc.get("title") or "").strip()
    slug = slugify(doc.get("slug") or "") or slugify(title)
    if not title or not slug or doc.get("published") is False:
        return None
    return {"id": str(doc.get("id") or slug), "title": title, "excerpt": doc.get("excerpt") or doc.get("summary"),
            "category": doc.get("category"), "date": doc.get("date"), "reading_time": doc.get("read"),
            "image": _image(doc.get("image") or doc.get("cover"), website_url, api_url),
            "url": f"{website_url.rstrip('/')}/blog/{slug}"}


class WebsiteArticles:
    def __init__(self) -> None:
        self._items: list[dict] | None = None
        self._at = None

    async def _fetch(self, svc) -> list[dict]:
        url = f"{svc.settings.website_api_url.rstrip('/')}/content/blogs"
        async with httpx.AsyncClient(timeout=8) as client:
            resp = await client.get(url, headers={"Accept": "application/json"})
            resp.raise_for_status()
            data = resp.json()
        return data if isinstance(data, list) else []

    async def list(self, svc) -> dict:
        t = now()
        if self._items is not None and self._at and self._at > t - timedelta(minutes=CACHE_MINUTES):
            return {"items": self._items, "stale": False, "fetched_at": iso(self._at)}
        s = svc.settings
        try:
            raw = await (svc.article_fetcher or self._fetch)(svc)
            items = [a for a in (to_article(d, s.website_url, s.website_api_url) for d in raw) if a]
            self._items, self._at = items, t
            await svc.db.cache.update_one({"key": "articles"},
                                          {"$set": {"key": "articles", "items": items, "fetched_at": t}}, upsert=True)
            return {"items": items, "stale": False, "fetched_at": iso(t)}
        except Exception:  # noqa: BLE001 - any failure means "show the saved list"
            logger.warning("articles_fetch_failed")
            if self._items is not None:
                return {"items": self._items, "stale": True, "fetched_at": iso(self._at)}
            saved = await svc.db.cache.find_one({"key": "articles"}, {"_id": 0})
            if saved:
                return {"items": saved.get("items") or [], "stale": True, "fetched_at": iso(saved.get("fetched_at"))}
            return {"items": [], "stale": True, "fetched_at": None}
