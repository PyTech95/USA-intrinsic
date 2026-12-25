"""Knowledge base: articles for all clients or for one organization, with categories and search."""
import re

from fastapi import APIRouter
from pydantic import BaseModel

from ..deps import ClientCtx, Svc, limit
from ..errors import not_found
from ..models import KbArticleOut
from ..util import pub

router = APIRouter(prefix="/kb", tags=["Knowledge base"])

_STOP = {"the", "and", "for", "how", "what", "why", "can", "with", "you", "your", "are", "not", "does", "from",
         "this", "that", "have", "has", "set", "get", "its"}


class FeedbackIn(BaseModel):
    helpful: bool


def tokens(query: str) -> list[str]:
    return [w for w in re.findall(r"[a-z0-9']+", (query or "").lower()) if len(w) > 2 and w not in _STOP]


def score(article: dict, words: list[str]) -> int:
    title = (article.get("title") or "").lower()
    keys = " ".join(article.get("keywords") or []).lower()
    body = (" ".join(article.get("steps") or []) + " " + (article.get("body") or "")).lower()
    return sum(5 * (w in title) + 3 * (w in keys) + (w in body) for w in words)


def visible(org_id: str) -> dict:
    return {"published": True, "org_id": {"$in": [None, org_id]}}


async def search(svc, org_id: str, query: str, category: str | None = None, limit_: int = 50) -> list[dict]:
    """Best matches first. On MongoDB the text index narrows the candidates; the in-memory
    stand-in reads the visible articles and ranks them the same way."""
    q: dict = visible(org_id)
    if category:
        q["category"] = category
    words = tokens(query)
    if words and not svc.settings.in_memory:
        q["$text"] = {"$search": " ".join(words)}
    docs = await svc.db.kb_articles.find(q, {"_id": 0}).sort([("title", 1)]).to_list(length=500)
    if words:
        ranked = sorted(((score(d, words), d) for d in docs), key=lambda x: -x[0])
        docs = [d for s, d in ranked if s > 0]
    return docs[:limit_]


def public_article(doc: dict) -> dict:
    return pub({"id": doc["id"], "title": doc["title"], "category": doc.get("category") or "General",
                "steps": doc.get("steps") or [], "body": doc.get("body"), "keywords": doc.get("keywords") or [],
                "for_org": bool(doc.get("org_id"))})


@router.get("", response_model=list[KbArticleOut])
async def list_articles(ctx: ClientCtx, svc: Svc, query: str = "", category: str | None = None):
    return [public_article(d) for d in await search(svc, ctx.org_id, query, category)]


@router.get("/categories")
async def categories(ctx: ClientCtx, svc: Svc):
    return {"items": sorted(await svc.db.kb_articles.distinct("category", visible(ctx.org_id)))}


@router.get("/{article_id}", response_model=KbArticleOut)
async def get_article(article_id: str, ctx: ClientCtx, svc: Svc):
    doc = await svc.db.kb_articles.find_one({"id": article_id, **visible(ctx.org_id)}, {"_id": 0})
    if not doc:
        raise not_found("That article")
    return public_article(doc)


@router.post("/{article_id}/feedback")
async def did_this_help(article_id: str, body: FeedbackIn, ctx: ClientCtx, svc: Svc):
    await limit(svc, "kb-feedback:" + ctx.id, 30, 3600)
    result = await svc.db.kb_articles.update_one(
        {"id": article_id, **visible(ctx.org_id)},
        {"$inc": {"helpful_yes" if body.helpful else "helpful_no": 1}})
    if result.matched_count != 1:
        raise not_found("That article")
    return {"detail": "Thank you."}
