"""The seven next-release features. Each one exists only for organizations whose switch is on;
for everyone else the address answers 404. In production they stay off until a real data
connection exists (build brief, section 10)."""
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..audit import audit
from ..deps import ClientCtx, Ctx, Svc, limit, org_of, require_feature
from ..errors import not_found
from ..files.router import serve
from ..integrations.ai import assistant_for
from ..integrations.billing import billing_for
from ..integrations.monitoring import monitoring_for, public_asset, public_license
from ..notifications.service import audience_query
from ..tickets.service import users_map
from ..util import new_id, now, pub

router = APIRouter(tags=["Next release"])


class AskIn(BaseModel):
    question: str = Field(min_length=3, max_length=500)


class SolvedIn(BaseModel):
    solved: bool


# ------------------------------------------------------------------ security status (13, 14)
@router.get("/security-status")
async def security_status(ctx: ClientCtx, svc: Svc):
    """Security status score and backup and update status. The data comes only from a connected
    monitoring provider; without one there is nothing to show."""
    org = await org_of(ctx, svc)
    want_score, want_backup = org["features"].get("security_score"), org["features"].get("backup_status")
    if not (want_score or want_backup):
        raise not_found("That page")
    snap = await monitoring_for(org).security_status(svc, org)
    if not snap:
        raise not_found("That page")
    out: dict = {"updated_at": snap.get("at"), "is_demo": bool(org.get("is_demo"))}
    if want_score:
        out.update({"score": snap.get("score"), "label": snap.get("label"), "action": snap.get("action"),
                    "mfa_users": snap.get("mfa_users"), "total_users": snap.get("total_users")})
    if want_backup:
        out.update({"devices_up_to_date_percent": snap.get("devices_up_to_date_percent"),
                    "last_backup_test_at": snap.get("last_backup_test_at"),
                    "last_backup_test_passed": snap.get("last_backup_test_passed")})
    return out


# ------------------------------------------------------------------ devices and licenses (19)
@router.get("/assets")
async def assets(svc: Svc, ctx: Annotated[Ctx, Depends(require_feature("assets", "assets.view"))], q: str = ""):
    """Devices, warranties and licenses, from staff records (or the sample data provider)."""
    query: dict = {"org_id": ctx.org_id}
    if ctx.scope == "locations":
        query["location_id"] = {"$in": ctx.location_ids}
    docs = await svc.db.assets.find(query, {"_id": 0}).sort([("label", 1)]).to_list(length=1000)
    users = await users_map(svc, [d.get("assigned_user_id") for d in docs])
    items = [public_asset(d, users) for d in docs]
    needle = q.strip().lower()
    if needle:
        items = [i for i in items if needle in i["label"].lower() or needle in (i.get("assigned_to") or "").lower()]
    licenses = await svc.db.licenses.find({"org_id": ctx.org_id}, {"_id": 0}).sort([("name", 1)]).to_list(length=200)
    org = await org_of(ctx, svc)
    return {"items": items, "licenses": [public_license(x) for x in licenses], "total": len(docs),
            "locations": len(org.get("locations") or []), "is_demo": bool(org.get("is_demo")),
            "counts": {h: sum(1 for i in items if i["health"] == h) for h in ("healthy", "replace_soon", "act_now")}}


# ------------------------------------------------------------------ invoices (22)
@router.get("/invoices")
async def invoices(svc: Svc, ctx: Annotated[Ctx, Depends(require_feature("invoices", "invoices.view"))]):
    org = await org_of(ctx, svc)
    items = await billing_for(org).invoices(svc, org)
    if items is None:
        raise not_found("That page")
    return {"items": items, "is_demo": bool(org.get("is_demo"))}


@router.get("/invoices/{invoice_id}/download")
async def invoice_download(invoice_id: str, svc: Svc,
                           ctx: Annotated[Ctx, Depends(require_feature("invoices", "invoices.view"))]):
    org = await org_of(ctx, svc)
    inv = await billing_for(org).invoice(svc, org, invoice_id)
    att = await svc.db.attachments.find_one({"id": (inv or {}).get("attachment_id"), "org_id": ctx.org_id},
                                            {"_id": 0}) if inv else None
    if not att:
        raise not_found("That invoice")
    await audit(svc, "document.downloaded", actor=ctx, target=invoice_id,
                detail={"title": f"Invoice {inv['number']}", "category": "invoices"})
    return await serve(svc, att, download_name=f"invoice-{inv['number']}.pdf")


# ------------------------------------------------------------------ security lessons (15)
def _lesson_query(ctx) -> dict:
    return {"published": True, **audience_query(ctx.org_id, ctx.location_ids)}


