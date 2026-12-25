"""Staff console (/staff in the web app): the queue, requests, organizations and users.

For Intrinsic Technology Group staff only. Staff accounts always sign in with the authenticator app.
"""
import base64
import json
import re
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..audit import audit
from ..auth.service import revoke_all
from ..deps import Ctx, StaffCtx, Svc, require
from ..errors import ApiError, forbidden, not_found
from ..me.router import app_settings
from ..models import (
    OPEN_STATUSES,
    Category,
    ClientRole,
    Email,
    Line,
    Message,
    Page,
    StaffRole,
    TicketDetailOut,
    TicketOut,
    TicketStatus,
    UserOut,
)
from ..notifications.service import notify
from ..permissions import DEFAULT_FEATURES
from ..security.router import start_verification
from ..tickets import service as tickets
from ..users import service as users
from ..util import iso, new_id, now, page, parse_iso, pub
from ..views import public_user, staff_org

router = APIRouter(prefix="/staff", tags=["Staff console"])
Worker = Annotated[Ctx, Depends(require("staff.tickets"))]
OrgReader = Annotated[Ctx, Depends(require("staff.orgs.read"))]
OrgEditor = Annotated[Ctx, Depends(require("staff.users.manage"))]
Admin = Annotated[Ctx, Depends(require("staff.admin"))]


# ------------------------------------------------------------------------------- queue
class StaffTicketIn(BaseModel):
    org_id: str
    requester_id: str
    category: Category = "other"
    subject: Line | None = Field(default=None, max_length=160)
    description: str = Field(min_length=3, max_length=5000)
    urgent: bool = False
    location_id: str | None = None


class TicketPatch(BaseModel):
    status: TicketStatus | None = None
    note: str | None = Field(default=None, max_length=200)     # short line the client sees on the timeline
    assignee_id: str | None = None
    unassign: bool = False
    urgent: bool | None = None
    priority: Literal["low", "normal", "high"] | None = None
    category: Category | None = None


class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


class MergeIn(BaseModel):
    into_id: str


@router.get("/queue", response_model=Page[TicketOut])
async def queue(ctx: Worker, svc: Svc, status: str = "open", urgent: bool | None = None,
                org_id: str | None = None, assignee: str | None = None, category: str | None = None,
                q: str = "", limit: int = 50, cursor: str | None = None):
    """All requests, urgent ones first. Requests that still wait for a client's approval are
    left out of the open queue: nobody should start work on them."""
    query: dict = {}
    if status == "open":
        query["status"] = {"$in": list(OPEN_STATUSES)}
        query["approval_status"] = {"$ne": "waiting"}
    elif status == "waiting_approval":
        query["approval_status"] = "waiting"
    elif status != "all":
        query["status"] = status
    if urgent is not None:
        query["urgent"] = urgent
    if org_id:
        query["org_id"] = org_id
    if assignee == "me":
        query["assignee_id"] = ctx.id
    elif assignee == "none":
        query["assignee_id"] = None
    elif assignee:
        query["assignee_id"] = assignee
    if category:
        query["category"] = category
    needle = q.strip().lstrip("#")
    if needle.isdigit():
        query["number"] = int(needle)
    elif needle:
        query["subject"] = {"$regex": re.escape(needle), "$options": "i"}
    limit = max(1, min(limit, 200))
    if cursor:
        try:
            u, raw_ts, id_ = json.loads(base64.urlsafe_b64decode(cursor.encode()))
            ts = parse_iso(raw_ts)
        except Exception as exc:  # noqa: BLE001
            raise ApiError(400, "That page link is not valid.", "bad_cursor") from exc
        after = {"$or": [{"urgent": {"$lt": bool(u)}}, {"urgent": bool(u), "created_at": {"$lt": ts}},
                         {"urgent": bool(u), "created_at": ts, "id": {"$lt": id_}}]}
        query = {"$and": [query, after]}
    docs = await svc.db.tickets.find(query, {"_id": 0}) \
        .sort([("urgent", -1), ("created_at", -1), ("id", -1)]).limit(limit + 1).to_list(length=limit + 1)
    nxt = None
    if len(docs) > limit:
        docs = docs[:limit]
        last = docs[-1]
        nxt = base64.urlsafe_b64encode(json.dumps([bool(last["urgent"]), iso(last["created_at"]),
                                                   last["id"]]).encode()).decode()
    return page(await tickets.present_list(svc, ctx, docs), nxt)


