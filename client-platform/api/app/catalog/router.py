"""Need something new? The service catalog, a call with the account manager, and "Book a visit"."""
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..deps import ClientCtx, Ctx, Svc, limit, org_of, require
from ..errors import not_found
from ..models import CatalogItemOut, TicketDetailOut
from ..tickets import service as tickets
from ..util import pub

router = APIRouter(tags=["New services"])


class CatalogRequestIn(BaseModel):
    answers: dict[str, str] = Field(default={})
    notes: str = Field(default="", max_length=2000)
    location_id: str | None = None


class BookCallIn(BaseModel):
    preferred_times: str = Field(min_length=3, max_length=300)
    topic: str = Field(default="", max_length=300)


class VisitIn(BaseModel):
    preferred_date: date
    time_window: str = Field(min_length=2, max_length=80)      # for example "Morning, 9 AM to 12 PM"
    location_id: str | None = None
    notes: str = Field(default="", max_length=2000)


async def _account_manager(svc, org: dict) -> str | None:
    if not org.get("account_manager_id"):
        return None
    am = await svc.db.users.find_one({"id": org["account_manager_id"], "kind": "staff", "status": "active"},
                                     {"_id": 0, "id": 1})
    return am["id"] if am else None


@router.get("/catalog", response_model=list[CatalogItemOut])
async def list_catalog(svc: Svc, ctx: Annotated[Ctx, Depends(require("catalog.request"))]):
    docs = await svc.db.service_catalog.find({"active": True}, {"_id": 0}).sort([("order", 1)]).to_list(length=100)
    return [pub(d) for d in docs]


@router.post("/catalog/book-call", response_model=TicketDetailOut, status_code=201)
async def book_a_call(body: BookCallIn, svc: Svc, ctx: Annotated[Ctx, Depends(require("catalog.request"))]):
    await limit(svc, "ticket:" + ctx.id, 20, 3600)
    org = await org_of(ctx, svc)
    description = f"Preferred times: {body.preferred_times}" + (f"\nTopic: {body.topic}" if body.topic else "")
    ticket = await tickets.create_ticket(
        svc, org=org, requester=ctx.user, category="service_request",
        subject="Call with your account manager", description=description,
        assignee_id=await _account_manager(svc, org), source="portal" if ctx.via_cookie else "app",
        details={"kind": "book_call", **body.model_dump()})
    return await tickets.present_detail(svc, ctx, ticket)


@router.post("/catalog/{item_id}/request", response_model=TicketDetailOut, status_code=201)
async def request_service(item_id: str, body: CatalogRequestIn, svc: Svc,
                          ctx: Annotated[Ctx, Depends(require("catalog.request"))]):
    """Ask for a service or a quote. It goes to the organization's account manager."""
    await limit(svc, "ticket:" + ctx.id, 20, 3600)
    item = await svc.db.service_catalog.find_one({"id": item_id, "active": True}, {"_id": 0})
    if not item:
        raise not_found("That service")
    org = await org_of(ctx, svc)
    labels = {f["key"]: f.get("label", f["key"]) for f in item.get("form_fields") or []}
    lines = [f"{labels.get(k, k)}: {v}" for k, v in body.answers.items() if k in labels and str(v).strip()]
    if body.notes:
        lines.append(f"Notes: {body.notes}")
    ticket = await tickets.create_ticket(
        svc, org=org, requester=ctx.user, category="service_request", subject=item["title"],
        description="\n".join(lines) or item["title"], location_id=body.location_id,
        assignee_id=await _account_manager(svc, org), source="portal" if ctx.via_cookie else "app",
        details={"kind": "catalog", "item_id": item_id, "answers": body.answers})
    return await tickets.present_detail(svc, ctx, ticket)


@router.post("/visits", response_model=TicketDetailOut, status_code=201)
async def book_a_visit(body: VisitIn, ctx: ClientCtx, svc: Svc):
    """Book a visit: an on-site visit with a preferred date and time window."""
    await limit(svc, "ticket:" + ctx.id, 20, 3600)
    org = await org_of(ctx, svc)
    if not org["features"].get("book_visit"):
        raise not_found("That page")
    when = body.preferred_date.strftime("%b %d, %Y")
    description = f"Preferred date: {when}\nTime window: {body.time_window}" + \
                  (f"\nNotes: {body.notes}" if body.notes else "")
    ticket = await tickets.create_ticket(
        svc, org=org, requester=ctx.user, category="visit", subject=f"On-site visit on {when}",
        description=description, location_id=body.location_id, source="portal" if ctx.via_cookie else "app",
        details={"kind": "visit", **body.model_dump(mode="json")})
    return await tickets.present_detail(svc, ctx, ticket)