@router.get("/lessons")
async def lessons(svc: Svc, ctx: Annotated[Ctx, Depends(require_feature("lessons"))]):
    docs = await svc.db.lessons.find(_lesson_query(ctx), {"_id": 0}).sort([("due_at", 1)]).to_list(length=100)
    done = await svc.db.lesson_progress.find({"user_id": ctx.id}, {"_id": 0}).to_list(length=None)
    done_at = {d["lesson_id"]: d["completed_at"] for d in done}
    items = [pub({"id": d["id"], "title": d["title"], "summary": d.get("summary"), "minutes": d.get("minutes"),
                  "steps": d.get("steps") or [], "due_at": d.get("due_at"),
                  "completed_at": done_at.get(d["id"])}) for d in docs]
    return {"items": items, "due": sum(1 for i in items if not i["completed_at"])}


@router.post("/lessons/{lesson_id}/complete")
async def complete_lesson(lesson_id: str, svc: Svc, ctx: Annotated[Ctx, Depends(require_feature("lessons"))]):
    lesson = await svc.db.lessons.find_one({"$and": [{"id": lesson_id}, _lesson_query(ctx)]}, {"_id": 0, "id": 1})
    if not lesson:
        raise not_found("That lesson")
    await svc.db.lesson_progress.update_one(
        {"lesson_id": lesson_id, "user_id": ctx.id},
        {"$setOnInsert": {"id": new_id(), "lesson_id": lesson_id, "user_id": ctx.id, "org_id": ctx.org_id,
                          "completed_at": now()}}, upsert=True)
    return {"detail": "Lesson completed. Well done."}


@router.get("/lessons/progress")
async def lesson_progress(svc: Svc, ctx: Annotated[Ctx, Depends(require_feature("lessons", "lessons.progress"))]):
    """Managers see how many people in their organization completed each lesson."""
    docs = await svc.db.lessons.find(_lesson_query(ctx), {"_id": 0}).sort([("due_at", 1)]).to_list(length=100)
    members = await svc.db.users.count_documents({"org_id": ctx.org_id, "kind": "client", "status": "active"})
    done = await svc.db.lesson_progress.find({"org_id": ctx.org_id}, {"_id": 0, "lesson_id": 1}).to_list(length=None)
    counts: dict = {}
    for d in done:
        counts[d["lesson_id"]] = counts.get(d["lesson_id"], 0) + 1
    return {"items": [pub({"id": d["id"], "title": d["title"], "due_at": d.get("due_at"),
                           "completed": counts.get(d["id"], 0), "people": members}) for d in docs]}


# ------------------------------------------------------------------ roadmap and budget (20)
@router.get("/roadmap")
async def roadmap(svc: Svc, ctx: Annotated[Ctx, Depends(require_feature("roadmap", "roadmap.view"))]):
    docs = await svc.db.roadmap_items.find({"org_id": ctx.org_id}, {"_id": 0}) \
        .sort([("quarter", 1), ("order", 1)]).to_list(length=200)
    quarters: dict = {}
    for d in docs:
        quarters.setdefault(d["quarter"], []).append(pub({
            "id": d["id"], "title": d["title"], "description": d.get("description"),
            "estimated_cost": d.get("estimated_cost"), "status": d.get("status") or "planned"}))
    org = await org_of(ctx, svc)
    return {"quarters": [{"quarter": q, "items": items,
                          "total": sum(i["estimated_cost"] or 0 for i in items)} for q, items in quarters.items()],
            "is_demo": bool(org.get("is_demo"))}


# ------------------------------------------------------------------ assistant (24)
@router.post("/assistant/ask")
async def ask(body: AskIn, svc: Svc, ctx: Annotated[Ctx, Depends(require_feature("assistant"))]):
    """Instant answers from the knowledge base. Search only: no language model is used."""
    await limit(svc, "ask:" + ctx.id, 60, 3600)
    org = await org_of(ctx, svc)
    result = await assistant_for(org).answer(svc, org, body.question)
    convo = {"id": new_id(), "org_id": ctx.org_id, "user_id": ctx.id, "question": body.question.strip(),
             "article_id": (result["answer"] or {}).get("id"), "solved": None, "created_at": now()}
    await svc.db.ai_conversations.insert_one(dict(convo))
    return {"conversation_id": convo["id"], **result}


@router.post("/assistant/{conversation_id}/feedback")
async def assistant_feedback(conversation_id: str, body: SolvedIn, svc: Svc,
                             ctx: Annotated[Ctx, Depends(require_feature("assistant"))]):
    result = await svc.db.ai_conversations.update_one({"id": conversation_id, "user_id": ctx.id},
                                                      {"$set": {"solved": body.solved}})
    if result.matched_count != 1:
        raise not_found("That answer")
    return {"detail": "Thank you."}