@router.get("/queue/counts")
async def queue_counts(ctx: Worker, svc: Svc):
    base = {"status": {"$in": list(OPEN_STATUSES)}, "approval_status": {"$ne": "waiting"}}
    return {
        "open": await svc.db.tickets.count_documents(base),
        "urgent": await svc.db.tickets.count_documents({**base, "urgent": True}),
        "unassigned": await svc.db.tickets.count_documents({**base, "assignee_id": None}),
        "mine": await svc.db.tickets.count_documents({**base, "assignee_id": ctx.id}),
        "security": await svc.db.tickets.count_documents({**base, "category": "security"}),
        "waiting_approval": await svc.db.tickets.count_documents({"approval_status": "waiting"}),
    }


@router.get("/inbox", response_model=list[TicketOut])
async def inbox(ctx: Worker, svc: Svc):
    """Conversations with client messages this staff member has not read yet."""
    unread = await svc.db.messages.find({"sender_kind": "client", "read_by": {"$ne": ctx.id}},
                                        {"_id": 0, "ticket_id": 1}).sort([("created_at", -1)]).to_list(length=500)
    ids = list(dict.fromkeys(m["ticket_id"] for m in unread))[:100]
    if not ids:
        return []
    docs = await svc.db.tickets.find({"id": {"$in": ids}, "$or": [{"assignee_id": ctx.id}, {"assignee_id": None}]},
                                     {"_id": 0}).sort([("last_message_at", -1)]).to_list(length=100)
    return await tickets.present_list(svc, ctx, docs)


@router.get("/team")
async def team(ctx: StaffCtx, svc: Svc):
    docs = await svc.db.users.find({"kind": "staff", "status": "active"}, {"_id": 0}).sort([("name", 1)]) \
        .to_list(length=500)
    return {"items": [{"id": d["id"], "name": d["name"], "role": d["role"]} for d in docs]}


@router.post("/tickets", response_model=TicketDetailOut, status_code=201)
async def create_for_client(body: StaffTicketIn, ctx: Worker, svc: Svc):
    """Enter a request for a client, for example after a phone call."""
    org = await svc.db.organizations.find_one({"id": body.org_id}, {"_id": 0})
    requester = await svc.db.users.find_one({"id": body.requester_id, "org_id": body.org_id, "kind": "client"},
                                            {"_id": 0}) if org else None
    if not org or not requester:
        raise ApiError(400, "Choose an organization and one of its users.", "bad_requester")
    ticket = await tickets.create_ticket(
        svc, org=org, requester=requester, category=body.category, subject=body.subject,
        description=body.description, urgent=body.urgent, location_id=body.location_id, source="staff",
        actor_id=ctx.id)
    return await tickets.present_detail(svc, ctx, ticket)


@router.patch("/tickets/{ticket_id}", response_model=TicketDetailOut)
async def work_ticket(ticket_id: str, body: TicketPatch, ctx: Worker, svc: Svc):
    """Assign, change the status (with an optional short line for the client), set urgency."""
    ticket = await tickets.get_visible(svc, ctx, ticket_id)
    if ticket.get("approval_status") == "waiting" and (body.status or body.assignee_id):
        raise ApiError(409, "This request waits for the client's approval. Work starts after a yes.",
                       "waiting_for_approval")
    simple = {k: v for k, v in {"urgent": body.urgent, "priority": body.priority,
                                "category": body.category}.items() if v is not None}
    if simple:
        simple["updated_at"] = now()
        await svc.db.tickets.update_one({"id": ticket_id}, {"$set": simple})
        ticket.update(simple)
        await svc.hub.to_staff({"type": "queue.changed", "ticket_id": ticket_id, "number": ticket["number"],
                                "urgent": ticket["urgent"], "reason": "edited"})
    if body.unassign:
        ticket = await tickets.assign(svc, ticket, None, ctx)
    elif body.assignee_id and body.assignee_id != ticket.get("assignee_id"):
        ticket = await tickets.assign(svc, ticket, body.assignee_id, ctx)
    if body.status and (body.status != ticket["status"] or body.note is not None):
        ticket = await tickets.set_status(svc, ticket, body.status, actor=ctx, note=body.note)
    elif body.note is not None:
        ticket = await tickets.set_status(svc, ticket, ticket["status"], actor=ctx, note=body.note)
    return await tickets.present_detail(svc, ctx, ticket)


