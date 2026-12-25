"""The signed-in user: profile, notification settings, push token, home screen, account deletion."""
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from ..audit import audit
from ..config import COMPANY_NAME
from ..deps import ClientCtx, CtxDep, Svc, org_of
from ..errors import ApiError
from ..integrations.monitoring import monitoring_for
from ..models import OPEN_STATUSES, HomeOut, Line, MeOut, Message
from ..notifications.service import PREF_GROUPS, notify, prefs_of, staff_ids
from ..permissions import SENIOR_STAFF_ROLES, caps_for
from ..publishing import client_view, visible_query
from ..security.router import pending_verifications
from ..tickets import service as tickets
from ..util import new_id, now, pub
from ..views import public_approval, public_org, public_user

router = APIRouter(tags=["Me"])

DEFAULT_APP_SETTINGS = {
    "support_phone": "", "support_phone_label": "Call us", "support_hours_label": "", "auto_close_days": 5,
    "retention": {"attachments_months": 24, "audit_months": 24},
    "security_reply_template": "Thank you for reporting this email. We checked it and here is what we found:",
    "invitation_note": "",
    # General advice shown on the News screen, one per week. Staff can change the list in the settings.
    "security_tips": [
        "Check the sender's full email address before you click a link or open an attachment.",
        "Never share a sign-in code with anyone, not even a colleague.",
        "If an email asks for a payment or new bank details, confirm it by phone with a number you already know.",
        "Lock your screen when you leave your desk, even for a minute.",
        "Use a different password for every account. A password manager remembers them for you.",
        "Install updates when your computer asks. Updates close known security gaps.",
        "Be careful on public Wi-Fi. Ask the service desk how to connect safely before you travel.",
        "Not sure about an email? Do not click and do not reply. Report it here and we check it for you.",
    ],
}


async def app_settings(svc) -> dict:
    doc = await svc.db.settings.find_one({"key": "app"}, {"_id": 0}) or {}
    return {**DEFAULT_APP_SETTINGS, **{k: v for k, v in doc.items() if k != "key"}}


@router.get("/security-tip", tags=["Security"])
async def security_tip(ctx: ClientCtx, svc: Svc):
    """One short security tip per week, taken in turn from the list in the settings."""
    tips = [t for t in (await app_settings(svc))["security_tips"] if t.strip()]
    return {"tip": tips[now().isocalendar().week % len(tips)] if tips else None}


class ProfileIn(BaseModel):
    name: Line | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    notification_prefs: dict[str, bool] | None = None


class PushTokenIn(BaseModel):
    token: str = Field(min_length=10, max_length=200, pattern=r"^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$")
    platform: Literal["ios", "android"]


@router.get("/me", response_model=MeOut)
async def me(ctx: CtxDep, svc: Svc):
    org = await org_of(ctx, svc) if ctx.org_id else None
    settings = await app_settings(svc)
    unread = await svc.db.notifications.count_documents({"user_id": ctx.id, "read_at": None})
    waiting = await svc.db.approvals.count_documents({"approver_ids": ctx.id, "status": "waiting"}) \
        if ctx.org_id else 0
    return {
        "user": public_user(ctx.user, org["name"] if org else None), "org": public_org(org) if org else None,
        "support": {"phone": settings["support_phone"] or None, "phone_label": settings["support_phone_label"],
                    "hours_label": settings["support_hours_label"] or None},
        "caps": caps_for(ctx.kind, ctx.role), "notification_prefs": prefs_of(ctx.user),
        "unread_notifications": unread, "approvals_waiting": waiting, "company_name": COMPANY_NAME,
        "demo_mode": svc.settings.demo_mode,
    }


@router.patch("/me", response_model=MeOut)
async def update_me(body: ProfileIn, ctx: CtxDep, svc: Svc):
    upd: dict = {"updated_at": now()}
    if body.name is not None:
        upd["name"] = body.name
    if body.phone is not None:
        upd["phone"] = body.phone.strip() or None
    if body.notification_prefs is not None:
        # Each type can be switched on or off. Urgent security advisories always arrive.
        upd["notification_prefs"] = {**prefs_of(ctx.user),
                                     **{k: bool(v) for k, v in body.notification_prefs.items() if k in PREF_GROUPS}}
    await svc.db.users.update_one({"id": ctx.id}, {"$set": upd})
    ctx.user.update(upd)
    return await me(ctx, svc)


@router.post("/me/push-token", response_model=Message)
async def save_push_token(body: PushTokenIn, ctx: CtxDep, svc: Svc):
    await svc.db.push_tokens.update_one(
        {"expo_token": body.token},
        {"$set": {"user_id": ctx.id, "session_id": ctx.session["id"], "platform": body.platform,
                  "updated_at": now()},
         "$setOnInsert": {"id": new_id(), "expo_token": body.token, "created_at": now()}}, upsert=True)
    return {"detail": "Notifications are on for this device."}


