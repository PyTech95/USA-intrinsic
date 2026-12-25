"""Security center: advisories, "Report a suspicious email", and the caller identity check."""
from datetime import timedelta

from fastapi import APIRouter
from pydantic import BaseModel, Field

from ..audit import audit
from ..deps import ClientCtx, Svc, limit, org_of
from ..errors import ApiError, not_found
from ..models import AdvisoryOut
from ..publishing import client_view, visible_query
from ..tickets import service as tickets
from ..util import new_id, now, pub

router = APIRouter(tags=["Security"])

GOOD_CATCH = "Good catch. Do not reply or open attachments. We will tell you what we find."
CALL_NOW = "You entered your password. Please call the service desk now so we can protect your account."


class SecurityReportIn(BaseModel):
    sender: str = Field(default="", max_length=200)
    subject: str = Field(default="", max_length=300)
    clicked_link: bool = False
    entered_password: bool = False
    attachment_ids: list[str] = Field(default=[], max_length=5)
    notes: str = Field(default="", max_length=2000)


class AnswerIn(BaseModel):
    confirm: bool


async def _advisories(svc, ctx, extra: dict | None = None) -> list[dict]:
    q = {"$and": [visible_query(ctx.org_id, ctx.location_ids), extra or {}]}
    docs = await svc.db.advisories.find(q, {"_id": 0}).sort([("publish_at", -1)]).to_list(length=50)
    ids = [d["id"] for d in docs]
    if not ids:
        return []
    mine = await svc.db.advisory_reads.find({"advisory_id": {"$in": ids}, "user_id": ctx.id},
                                            {"_id": 0, "advisory_id": 1}).to_list(length=None)
    read = {m["advisory_id"] for m in mine}
    counts: dict = {}
    members: list[dict] = []
    if ctx.can("advisory.read_counts"):
        # Managers see how many people in their organization have read each advisory.
        members = await svc.db.users.find({"org_id": ctx.org_id, "kind": "client", "status": "active"},
                                          {"_id": 0, "id": 1, "location_ids": 1}).to_list(length=None)
        reads = await svc.db.advisory_reads.find(
            {"advisory_id": {"$in": ids}, "user_id": {"$in": [m["id"] for m in members]}},
            {"_id": 0, "advisory_id": 1}).to_list(length=None)
        for r in reads:
            counts[r["advisory_id"]] = counts.get(r["advisory_id"], 0) + 1
    out = []
    for d in docs:
        item = {**client_view(d), "read": d["id"] in read}
        if members:
            aud = d.get("audience") or {"all": True}
            locs = set(aud.get("location_ids") or [])
            whole_org = aud.get("all") or ctx.org_id in (aud.get("org_ids") or [])
            item["audience_count"] = sum(1 for m in members
                                         if whole_org or locs & set(m.get("location_ids") or []))
            item["read_count"] = counts.get(d["id"], 0)
        out.append(pub(item))
    return out


@router.get("/advisories", response_model=list[AdvisoryOut])
async def list_advisories(ctx: ClientCtx, svc: Svc):
    return await _advisories(svc, ctx)


@router.get("/advisories/{advisory_id}", response_model=AdvisoryOut)
async def read_advisory(advisory_id: str, ctx: ClientCtx, svc: Svc):
    """Opening an advisory records that this user has read it."""
    docs = await _advisories(svc, ctx, {"id": advisory_id})
    if not docs:
        raise not_found("That advisory")
    await svc.db.advisory_reads.update_one(
        {"advisory_id": advisory_id, "user_id": ctx.id},
        {"$setOnInsert": {"id": new_id(), "advisory_id": advisory_id, "user_id": ctx.id, "org_id": ctx.org_id,
                          "read_at": now()}}, upsert=True)
    return {**docs[0], "read": True}