@router.post("/tickets/{ticket_id}/assign-me", response_model=TicketDetailOut)
async def assign_me(ticket_id: str, ctx: Worker, svc: Svc):
    ticket = await tickets.get_visible(svc, ctx, ticket_id)
    if ticket.get("approval_status") == "waiting":
        raise ApiError(409, "This request waits for the client's approval. Work starts after a yes.",
                       "waiting_for_approval")
    return await tickets.present_detail(svc, ctx, await tickets.assign(svc, ticket, ctx.id, ctx))


@router.post("/tickets/{ticket_id}/notes", response_model=TicketDetailOut)
async def internal_note(ticket_id: str, body: NoteIn, ctx: Worker, svc: Svc):
    """An internal note. Only staff can read it; it is never sent to a client."""
    ticket = await tickets.get_visible(svc, ctx, ticket_id)
    await tickets.add_event(svc, ticket, "note", actor_id=ctx.id, text=body.text.strip(), visibility="staff")
    await svc.hub.to_ticket(ticket, {"type": "ticket.note", "ticket_id": ticket_id}, staff_only=True)
    return await tickets.present_detail(svc, ctx, ticket)


@router.post("/tickets/{ticket_id}/merge", response_model=TicketDetailOut)
async def merge_duplicate(ticket_id: str, body: MergeIn, ctx: Worker, svc: Svc):
    """Combine a duplicate into another request of the same organization."""
    dup = await tickets.get_visible(svc, ctx, ticket_id)
    main = await tickets.get_visible(svc, ctx, body.into_id)
    if dup["id"] == main["id"] or dup["org_id"] != main["org_id"]:
        raise ApiError(400, "Choose another request of the same organization.", "bad_merge")
    if dup.get("merged_into_id"):
        raise ApiError(409, "This request was already combined.", "already_merged")
    await svc.db.messages.update_many({"ticket_id": dup["id"]}, {"$set": {"ticket_id": main["id"]}})
    await svc.db.attachments.update_many({"ticket_id": dup["id"]}, {"$set": {"ticket_id": main["id"]}})
    if dup.get("attachment_ids"):
        await svc.db.tickets.update_one({"id": main["id"]},
                                        {"$addToSet": {"attachment_ids": {"$each": dup["attachment_ids"]}}})
    await svc.db.tickets.update_one({"id": dup["id"]}, {"$set": {"merged_into_id": main["id"],
                                                                 "merged_into_number": main["number"]}})
    dup.update({"merged_into_id": main["id"], "merged_into_number": main["number"]})
    await tickets.set_status(svc, dup, "cancelled", actor=ctx, quiet=True,
                             note=f"Combined with request #{main['number']}")
    await tickets.add_event(svc, main, "note", actor_id=ctx.id, visibility="client",
                            text=f"Request #{dup['number']} was combined with this request.")
    await notify(svc, "ticket.updated", [dup["requester_id"]],
                 title=f"Your request #{dup['number']} was combined with #{main['number']}",
                 body="We are working on both as one request.", link=f"/requests/{main['id']}",
                 push_body=f"Update on your request #{dup['number']}")
    await audit(svc, "ticket.merged", actor=ctx, org_id=main["org_id"], target=dup["id"],
                detail={"into": main["id"], "number": dup["number"], "into_number": main["number"]})
    main = await tickets.get_visible(svc, ctx, main["id"])
    return await tickets.present_detail(svc, ctx, main)


@router.post("/users/{user_id}/verify-identity")
async def verify_identity(user_id: str, ctx: Worker, svc: Svc, ticket_id: str | None = None):
    """Caller identity check: ask the client to confirm on their own phone that it is them."""
    user = await svc.db.users.find_one({"id": user_id, "kind": "client", "status": "active"}, {"_id": 0})
    if not user:
        raise not_found("That user")
    org = await svc.db.organizations.find_one({"id": user["org_id"]}, {"_id": 0})
    if not {**DEFAULT_FEATURES, **(org.get("features") or {})}.get("caller_verification"):
        raise ApiError(409, "The identity check is switched off for this organization.", "feature_off")
    ticket = await tickets.get_visible(svc, ctx, ticket_id) if ticket_id else None
    doc = await start_verification(svc, ctx, user, ticket)
    return pub({"id": doc["id"], "status": doc["status"], "expires_at": doc["expires_at"]})


