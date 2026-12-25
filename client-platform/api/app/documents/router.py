"""Documents vault: reports, agreements and policies per organization. Visibility follows the
role, and every download is written to the audit log."""
from fastapi import APIRouter

from ..audit import audit
from ..deps import ClientCtx, Svc
from ..errors import forbidden, not_found
from ..files.router import serve
from ..models import DocumentOut
from ..permissions import DOCUMENT_CATEGORY_CAP, ROLE_RANK
from ..util import pub

router = APIRouter(prefix="/documents", tags=["Documents"])


def allowed_categories(ctx) -> list[str]:
    return [c for c, cap in DOCUMENT_CATEGORY_CAP.items() if c != "invoices" and ctx.can(cap)]


def visible_query(ctx) -> dict:
    rank = ROLE_RANK.get(ctx.role, 0)
    roles = [r for r, n in ROLE_RANK.items() if n <= rank]
    return {"org_id": ctx.org_id, "category": {"$in": allowed_categories(ctx)},
            "$or": [{"min_role": None}, {"min_role": {"$in": roles}}]}


async def present(svc, docs: list[dict]) -> list[dict]:
    ids = [d["attachment_id"] for d in docs if d.get("attachment_id")]
    atts = {}
    if ids:
        found = await svc.db.attachments.find({"id": {"$in": ids}}, {"_id": 0}).to_list(length=None)
        atts = {a["id"]: a for a in found}
    out = []
    for d in docs:
        att = atts.get(d.get("attachment_id")) or {}
        out.append(pub({"id": d["id"], "category": d["category"], "title": d["title"], "period": d.get("period"),
                        "created_at": d["created_at"], "size": att.get("size"), "mime": att.get("mime"),
                        "min_role": d.get("min_role"), "org_id": d["org_id"],
                        "url": f"/api/v1/documents/{d['id']}/download"}))
    return out


@router.get("", response_model=list[DocumentOut])
async def list_documents(ctx: ClientCtx, svc: Svc, category: str | None = None):
    if not allowed_categories(ctx):
        raise forbidden()
    q = visible_query(ctx)
    if category:
        if category not in allowed_categories(ctx):
            raise forbidden()
        q["category"] = category
    docs = await svc.db.documents.find(q, {"_id": 0}).sort([("created_at", -1)]).to_list(length=200)
    return await present(svc, docs)


@router.get("/{document_id}/download")
async def download(document_id: str, ctx: ClientCtx, svc: Svc):
    doc = await svc.db.documents.find_one({"$and": [{"id": document_id}, visible_query(ctx)]}, {"_id": 0})
    if not doc:
        raise not_found("That document")
    att = await svc.db.attachments.find_one({"id": doc.get("attachment_id"), "org_id": ctx.org_id}, {"_id": 0})
    if not att:
        raise not_found("That document")
    await audit(svc, "document.downloaded", actor=ctx, target=document_id,
                detail={"title": doc["title"], "category": doc["category"]})
    ext = "pdf" if att["mime"] == "application/pdf" else att["mime"].split("/")[-1]
    safe = "".join(c if c.isalnum() or c in " -_" else "_" for c in doc["title"]).strip()[:80] or "document"
    return await serve(svc, att, download_name=f"{safe}.{ext}")
