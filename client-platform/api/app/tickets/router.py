"""Requests for client users: get help, follow a request, confirm, rate."""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..deps import ClientCtx, Ctx, CtxDep, Svc, limit, org_of, require
from ..errors import ApiError, forbidden
from ..models import OPEN_STATUSES, HelpCategory, Page, TicketDetailOut, TicketOut
from ..notifications.service import notify, ticket_staff
from ..util import now, page, paginate
from . import service

router = APIRouter(prefix="/tickets", tags=["Requests"])


class TicketIn(BaseModel):
    category: HelpCategory
    description: str = Field(min_length=3, max_length=5000)
    urgent: bool = False                                  # "My work has stopped"
    location_id: str | None = None
    device_asset_id: str | None = None                    # a device on file for this user
    device_label: str | None = Field(default=None, max_length=80)   # or typed by the user
    attachment_ids: list[str] = Field(default=[], max_length=10)
    callback_phone: str | None = Field(default=None, max_length=40)
    callback_when: str | None = Field(default=None, max_length=80)
    about_article: str | None = Field(default=None, max_length=200)
    client_ref: str | None = Field(default=None, min_length=8, max_length=64)


class ConfirmIn(BaseModel):
    works: bool


class RatingIn(BaseModel):
    score: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)


@router.get("", response_model=Page[TicketOut])
async def list_requests(ctx: ClientCtx, svc: Svc, status: Literal["open", "closed", "all"] = "open",
                        mine: bool = False, location_id: str | None = None, limit: int = 20,
                        cursor: str | None = None):
    """Open and closed requests. Managers and executives also see everyone's; `mine` narrows to
    their own, `location_id` to one office (the office switcher)."""
    parts = [service.scope_query(ctx)]
    if mine:
        parts.append({"requester_id": ctx.id})
    if location_id:
        parts.append({"location_id": location_id})   # on top of the scope: it can only narrow
    if status == "open":
        parts.append({"status": {"$in": [*OPEN_STATUSES, "resolved"]}})
    elif status == "closed":
        parts.append({"status": {"$in": ["closed", "cancelled"]}})
    docs, nxt = await paginate(svc.db.tickets, {"$and": parts}, limit=limit, cursor=cursor)
    return page(await service.present_list(svc, ctx, docs), nxt)


@router.get("/devices")
async def my_devices(ctx: ClientCtx, svc: Svc):
    """Devices on file for this user, for the request form. They come from staff records."""
    docs = await svc.db.assets.find({"org_id": ctx.org_id, "assigned_user_id": ctx.id}, {"_id": 0}) \
        .sort([("label", 1)]).to_list(length=20)
    return {"items": [{"id": d["id"], "label": d["label"], "os": d.get("os")} for d in docs]}


@router.post("", response_model=TicketDetailOut, status_code=201)
async def create_request(body: TicketIn, svc: Svc, ctx: Annotated[Ctx, Depends(require("ticket.create"))]):
    """Get help. The subject is taken from the first sentence."""
    await limit(svc, "ticket:" + ctx.id, 20, 3600)
    org = await org_of(ctx, svc)
    device = None
    if body.device_asset_id:
        asset = await svc.db.assets.find_one({"id": body.device_asset_id, "org_id": ctx.org_id,
                                              "assigned_user_id": ctx.id}, {"_id": 0})
        if not asset:
            raise ApiError(400, "That device was not found. Please type its name instead.", "bad_device")
        device = {"label": asset["label"], "os": asset.get("os"), "source": "on_file"}
    elif body.device_label and body.device_label.strip():
        device = {"label": body.device_label.strip(), "os": None, "source": "typed"}
    callback = None
    if body.callback_phone and org["features"].get("call_me_back"):
        callback = {"phone": body.callback_phone.strip(), "when": (body.callback_when or "").strip() or None}
    details = {"about_article": body.about_article} if body.about_article else None
    ticket = await service.create_ticket(
        svc, org=org, requester=ctx.user, category=body.category, description=body.description,
        urgent=body.urgent, location_id=body.location_id, device=device, attachment_ids=body.attachment_ids,
        source="portal" if ctx.via_cookie else "app", details=details, callback=callback,
        client_ref=body.client_ref)
    return await service.present_detail(svc, ctx, ticket)


@router.get("/{ticket_id}", response_model=TicketDetailOut)
async def get_request(ticket_id: str, ctx: CtxDep, svc: Svc):
    """One request with its timeline. Staff also get the internal notes; clients never do."""
    ticket = await service.get_visible(svc, ctx, ticket_id)
    return await service.present_detail(svc, ctx, ticket)


@router.post("/{ticket_id}/confirm", response_model=TicketDetailOut)
async def confirm(ticket_id: str, body: ConfirmIn, ctx: ClientCtx, svc: Svc):
    """After Resolved: "It works now" closes the request, "Still not working" reopens it."""
    ticket = await service.get_visible(svc, ctx, ticket_id)
    if ticket["requester_id"] != ctx.id:
        raise forbidden()
    if ticket["status"] != "resolved":
        raise ApiError(409, "This request is not waiting for your answer.", "not_resolved")
    if body.works:
        ticket = await service.set_status(svc, ticket, "closed", actor=ctx, closed_by="client")
    else:
        ticket = await service.set_status(svc, ticket, "in_progress", actor=ctx, note="Reopened: still not working")
        await service.add_event(svc, ticket, "reopened", actor_id=ctx.id)
        await notify(svc, "staff.ticket.new", await ticket_staff(svc, ticket), title="Still not working",
                     body=f"#{ticket['number']} {ticket['subject']}", link=f"/staff/requests/{ticket['id']}")
        await svc.hub.to_staff({"type": "queue.changed", "ticket_id": ticket["id"], "number": ticket["number"],
                                "urgent": ticket["urgent"], "reason": "reopened"})
    return await service.present_detail(svc, ctx, ticket)


@router.post("/{ticket_id}/rating", response_model=TicketDetailOut)
async def rate(ticket_id: str, body: RatingIn, ctx: ClientCtx, svc: Svc):
    """How did we do? One rating per request, by the person who asked."""
    ticket = await service.get_visible(svc, ctx, ticket_id)
    if ticket["requester_id"] != ctx.id:
        raise forbidden()
    if ticket["status"] != "closed":
        raise ApiError(409, "You can rate a request after it is closed.", "not_closed")
    csat = {"score": body.score, "comment": (body.comment or "").strip() or None, "at": now()}
    result = await svc.db.tickets.update_one({"id": ticket_id, "csat": None}, {"$set": {"csat": csat}})
    if result.modified_count != 1:
        raise ApiError(409, "You already rated this request. Thank you.", "already_rated")
    ticket["csat"] = csat
    await service.add_event(svc, ticket, "csat", actor_id=ctx.id, data={"score": body.score})
    await svc.hub.to_staff({"type": "ticket.updated", "ticket_id": ticket_id, "number": ticket["number"],
                            "status": ticket["status"]})
    return await service.present_detail(svc, ctx, ticket)


@router.post("/{ticket_id}/cancel", response_model=TicketDetailOut)
async def cancel(ticket_id: str, ctx: ClientCtx, svc: Svc):
    ticket = await service.get_visible(svc, ctx, ticket_id)
    if ticket["requester_id"] != ctx.id:
        raise forbidden()
    if ticket["status"] not in ("received", "assigned"):
        raise ApiError(409, "Work has started on this request. Please tell the service desk in the chat.",
                       "already_started")
    ticket = await service.set_status(svc, ticket, "cancelled", actor=ctx, note="Cancelled by the requester")
    return await service.present_detail(svc, ctx, ticket)