@router.get("/verifications/{verification_id}")
async def verification_status(verification_id: str, ctx: Worker, svc: Svc):
    doc = await svc.db.verifications.find_one({"id": verification_id}, {"_id": 0})
    if not doc:
        raise not_found("That check")
    status = doc["status"]
    if status == "waiting" and doc["expires_at"] <= now():
        status = "expired"
    return pub({"id": doc["id"], "status": status, "responded_at": doc.get("responded_at"),
                "expires_at": doc["expires_at"], "device": doc.get("device")})


# ------------------------------------------------------------------------------- organizations
class LocationIn(BaseModel):
    id: str | None = None
    name: Line = Field(min_length=1, max_length=120)
    address: str | None = Field(default=None, max_length=300)
    phone: str | None = Field(default=None, max_length=40)


class OrgIn(BaseModel):
    name: Line = Field(min_length=2, max_length=160)
    time_zone: str = "America/New_York"
    locations: list[LocationIn] = Field(default=[], max_length=200)
    allowed_email_domains: list[str] = Field(default=[], max_length=20)
    entra_tenant_ids: list[str] = Field(default=[], max_length=10)
    require_second_factor: bool = True
    account_manager_id: str | None = None
    approver_ids: list[str] = Field(default=[], max_length=20)


class OrgPatch(BaseModel):
    name: Line | None = Field(default=None, min_length=2, max_length=160)
    time_zone: str | None = None
    locations: list[LocationIn] | None = None
    allowed_email_domains: list[str] | None = None
    entra_tenant_ids: list[str] | None = None
    require_second_factor: bool | None = None
    account_manager_id: str | None = None
    approver_ids: list[str] | None = None
    status: Literal["active", "disabled"] | None = None


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "organization"


def _clean_org_fields(data: dict) -> dict:
    if data.get("time_zone"):
        from zoneinfo import ZoneInfo
        try:
            ZoneInfo(data["time_zone"])
        except Exception as exc:  # noqa: BLE001
            raise ApiError(400, "That time zone is not valid.", "bad_time_zone") from exc
    if data.get("locations") is not None:
        data["locations"] = [{"id": x.get("id") or new_id(), "name": x["name"], "address": x.get("address"),
                              "phone": x.get("phone")} for x in data["locations"]]
    if data.get("allowed_email_domains") is not None:
        data["allowed_email_domains"] = sorted({d.strip().lower().lstrip("@") for d in data["allowed_email_domains"]
                                                if d.strip()})
    if data.get("entra_tenant_ids") is not None:
        data["entra_tenant_ids"] = sorted({t.strip().lower() for t in data["entra_tenant_ids"] if t.strip()})
    return data


@router.get("/orgs")
async def list_orgs(ctx: OrgReader, svc: Svc):
    docs = await svc.db.organizations.find({}, {"_id": 0}).sort([("name", 1)]).to_list(length=2000)
    counts: dict = {}
    for u in await svc.db.users.find({"kind": "client", "deleted_at": None}, {"_id": 0, "org_id": 1}) \
            .to_list(length=None):
        counts[u["org_id"]] = counts.get(u["org_id"], 0) + 1
    return {"items": [{**staff_org(d), "users": counts.get(d["id"], 0)} for d in docs]}


@router.get("/orgs/{org_id}")
async def get_org(org_id: str, ctx: OrgReader, svc: Svc):
    org = await svc.db.organizations.find_one({"id": org_id}, {"_id": 0})
    if not org:
        raise not_found("That organization")
    return {**staff_org(org), "approver_ids": org.get("approver_ids") or []}


@router.post("/orgs", status_code=201)
async def create_org(body: OrgIn, ctx: Admin, svc: Svc):
    data = _clean_org_fields(body.model_dump())
    slug, n = _slug(body.name), 1
    base = slug
    while await svc.db.organizations.find_one({"slug": slug}, {"_id": 0, "id": 1}):
        n += 1
        slug = f"{base}-{n}"
    t = now()
    org = {"id": new_id(), "slug": slug, "status": "active", "features": dict(DEFAULT_FEATURES), "is_demo": False,
           "integrations": {}, "created_at": t, "updated_at": t, **data}
    await svc.db.organizations.insert_one(dict(org))
    await audit(svc, "org.created", actor=ctx, org_id=org["id"], target=org["id"], detail={"name": org["name"]})
    return staff_org(org)