@router.post("/security-reports", status_code=201)
async def report_suspicious_email(body: SecurityReportIn, ctx: ClientCtx, svc: Svc):
    """Report a suspicious email. If the user entered their password the request is urgent and
    the answer tells them to call the service desk now."""
    await limit(svc, "ticket:" + ctx.id, 20, 3600)
    org = await org_of(ctx, svc)
    yes_no = {True: "Yes", False: "No"}
    description = "\n".join([
        f"From: {body.sender or 'not given'}", f"Subject: {body.subject or 'not given'}",
        f"Clicked a link: {yes_no[body.clicked_link]}", f"Entered a password: {yes_no[body.entered_password]}",
        *([f"Notes: {body.notes}"] if body.notes else [])])
    label = body.subject.strip() or body.sender.strip() or "no subject given"
    ticket = await tickets.create_ticket(
        svc, org=org, requester=ctx.user, category="security", subject=f"Suspicious email: {label}"[:160],
        description=description, urgent=body.entered_password, attachment_ids=body.attachment_ids,
        source="portal" if ctx.via_cookie else "app",
        details={"sender": body.sender, "subject": body.subject, "clicked_link": body.clicked_link,
                 "entered_password": body.entered_password, "notes": body.notes})
    return {"ticket": await tickets.present_detail(svc, ctx, ticket), "urgent": body.entered_password,
            "call_now": body.entered_password, "message": GOOD_CATCH,
            "call_message": CALL_NOW if body.entered_password else None}


# ----------------------------------------------------------- caller identity check
async def pending_verifications(svc, user_id: str) -> list[dict]:
    docs = await svc.db.verifications.find({"user_id": user_id, "status": "waiting",
                                            "expires_at": {"$gt": now()}}, {"_id": 0}) \
        .sort([("created_at", -1)]).to_list(length=5)
    staff = await tickets.users_map(svc, [d["requested_by"] for d in docs])
    from ..util import display_name
    return [pub({"id": d["id"], "created_at": d["created_at"], "expires_at": d["expires_at"],
                 "requested_by": display_name((staff.get(d["requested_by"]) or {}).get("name", "")),
                 "ticket_number": d.get("ticket_number")}) for d in docs]


async def start_verification(svc, staff_ctx, user: dict, ticket: dict | None = None) -> dict:
    """Staff ask a client user to confirm, on their own phone, that they are the person on the call."""
    from ..notifications.service import notify
    t = now()
    await svc.db.verifications.update_many({"user_id": user["id"], "status": "waiting"},
                                           {"$set": {"status": "expired", "updated_at": t}})
    doc = {"id": new_id(), "user_id": user["id"], "org_id": user["org_id"], "requested_by": staff_ctx.id,
           "ticket_id": ticket["id"] if ticket else None, "ticket_number": ticket["number"] if ticket else None,
           "status": "waiting", "expires_at": t + timedelta(minutes=5), "responded_at": None,
           "created_at": t, "updated_at": t}
    await svc.db.verifications.insert_one(dict(doc))
    await notify(svc, "verification.requested", [user["id"]], title="Is this really you?",
                 body="The service desk is on a call and asks you to confirm it is you.",
                 link=f"/security/verify/{doc['id']}", urgent=True,
                 push_body="The service desk asks you to confirm it is you. Open the app.")
    await svc.hub.to_users([user["id"]], {"type": "verification.requested", "id": doc["id"]})
    await audit(svc, "identity.check_requested", actor=staff_ctx, org_id=user["org_id"], target=user["id"])
    return doc


@router.get("/verifications")
async def my_verifications(ctx: ClientCtx, svc: Svc):
    return {"items": await pending_verifications(svc, ctx.id)}


@router.post("/verifications/{verification_id}/answer")
async def answer_verification(verification_id: str, body: AnswerIn, ctx: ClientCtx, svc: Svc):
    """Confirm (after Face ID in the app) or say "This is not me"."""
    t = now()
    status = "confirmed" if body.confirm else "denied"
    result = await svc.db.verifications.update_one(
        {"id": verification_id, "user_id": ctx.id, "status": "waiting", "expires_at": {"$gt": t}},
        {"$set": {"status": status, "responded_at": t, "updated_at": t,
                  "device": (ctx.session.get("device") or {}).get("name") or ""}})
    if result.modified_count != 1:
        raise ApiError(409, "This check has expired. Ask the service desk to send a new one.", "check_expired")
    doc = await svc.db.verifications.find_one({"id": verification_id}, {"_id": 0})
    await audit(svc, "identity.check_answered", actor=ctx, target=verification_id, detail={"answer": status})
    await svc.hub.to_users([doc["requested_by"]], {"type": "verification.answered", "id": verification_id,
                                                   "status": status})
    return {"status": status,
            "detail": "Thank you. The service desk can see that it is you." if body.confirm
            else "Thank you. We told the service desk that this was not you."}
