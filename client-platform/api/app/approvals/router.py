"""Approvals, new employee and leaver requests, and requests for software, equipment or access."""
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..deps import ClientCtx, Ctx, Svc, limit, org_of, require
from ..errors import not_found
from ..models import ApprovalOut, Email, Page, TicketDetailOut
from ..tickets import service as tickets
from ..util import page, paginate
from ..views import public_approval
from . import service

router = APIRouter(tags=["Approvals"])


class DecisionIn(BaseModel):
    approve: bool
    comment: str | None = Field(default=None, max_length=500)


class NewEmployeeIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    job_title: str = Field(default="", max_length=120)
    department: str = Field(default="", max_length=120)
    start_date: date
    location_id: str | None = None
    manager_name: str = Field(default="", max_length=120)
    device_needed: str = Field(default="", max_length=120)      # for example "Laptop"
    licenses: list[str] = Field(default=[], max_length=20)
    access_needed: str = Field(default="", max_length=500)
    notes: str = Field(default="", max_length=2000)


class LeaverIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    last_day: date
    last_time: str = Field(default="", max_length=40)
    forward_email_to: Email | None = None
    device_return: str = Field(default="", max_length=300)
    location_id: str | None = None
    notes: str = Field(default="", max_length=2000)


class PurchaseIn(BaseModel):
    type: Literal["software", "hardware", "access"]
    title: str = Field(min_length=3, max_length=160)
    details: str = Field(default="", max_length=2000)
    location_id: str | None = None


async def _present(svc, ctx, approvals: list[dict]) -> list[dict]:
    users = await tickets.users_map(svc, [a["requested_by"] for a in approvals]
                                    + [a.get("decided_by") for a in approvals])
    ids = [a["ticket_id"] for a in approvals if a.get("ticket_id")]
    numbers = {}
    if ids:
        docs = await svc.db.tickets.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "number": 1}).to_list(length=None)
        numbers = {d["id"]: d["number"] for d in docs}
    return [public_approval(a, viewer=ctx, users=users, ticket_number=numbers.get(a.get("ticket_id")))
            for a in approvals]


@router.get("/approvals", response_model=Page[ApprovalOut])
async def list_approvals(ctx: ClientCtx, svc: Svc, status: Literal["waiting", "decided", "all"] = "waiting",
                         limit: int = 20, cursor: str | None = None):
    """What waits for this manager or executive, and what they or others decided. Other users
    see only the approvals of their own requests."""
    q: dict = {"org_id": ctx.org_id, "$or": [{"approver_ids": ctx.id}, {"requested_by": ctx.id}]}
    if status == "waiting":
        q["status"] = "waiting"
    elif status == "decided":
        q["status"] = {"$in": ["approved", "declined"]}
    docs, nxt = await paginate(svc.db.approvals, q, limit=limit, cursor=cursor)
    return page(await _present(svc, ctx, docs), nxt)


@router.get("/approvals/{approval_id}", response_model=ApprovalOut)
async def get_approval(approval_id: str, ctx: ClientCtx, svc: Svc):
    doc = await svc.db.approvals.find_one({"id": approval_id, "org_id": ctx.org_id,
                                           "$or": [{"approver_ids": ctx.id}, {"requested_by": ctx.id}]}, {"_id": 0})
    if not doc:
        raise not_found("That approval")
    return (await _present(svc, ctx, [doc]))[0]


@router.post("/approvals/{approval_id}/decide", response_model=ApprovalOut)
async def decide(approval_id: str, body: DecisionIn, svc: Svc,
                 ctx: Annotated[Ctx, Depends(require("approval.decide"))]):
    """Approve or decline. The decision is final, reaches the requester and is written to the audit log."""
    approval = await service.decide(svc, ctx, approval_id, body.approve, body.comment)
    return (await _present(svc, ctx, [approval]))[0]


def _lines(pairs: list[tuple[str, str]]) -> str:
    return "\n".join(f"{label}: {value}" for label, value in pairs if value)


@router.post("/onboarding/new-employee", response_model=TicketDetailOut, status_code=201)
async def new_employee(body: NewEmployeeIn, svc: Svc, ctx: Annotated[Ctx, Depends(require("onboarding.request"))]):
    await limit(svc, "ticket:" + ctx.id, 20, 3600)
    org = await org_of(ctx, svc)
    payload = body.model_dump(mode="json")
    team = body.department or body.job_title
    parts = [body.device_needed, *body.licenses, f"access to {body.access_needed}" if body.access_needed else ""]
    summary = " · ".join(p for p in parts if p) or "New employee set-up"
    description = _lines([("Name", body.name), ("Job title", body.job_title), ("Department", body.department),
                          ("Start date", body.start_date.strftime("%b %d, %Y")), ("Manager", body.manager_name),
                          ("Device needed", body.device_needed), ("Licenses", ", ".join(body.licenses)),
                          ("Access needed", body.access_needed), ("Notes", body.notes)])
    ticket, _ = await service.request_with_approval(
        svc, org=org, requester=ctx.user, type_="new_employee",
        title=f"{body.name}{', ' + team if team else ''}", summary=summary, payload=payload,
        category="onboarding", subject=f"New employee: {body.name}", description=description,
        location_id=body.location_id, source="portal" if ctx.via_cookie else "app")
    return await tickets.present_detail(svc, ctx, ticket)


@router.post("/onboarding/leaver", response_model=TicketDetailOut, status_code=201)
async def leaver(body: LeaverIn, svc: Svc, ctx: Annotated[Ctx, Depends(require("onboarding.request"))]):
    await limit(svc, "ticket:" + ctx.id, 20, 3600)
    org = await org_of(ctx, svc)
    payload = body.model_dump(mode="json")
    when = body.last_day.strftime("%b %d, %Y") + (f", {body.last_time}" if body.last_time else "")
    description = _lines([("Name", body.name), ("Last day", when), ("Forward email to", body.forward_email_to or ""),
                          ("Device return", body.device_return), ("Notes", body.notes)])
    ticket, _ = await service.request_with_approval(
        svc, org=org, requester=ctx.user, type_="leaver", title=f"{body.name}, last day {when}",
        summary="Close accounts and collect devices", payload=payload, category="offboarding",
        subject=f"Leaver: {body.name}", description=description, location_id=body.location_id,
        source="portal" if ctx.via_cookie else "app")
    return await tickets.present_detail(svc, ctx, ticket)


@router.post("/approvals/requests", response_model=TicketDetailOut, status_code=201)
async def purchase_request(body: PurchaseIn, svc: Svc, ctx: Annotated[Ctx, Depends(require("ticket.create"))]):
    """Ask for software, equipment or access. A manager approves it before the service desk starts."""
    await limit(svc, "ticket:" + ctx.id, 20, 3600)
    org = await org_of(ctx, svc)
    who = ctx.user.get("name") or "an employee"
    ticket, _ = await service.request_with_approval(
        svc, org=org, requester=ctx.user, type_=body.type, title=body.title,
        summary=f"Requested by {who}" + (f" · {body.details[:120]}" if body.details else ""),
        payload=body.model_dump(), category="access" if body.type == "access" else "computer",
        subject=body.title, description=body.details or body.title, location_id=body.location_id,
        source="portal" if ctx.via_cookie else "app")
    return await tickets.present_detail(svc, ctx, ticket)
