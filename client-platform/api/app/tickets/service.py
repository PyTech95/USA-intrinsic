"""Requests ("tickets" inside the code, "requests" in everything a client reads)."""
from pymongo import ReturnDocument

from ..audit import audit
from ..errors import ApiError, not_found
from ..models import OPEN_STATUSES
from ..notifications.service import notify, ticket_staff
from ..services import Services
from ..util import display_name, first_sentence, new_id, now, pub
from ..views import public_event, public_ticket, timeline

STATUSES = ("received", "assigned", "in_progress", "waiting_on_client", "resolved", "closed", "cancelled")


def scope_query(ctx) -> dict:
    """What a client user may see: employees their own requests, managers and executives the
    organization's, limited to their offices when their scope says so."""
    q: dict = {"org_id": ctx.org_id}
    if not ctx.can("ticket.org"):
        q["requester_id"] = ctx.id
    elif ctx.scope == "locations":
        q["$or"] = [{"location_id": {"$in": ctx.location_ids}}, {"requester_id": ctx.id}]
    return q


async def get_visible(svc: Services, ctx, ticket_id: str) -> dict:
    """The request, if the caller may see it. Otherwise 404, so nothing is revealed."""
    q = {"id": ticket_id} if ctx.is_staff else {"$and": [{"id": ticket_id}, scope_query(ctx)]}
    ticket = await svc.db.tickets.find_one(q, {"_id": 0})
    if not ticket:
        raise not_found("That request")
    return ticket


async def users_map(svc: Services, ids) -> dict:
    ids = [i for i in set(ids) if i]
    if not ids:
        return {}
    docs = await svc.db.users.find({"id": {"$in": ids}}, {"_id": 0, "totp": 0}).to_list(length=None)
    return {d["id"]: d for d in docs}


async def attachments_map(svc: Services, ids) -> dict:
    ids = [i for i in set(ids) if i]
    if not ids:
        return {}
    docs = await svc.db.attachments.find({"id": {"$in": ids}}, {"_id": 0}).to_list(length=None)
    return {d["id"]: d for d in docs}


async def orgs_map(svc: Services, ids) -> dict:
    ids = [i for i in set(ids) if i]
    if not ids:
        return {}
    docs = await svc.db.organizations.find({"id": {"$in": ids}}, {"_id": 0}).to_list(length=None)
    return {d["id"]: d for d in docs}


async def unread_map(svc: Services, ctx, ticket_ids: list[str]) -> dict:
    if not ticket_ids:
        return {}
    other = "client" if ctx.is_staff else "staff"
    docs = await svc.db.messages.find({"ticket_id": {"$in": ticket_ids}, "sender_kind": other,
                                       "read_by": {"$ne": ctx.id}}, {"_id": 0, "ticket_id": 1}).to_list(length=None)
    out: dict = {}
    for d in docs:
        out[d["ticket_id"]] = out.get(d["ticket_id"], 0) + 1
    return out


async def present_list(svc: Services, ctx, tickets: list[dict]) -> list[dict]:
    users = await users_map(svc, [t["requester_id"] for t in tickets] + [t.get("assignee_id") for t in tickets])
    atts = await attachments_map(svc, [a for t in tickets for a in t.get("attachment_ids", [])])
    orgs = await orgs_map(svc, [t["org_id"] for t in tickets])
    unread = await unread_map(svc, ctx, [t["id"] for t in tickets])
    return [public_ticket(t, viewer=ctx, users=users, org=orgs.get(t["org_id"]), attachments=atts,
                          unread=unread.get(t["id"], 0)) for t in tickets]


async def present_detail(svc: Services, ctx, ticket: dict) -> dict:
    q: dict = {"org_id": ticket["org_id"], "ticket_id": ticket["id"]}
    if not ctx.is_staff:
        q["visibility"] = "client"
    events = await svc.db.ticket_events.find(q, {"_id": 0}).sort([("created_at", 1)]).to_list(length=500)
    users = await users_map(svc, [ticket["requester_id"], ticket.get("assignee_id")]
                            + [e.get("actor_id") for e in events])
    atts = await attachments_map(svc, ticket.get("attachment_ids", []))
    orgs = await orgs_map(svc, [ticket["org_id"]])
    unread = await unread_map(svc, ctx, [ticket["id"]])
    out = public_ticket(ticket, viewer=ctx, users=users, org=orgs.get(ticket["org_id"]), attachments=atts,
                        unread=unread.get(ticket["id"], 0))
    out["timeline"] = timeline(ticket, users.get(ticket.get("assignee_id")), atts)
    out["events"] = [public_event(e, users, for_client=not ctx.is_staff) for e in events]
    out["details"] = pub(ticket.get("details"))
    return out


