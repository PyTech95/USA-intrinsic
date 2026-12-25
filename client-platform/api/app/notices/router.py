"""Notices (planned maintenance, outages, general) and events, as clients see them."""
from fastapi import APIRouter, Response

from ..deps import ClientCtx, Svc
from ..errors import not_found
from ..models import EventOut, Message, NoticeOut
from ..notifications.service import notify
from ..publishing import client_view, visible_query
from ..util import aware, new_id, now, pub

router = APIRouter(tags=["News"])


@router.get("/notices", response_model=list[NoticeOut])
async def list_notices(ctx: ClientCtx, svc: Svc):
    docs = await svc.db.notices.find(visible_query(ctx.org_id, ctx.location_ids), {"_id": 0}) \
        .sort([("publish_at", -1)]).to_list(length=50)
    return [pub(client_view(d)) for d in docs]


@router.get("/notices/{notice_id}", response_model=NoticeOut)
async def get_notice(notice_id: str, ctx: ClientCtx, svc: Svc):
    doc = await svc.db.notices.find_one({"$and": [{"id": notice_id}, visible_query(ctx.org_id, ctx.location_ids)]},
                                        {"_id": 0})
    if not doc:
        raise not_found("That notice")
    return pub(client_view(doc))


async def _events(svc, ctx, extra: dict | None = None) -> list[dict]:
    q = {"$and": [visible_query(ctx.org_id, ctx.location_ids), extra or {}]}
    docs = await svc.db.events.find(q, {"_id": 0}).sort([("starts_at", 1)]).to_list(length=50)
    ids = [d["id"] for d in docs]
    mine = await svc.db.event_registrations.find({"event_id": {"$in": ids}, "user_id": ctx.id},
                                                 {"_id": 0, "event_id": 1}).to_list(length=None) if ids else []
    registered = {m["event_id"] for m in mine}
    return [pub({**client_view(d), "registered": d["id"] in registered}) for d in docs]


@router.get("/events", response_model=list[EventOut])
async def list_events(ctx: ClientCtx, svc: Svc):
    """Upcoming webinars and events."""
    return await _events(svc, ctx, {"starts_at": {"$gte": now()}})


@router.get("/events/{event_id}", response_model=EventOut)
async def get_event(event_id: str, ctx: ClientCtx, svc: Svc):
    docs = await _events(svc, ctx, {"id": event_id})
    if not docs:
        raise not_found("That event")
    return docs[0]


@router.post("/events/{event_id}/register", response_model=EventOut)
async def save_my_seat(event_id: str, ctx: ClientCtx, svc: Svc):
    """Save my seat. The user gets a confirmation and a calendar file; the account manager is told."""
    docs = await _events(svc, ctx, {"id": event_id})
    if not docs:
        raise not_found("That event")
    event = docs[0]
    if not event["registered"]:
        await svc.db.event_registrations.update_one(
            {"event_id": event_id, "user_id": ctx.id},
            {"$setOnInsert": {"id": new_id(), "event_id": event_id, "user_id": ctx.id, "org_id": ctx.org_id,
                              "created_at": now()}}, upsert=True)
        await notify(svc, "event.invitation", [ctx.id], title=f"Your seat is saved: {event['title']}",
                     body="Add it to your calendar from the event page.", link=f"/news/events/{event_id}",
                     push_body="Your seat is saved.")
        org = await svc.db.organizations.find_one({"id": ctx.org_id}, {"_id": 0, "account_manager_id": 1, "name": 1})
        if org and org.get("account_manager_id"):
            await notify(svc, "staff.message.new", [org["account_manager_id"]], title="New event registration",
                         body=f"{ctx.user.get('name')} ({org['name']}) saved a seat for {event['title']}",
                         link="/staff/publish/events")
    return {**event, "registered": True}


@router.delete("/events/{event_id}/register", response_model=Message)
async def give_up_my_seat(event_id: str, ctx: ClientCtx, svc: Svc):
    await svc.db.event_registrations.delete_one({"event_id": event_id, "user_id": ctx.id})
    return {"detail": "Your seat is released."}


def _ics_text(value: str) -> str:
    return (value or "").replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


@router.get("/events/{event_id}/calendar.ics")
async def calendar_file(event_id: str, ctx: ClientCtx, svc: Svc):
    docs = await _events(svc, ctx, {"id": event_id})
    if not docs:
        raise not_found("That event")
    e = docs[0]
    from datetime import timedelta
    start = aware(e["starts_at"])
    end = aware(e.get("ends_at")) or start + timedelta(hours=1)
    fmt = "%Y%m%dT%H%M%SZ"
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Intrinsic Technology Group//Client platform//EN",
             "METHOD:PUBLISH", "BEGIN:VEVENT", f"UID:{e['id']}@client-platform",
             f"DTSTAMP:{aware(now()).strftime(fmt)}", f"DTSTART:{start.strftime(fmt)}", f"DTEND:{end.strftime(fmt)}",
             f"SUMMARY:{_ics_text(e['title'])}", f"DESCRIPTION:{_ics_text(e.get('description') or '')}"]
    if e.get("location"):
        lines.append(f"LOCATION:{_ics_text(e['location'])}")
    lines += ["END:VEVENT", "END:VCALENDAR"]
    return Response("\r\n".join(lines) + "\r\n", media_type="text/calendar",
                    headers={"Content-Disposition": 'attachment; filename="event.ics"'})