@router.patch("/orgs/{org_id}")
async def update_org(org_id: str, body: OrgPatch, ctx: OrgEditor, svc: Svc):
    org = await svc.db.organizations.find_one({"id": org_id}, {"_id": 0})
    if not org:
        raise not_found("That organization")
    data = _clean_org_fields(body.model_dump(exclude_unset=True))
    if "status" in data and not ctx.can("staff.admin"):
        raise forbidden()
    if not data:
        return staff_org(org)
    data["updated_at"] = now()
    await svc.db.organizations.update_one({"id": org_id}, {"$set": data})
    if data.get("status") == "disabled":
        members = await svc.db.users.find({"org_id": org_id}, {"_id": 0, "id": 1}).to_list(length=None)
        for m in members:
            await revoke_all(svc, m["id"], reason="organization_disabled")
    await audit(svc, "org.updated", actor=ctx, org_id=org_id, target=org_id,
                detail={"fields": sorted(k for k in data if k != "updated_at")})
    return staff_org({**org, **data})


@router.patch("/orgs/{org_id}/features")
async def set_features(org_id: str, body: dict[str, bool], ctx: Admin, svc: Svc):
    """Feature switches: one per next-release feature and per optional feature."""
    org = await svc.db.organizations.find_one({"id": org_id}, {"_id": 0})
    if not org:
        raise not_found("That organization")
    unknown = set(body) - set(DEFAULT_FEATURES)
    if unknown:
        raise ApiError(400, "That feature does not exist.", "bad_feature")
    before = {**DEFAULT_FEATURES, **(org.get("features") or {})}
    after = {**before, **{k: bool(v) for k, v in body.items()}}
    await svc.db.organizations.update_one({"id": org_id}, {"$set": {"features": after, "updated_at": now()}})
    changed = {k: after[k] for k in after if after[k] != before[k]}
    if changed:
        await audit(svc, "feature.changed", actor=ctx, org_id=org_id, target=org_id, detail=changed)
    return staff_org({**org, "features": after})


# ------------------------------------------------------------------------------- users
class StaffInviteIn(BaseModel):
    kind: Literal["client", "staff"]
    org_id: str | None = None
    email: Email
    name: Line = Field(min_length=2, max_length=120)
    role: ClientRole | StaffRole
    scope: Literal["org", "locations"] = "org"
    location_ids: list[str] = []
    job_title: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=40)


class StaffUserPatch(BaseModel):
    name: Line | None = Field(default=None, min_length=2, max_length=120)
    email: Email | None = None            # the sign-in address: a super administrator only
    role: str | None = None
    scope: Literal["org", "locations"] | None = None
    location_ids: list[str] | None = None
    job_title: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=40)


async def _target(svc, ctx: Ctx, user_id: str) -> dict:
    user = await svc.db.users.find_one({"id": user_id, "deleted_at": None}, {"_id": 0})
    if not user:
        raise not_found("That user")
    users.staff_may_touch(ctx, user)      # administrator and super administrator accounts: a super administrator only
    return user


@router.get("/users", response_model=list[UserOut])
async def list_users(ctx: OrgReader, svc: Svc, org_id: str | None = None, kind: Literal["client", "staff"] = "client",
                     q: str = "", deletion: bool = False):
    query: dict = {"kind": kind, "deleted_at": None}
    if kind == "staff" and not ctx.can("staff.admin"):
        raise forbidden()
    if org_id:
        query["org_id"] = org_id
    if deletion:
        query["deletion_requested_at"] = {"$ne": None}
    if q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{"name": rx}, {"email": rx}]
    docs = await svc.db.users.find(query, {"_id": 0}).sort([("name", 1)]).to_list(length=2000)
    orgs = await tickets.orgs_map(svc, [d.get("org_id") for d in docs])
    return [public_user(d, (orgs.get(d.get("org_id")) or {}).get("name")) for d in docs]