async def next_number(svc: Services) -> int:
    doc = await svc.db.counters.find_one_and_update(
        {"name": "ticket"}, {"$inc": {"value": 1}}, upsert=True, return_document=ReturnDocument.AFTER)
    return svc.settings.ticket_number_base + int(doc["value"])


async def add_event(svc: Services, ticket: dict, type_: str, *, actor_id: str | None, text: str | None = None,
                    visibility: str = "client", data: dict | None = None) -> dict:
    event = {"id": new_id(), "ticket_id": ticket["id"], "org_id": ticket["org_id"], "type": type_,
             "visibility": visibility, "actor_id": actor_id, "text": text, "data": data or {},
             "created_at": now()}
    await svc.db.ticket_events.insert_one(dict(event))
    return event


async def link_attachments(svc: Services, org_id: str, owner_id: str, attachment_ids: list[str],
                           ticket_id: str) -> list[str]:
    """Only files this user uploaded in this organization, and each file only once."""
    ids = list(dict.fromkeys(attachment_ids or []))
    if not ids:
        return []
    docs = await svc.db.attachments.find({"id": {"$in": ids}, "org_id": org_id, "owner_id": owner_id,
                                          "ticket_id": None}, {"_id": 0, "id": 1}).to_list(length=None)
    found = {d["id"] for d in docs}
    if len(found) != len(ids):
        raise ApiError(400, "One of the files could not be attached. Please add it again.", "bad_attachment")
    await svc.db.attachments.update_many({"id": {"$in": ids}}, {"$set": {"ticket_id": ticket_id}})
    return ids


def pick_location(org: dict, user: dict, location_id: str | None) -> str | None:
    org_locations = [x["id"] for x in org.get("locations", [])]
    allowed = org_locations if (user.get("scope") or "org") == "org" and user["role"] != "employee" \
        else (user.get("location_ids") or org_locations)
    if user["kind"] == "staff":
        allowed = org_locations
    if location_id:
        if location_id not in allowed:
            raise ApiError(400, "Please choose one of your offices.", "bad_location")
        return location_id
    mine = [x for x in (user.get("location_ids") or []) if x in org_locations]
    return mine[0] if mine else (org_locations[0] if org_locations else None)


async def create_ticket(svc: Services, *, org: dict, requester: dict, category: str, description: str,
                        subject: str | None = None, urgent: bool = False, location_id: str | None = None,
                        device: dict | None = None, attachment_ids: list[str] | None = None,
                        source: str = "app", details: dict | None = None, callback: dict | None = None,
                        assignee_id: str | None = None, client_ref: str | None = None,
                        approval_status: str | None = None, actor_id: str | None = None,
                        announce: bool = True) -> dict:
    if client_ref:
        # The app's offline outbox may send the same request twice. Answer with the first one.
        existing = await svc.db.tickets.find_one({"requester_id": requester["id"], "client_ref": client_ref},
                                                 {"_id": 0})
        if existing:
            return existing
    t = now()
    ticket = {
        "id": new_id(), "number": await next_number(svc), "org_id": org["id"],
        "location_id": pick_location(org, requester, location_id), "requester_id": requester["id"],
        "category": category, "subject": (subject or first_sentence(description))[:160],
        "description": description.strip(), "urgent": bool(urgent), "priority": "high" if urgent else "normal",
        "status": "assigned" if assignee_id else "received", "assignee_id": assignee_id,
        "assigned_at": t if assignee_id else None, "device": device, "attachment_ids": [], "source": source,
        "first_response_at": None, "resolved_at": None, "closed_at": None, "csat": None,
        "details": details, "callback": callback, "client_ref": client_ref,
        "approval_id": None, "approval_status": approval_status, "last_message_at": None,
        "external": {"system": svc.settings.service_desk_adapter, "id": None, "url": None,
                     "sync_status": "not_needed" if svc.settings.service_desk_adapter == "builtin" else "pending",
                     "last_synced_at": None},
        "created_at": t, "updated_at": t,
    }
    await svc.db.tickets.insert_one(dict(ticket))
    owner = actor_id or requester["id"]
    ticket["attachment_ids"] = await link_attachments(svc, org["id"], owner, attachment_ids or [], ticket["id"])
    if ticket["attachment_ids"]:
        await svc.db.tickets.update_one({"id": ticket["id"]}, {"$set": {"attachment_ids": ticket["attachment_ids"]}})
    await add_event(svc, ticket, "created", actor_id=owner, data={"source": source})
    if announce:
        await announce_new(svc, ticket, requester)
    if svc.desk:
        await svc.desk.ticket_created(svc, ticket)
    return ticket