@router.delete("/me/push-token", response_model=Message)
async def delete_push_token(ctx: CtxDep, svc: Svc):
    await svc.db.push_tokens.delete_many({"session_id": ctx.session["id"]})
    return {"detail": "Notifications are off for this device."}


@router.post("/me/deletion-request", response_model=Message)
async def request_account_deletion(ctx: CtxDep, svc: Svc):
    """Start account deletion from inside the app (both app stores require this path)."""
    if ctx.user.get("deletion_requested_at"):
        raise ApiError(409, "We already have your request. We will confirm by email when it is done.",
                       "already_requested")
    t = now()
    await svc.db.users.update_one({"id": ctx.id}, {"$set": {"deletion_requested_at": t}})
    await svc.db.deletion_requests.insert_one({"id": new_id(), "user_id": ctx.id, "org_id": ctx.org_id,
                                               "status": "waiting", "created_at": t})
    await audit(svc, "account.deletion_requested", actor=ctx)
    await notify(svc, "staff.message.new", await staff_ids(svc, roles=SENIOR_STAFF_ROLES),
                 title="Account deletion requested", body="A user asked for their account to be deleted.",
                 link="/staff/users?deletion=1")
    return {"detail": f"We have your request. {COMPANY_NAME} will delete your account and confirm by email."}


@router.get("/me/home", response_model=HomeOut)
async def home(ctx: ClientCtx, svc: Svc):
    """Everything the first screen needs, in one call."""
    org = await org_of(ctx, svc)
    waiting = await svc.db.approvals.find({"org_id": ctx.org_id, "approver_ids": ctx.id, "status": "waiting"},
                                          {"_id": 0}).sort([("created_at", -1)]).to_list(length=20)
    open_statuses = [*OPEN_STATUSES, "resolved"]
    mine = {"org_id": ctx.org_id, "requester_id": ctx.id, "status": {"$in": open_statuses}}
    # "My requests" are the person's own. What waits for their yes or no is in "approvals_waiting", with the
    # number of its request, and is not counted or listed a second time here.
    docs = await svc.db.tickets.find(mine, {"_id": 0}).sort([("created_at", -1)]).to_list(length=8)
    open_count = await svc.db.tickets.count_documents(mine)
    users = await tickets.users_map(svc, [a["requested_by"] for a in waiting])
    asked_ids = [a["ticket_id"] for a in waiting if a.get("ticket_id")]
    asked = await svc.db.tickets.find({"org_id": ctx.org_id, "id": {"$in": asked_ids}},
                                      {"_id": 0, "id": 1, "number": 1}).to_list(length=50) if asked_ids else []
    numbers = {d["id"]: d["number"] for d in asked}
    vis = visible_query(ctx.org_id, ctx.location_ids)
    t = now()
    notice = await svc.db.notices.find(
        {"$and": [vis, {"$or": [{"ends_at": None}, {"ends_at": {"$gte": t}}]}]}, {"_id": 0}) \
        .sort([("publish_at", -1)]).limit(1).to_list(length=1)
    advisories = await svc.db.advisories.find(vis, {"_id": 0}).sort([("publish_at", -1)]).to_list(length=20)
    read = await svc.db.advisory_reads.find({"user_id": ctx.id, "advisory_id": {"$in": [a["id"] for a in advisories]}},
                                            {"_id": 0, "advisory_id": 1}).to_list(length=None) if advisories else []
    read_ids = {r["advisory_id"] for r in read}
    unread = [a for a in advisories if a["id"] not in read_ids]
    latest = (unread or advisories or [None])[0]
    security = None
    if org["features"].get("security_score"):
        snap = await monitoring_for(org).security_status(svc, org)
        if snap:
            security = {"score": snap.get("score"), "label": snap.get("label"), "updated_at": snap.get("at")}
    return {
        "open_requests": await tickets.present_list(svc, ctx, docs[:8]), "open_count": open_count,
        "approvals_waiting": [public_approval(a, viewer=ctx, users=users, ticket_number=numbers.get(a.get("ticket_id")))
                              for a in waiting],
        "notice": pub(client_view(notice[0])) if notice else None,
        "advisory": pub({**client_view(latest), "read": latest["id"] in read_ids}) if latest else None,
        "security": security, "unread_advisories": len(unread),
        "verifications": await pending_verifications(svc, ctx.id),
    }


@router.get("/org")
async def my_org(ctx: ClientCtx, svc: Svc):
    return public_org(await org_of(ctx, svc))