@router.post("/users", response_model=UserOut, status_code=201)
async def invite_user(body: StaffInviteIn, ctx: OrgEditor, svc: Svc):
    if body.kind == "staff":
        if not ctx.can("staff.admin"):
            raise forbidden()
        return public_user(await users.invite_staff(svc, actor=ctx, email=body.email, name=body.name,
                                                    role=body.role))
    org = await svc.db.organizations.find_one({"id": body.org_id}, {"_id": 0}) if body.org_id else None
    if not org:
        raise ApiError(400, "Choose the organization of this user.", "org_required")
    user = await users.invite_client(svc, org=org, actor=ctx, email=body.email, name=body.name, role=body.role,
                                     scope=body.scope, location_ids=body.location_ids, job_title=body.job_title,
                                     phone=body.phone)
    return public_user(user, org["name"])


@router.patch("/users/{user_id}", response_model=UserOut)
async def change_user(user_id: str, body: StaffUserPatch, ctx: OrgEditor, svc: Svc):
    user = await _target(svc, ctx, user_id)
    data = body.model_dump(exclude_unset=True)
    email = data.pop("email", None)
    if email and email != user["email"] and not ctx.can("staff.accounts"):
        raise forbidden()                     # the sign-in address: a super administrator only
    if user["kind"] == "staff":
        if data.get("role") and data["role"] != user["role"]:
            user = await users.change_staff_role(svc, actor=ctx, user=user, role=data["role"])
        upd = {k: v for k, v in data.items() if k in ("name", "phone") and v is not None}
        upd["updated_at"] = now()
        await svc.db.users.update_one({"id": user_id}, {"$set": upd})
        user = {**user, **upd}
        return public_user(await users.change_email(svc, actor=ctx, user=user, email=email) if email else user)
    org = await svc.db.organizations.find_one({"id": user["org_id"]}, {"_id": 0})
    user = await users.update_client(svc, org=org, actor=ctx, user=user, **data)
    return public_user(await users.change_email(svc, actor=ctx, user=user, email=email) if email else user,
                       org["name"])


@router.post("/users/{user_id}/disable", response_model=UserOut)
async def disable_user(user_id: str, ctx: OrgEditor, svc: Svc):
    return public_user(await users.set_disabled(svc, actor=ctx, user=await _target(svc, ctx, user_id), disabled=True))


@router.post("/users/{user_id}/enable", response_model=UserOut)
async def enable_user(user_id: str, ctx: OrgEditor, svc: Svc):
    return public_user(await users.set_disabled(svc, actor=ctx, user=await _target(svc, ctx, user_id), disabled=False))


@router.post("/users/{user_id}/sign-out-everywhere", response_model=Message)
async def sign_out_everywhere(user_id: str, ctx: OrgEditor, svc: Svc):
    user = await _target(svc, ctx, user_id)
    count = await revoke_all(svc, user_id, reason="signed_out_by_staff")
    await audit(svc, "sessions.signed_out_everywhere", actor=ctx, org_id=user.get("org_id"), target=user_id,
                detail={"count": count})
    return {"detail": "That user is signed out on every device."}


@router.post("/users/{user_id}/reset-second-factor", response_model=Message)
async def reset_user_second_factor(user_id: str, ctx: OrgEditor, svc: Svc):
    await users.reset_second_factor(svc, actor=ctx, user=await _target(svc, ctx, user_id))
    return {"detail": "Done. They will set up the authenticator app again at the next sign-in."}


@router.delete("/users/{user_id}", response_model=Message)
async def remove_user(user_id: str, ctx: OrgEditor, svc: Svc,
                      reason: Literal["removed", "deletion_request"] = "removed"):
    """Remove a user, or carry out an account deletion request."""
    user = await _target(svc, ctx, user_id)
    await users.remove(svc, actor=ctx, user=user, reason=reason)
    if reason == "deletion_request":
        await svc.db.deletion_requests.update_many({"user_id": user_id, "status": "waiting"},
                                                   {"$set": {"status": "done", "done_at": now()}})
        await svc.spawn(svc.mailer.send(
            user["email"], "Your account was deleted", "Your account was deleted",
            ["As you asked, your account in the client app and portal was deleted.",
             "Your name was removed from past requests."]))
    return {"detail": "The user was removed."}


@router.get("/settings")
async def get_app_settings(ctx: StaffCtx, svc: Svc):
    return await app_settings(svc)