async def announce_new(svc: Services, ticket: dict, requester: dict) -> None:
    n, link = ticket["number"], f"/requests/{ticket['id']}"
    await notify(svc, "ticket.received", [requester["id"]], title="We have your request",
                 body=f"#{n} {ticket['subject']}", link=link,
                 email={"subject": f"We have your request #{n}", "heading": "We have your request",
                        "paragraphs": [f"Request #{n}: {ticket['subject']}",
                                       "You can follow every step and chat with the service desk in the app "
                                       "or the portal."],
                        "button_label": "Follow your request"})
    await svc.hub.to_ticket(ticket, {"type": "ticket.created", "ticket_id": ticket["id"], "number": n})
    if ticket.get("approval_status") != "waiting":
        await announce_to_staff(svc, ticket)


async def announce_to_staff(svc: Services, ticket: dict) -> None:
    n = ticket["number"]
    security = ticket["category"] == "security"
    ids = await ticket_staff(svc, ticket)
    title = "Suspicious email reported" if security else "Urgent request" if ticket["urgent"] else "New request"
    await notify(svc, "staff.security_report" if security else "staff.ticket.new", ids, title=title,
                 body=f"#{n} {ticket['subject']}", link=f"/staff/requests/{ticket['id']}", urgent=ticket["urgent"],
                 email={"subject": f"{title}: #{n}", "heading": title,
                        "paragraphs": [f"Request #{n} is waiting in the queue.",
                                       "Open the staff console to read it. Details are not sent by email."],
                        "button_label": "Open the request"})
    await svc.hub.to_staff({"type": "queue.changed", "ticket_id": ticket["id"], "number": n,
                            "urgent": ticket["urgent"], "reason": "new"})


_STATUS_TITLES = {
    "assigned": "{who} has your request", "in_progress": "{who} is working on your request",
    "waiting_on_client": "We need something from you", "resolved": "Your request is resolved",
    "closed": "Your request is closed", "cancelled": "Your request was cancelled",
    "received": "Your request is back in the queue",
}


async def set_status(svc: Services, ticket: dict, status: str, *, actor=None, note: str | None = None,
                     closed_by: str | None = None, quiet: bool = False) -> dict:
    """Change the status, write the timeline entry, and tell the people who need to know."""
    if status not in STATUSES:
        raise ApiError(400, "That status is not valid.", "bad_status")
    if status == ticket["status"] and note is None:
        return ticket
    t = now()
    upd: dict = {"status": status, "updated_at": t}
    unset: dict = {}
    if note is not None:
        upd["status_note"] = note.strip()[:200] or None
    if status == "assigned" and not ticket.get("assigned_at"):
        upd["assigned_at"] = t
    if status in ("in_progress", "waiting_on_client"):
        if not ticket.get("started_at"):
            upd["started_at"] = t
        if not ticket.get("assigned_at"):
            upd["assigned_at"] = t
        if ticket["status"] in ("resolved", "closed", "cancelled"):
            unset = {"resolved_at": "", "closed_at": "", "closed_by": ""}
    if status == "resolved":
        upd["resolved_at"] = t
    if status == "closed":
        upd["closed_at"] = t
        upd["closed_by"] = closed_by or ("client" if actor and not actor.is_staff else "staff" if actor else "system")
        if not ticket.get("resolved_at"):
            upd["resolved_at"] = t
    if status == "cancelled":
        upd["closed_at"] = t
    by_staff = bool(actor and actor.is_staff)
    if by_staff and not ticket.get("first_response_at") and status != "received":
        upd["first_response_at"] = t
    ops: dict = {"$set": upd}
    if unset:
        ops["$unset"] = unset
    await svc.db.tickets.update_one({"id": ticket["id"]}, ops)
    updated = {**ticket, **upd}
    for key in unset:
        updated.pop(key, None)
    await add_event(svc, updated, "status", actor_id=actor.id if actor else None, text=upd.get("status_note"),
                    data={"from": ticket["status"], "to": status})
    if by_staff:
        await audit(svc, "ticket.status_changed", actor=actor, org_id=ticket["org_id"], target=ticket["id"],
                    detail={"from": ticket["status"], "to": status, "number": ticket["number"]})
    if not quiet:
        await _tell_requester(svc, updated, status, actor)
    await svc.hub.to_ticket(updated, {"type": "ticket.updated", "ticket_id": ticket["id"],
                                      "number": ticket["number"], "status": status})
    if svc.desk:
        await svc.desk.ticket_updated(svc, updated)
    return updated


