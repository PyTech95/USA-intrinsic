"""The in-app inbox, and articles from the website."""
from fastapi import APIRouter
from pydantic import BaseModel

from ..deps import ClientCtx, CtxDep, Svc
from ..models import NotificationOut, Page
from ..util import now, page, paginate, pub

router = APIRouter(tags=["Inbox"])


class ReadIn(BaseModel):
    ids: list[str] | None = None     # None marks everything as read


class InboxOut(Page[NotificationOut]):
    unread: int = 0                  # for the badge on the bell


@router.get("/notifications", response_model=InboxOut)
async def inbox(ctx: CtxDep, svc: Svc, limit: int = 30, cursor: str | None = None):
    docs, nxt = await paginate(svc.db.notifications, {"user_id": ctx.id}, limit=limit, cursor=cursor)
    unread = await svc.db.notifications.count_documents({"user_id": ctx.id, "read_at": None})
    return {**page([pub(d) for d in docs], nxt), "unread": unread}


@router.post("/notifications/read")
async def mark_read(body: ReadIn, ctx: CtxDep, svc: Svc):
    q: dict = {"user_id": ctx.id, "read_at": None}
    if body.ids is not None:
        q["id"] = {"$in": body.ids}
    result = await svc.db.notifications.update_many(q, {"$set": {"read_at": now()}})
    return {"read": result.modified_count}


@router.get("/articles")
async def articles(ctx: ClientCtx, svc: Svc):
    """Articles and guides published on the website. Opens in the app's built-in browser."""
    return await svc.articles.list(svc)