async def _tell_requester(svc: Services, ticket: dict, status: str, actor) -> None:
    if actor is not None and actor.id == ticket["requester_id"]:
        return
    n, link = ticket["number"], f"/requests/{ticket['id']}"
    who = "The service desk"
    if ticket.get("assignee_id"):
        assignee = await svc.db.users.find_one({"id": ticket["assignee_id"]}, {"_id": 0, "name": 1})
        who = display_name((assignee or {}).get("name", "")) or who
    title = _STATUS_TITLES.get(status, "Update on your request").format(who=who)
    if status == "resolved":
        await notify(svc, "ticket.resolved", [ticket["requester_id"]], title=title,
                     body=f"#{n} {ticket['subject']}. Please confirm that it works.", link=link,
                     push_body=f"Your request #{n} is resolved. Please confirm.",
                     email={"subject": f"Your request #{n} is resolved", "heading": "Your request is resolved",
                            "paragraphs": [f"Request #{n}: {ticket['subject']}",
                                           "Please open it and tell us: It works now, or Still not working."],
                            "button_label": "Confirm that it works"})
    else:
        await notify(svc, "ticket.updated", [ticket["requester_id"]], title=title,
                     body=f"#{n} {ticket['subject']}", link=link, push_body=f"Update on your request #{n}")


async def assign(svc: Services, ticket: dict, assignee_id: str | None, actor) -> dict:
    if assignee_id:
        staff = await svc.db.users.find_one({"id": assignee_id, "kind": "staff", "status": "active"}, {"_id": 0})
        if not staff:
            raise ApiError(400, "That staff member was not found.", "bad_assignee")
    t = now()
    upd: dict = {"assignee_id": assignee_id, "updated_at": t}
    if assignee_id and ticket["status"] == "received":
        upd.update({"status": "assigned", "assigned_at": t})
    if assignee_id and not ticket.get("assigned_at"):
        upd["assigned_at"] = t
    if assignee_id and actor.is_staff and not ticket.get("first_response_at"):
        upd["first_response_at"] = t
    await svc.db.tickets.update_one({"id": ticket["id"]}, {"$set": upd})
    updated = {**ticket, **upd}
    await add_event(svc, updated, "assigned", actor_id=actor.id, data={"assignee_id": assignee_id})
    if assignee_id:
        await _tell_requester(svc, updated, "assigned", actor)
    await svc.hub.to_ticket(updated, {"type": "ticket.updated", "ticket_id": ticket["id"],
                                      "number": ticket["number"], "status": updated["status"]})
    if svc.desk:
        await svc.desk.ticket_updated(svc, updated)
    return updated


async def auto_close(svc: Services, days: int) -> int:
    """A resolved request closes by itself after the set number of days."""
    from datetime import timedelta
    cutoff = now() - timedelta(days=days)
    due = await svc.db.tickets.find({"status": "resolved", "resolved_at": {"$lte": cutoff}},
                                    {"_id": 0}).to_list(length=500)
    for ticket in due:
        await set_status(svc, ticket, "closed", actor=None, closed_by="system", quiet=True)
    return len(due)


def open_query() -> dict:
    return {"status": {"$in": list(OPEN_STATUSES)}}
