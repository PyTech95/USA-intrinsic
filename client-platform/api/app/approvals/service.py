"""Approvals: a manager or executive says yes or no, once. The decision cannot be changed."""
from ..audit import audit
from ..errors import ApiError, forbidden, not_found
from ..notifications.service import notify
from ..services import Services
from ..tickets import service as tickets
from ..util import new_id, now


async def approvers_for(svc: Services, org: dict, location_id: str | None) -> list[str]:
    """Who approves for this organization. If the organization has named its approvers, those
    people. Otherwise the managers and executives who cover the whole organization, or the
    office of the request."""
    docs = await svc.db.users.find({"org_id": org["id"], "kind": "client", "status": "active",
                                    "role": {"$in": ["manager", "executive"]}}, {"_id": 0}).to_list(length=None)
    named = set(org.get("approver_ids") or [])
    if named:
        chosen = [d["id"] for d in docs if d["id"] in named]
        if chosen:
            return chosen
    return [d["id"] for d in docs
            if (d.get("scope") or "org") == "org" or (location_id and location_id in (d.get("location_ids") or []))]


async def request_with_approval(svc: Services, *, org: dict, requester: dict, type_: str, title: str, summary: str,
                                payload: dict, category: str, subject: str, description: str,
                                location_id: str | None = None, source: str = "app",
                                actor_id: str | None = None) -> tuple[dict, dict | None]:
    """Create the request for the service desk. If the person asking is not an approver, an
    approval is created first and the service desk starts only after a yes."""
    location_id = tickets.pick_location(org, requester, location_id)
    approvers = await approvers_for(svc, org, location_id)
    needs = bool(approvers) and requester["id"] not in approvers
    ticket = await tickets.create_ticket(
        svc, org=org, requester=requester, category=category, subject=subject, description=description,
        location_id=location_id, source=source, details=payload, actor_id=actor_id,
        approval_status="waiting" if needs else None, announce=False)
    approval = None
    if needs:
        t = now()
        approval = {"id": new_id(), "org_id": org["id"], "type": type_, "title": title, "summary": summary,
                    "payload": payload, "requested_by": requester["id"], "approver_ids": approvers,
                    "status": "waiting", "decided_by": None, "decided_at": None, "comment": None,
                    "ticket_id": ticket["id"], "created_at": t, "updated_at": t}
        await svc.db.approvals.insert_one(dict(approval))
        await svc.db.tickets.update_one({"id": ticket["id"]}, {"$set": {"approval_id": approval["id"]}})
        ticket["approval_id"] = approval["id"]
        await notify(svc, "approval.waiting", approvers, title="Waiting for your approval", body=title,
                     link="/approvals", push_body="A request is waiting for your approval.",
                     email={"subject": "A request is waiting for your approval",
                            "heading": "Waiting for your approval",
                            "paragraphs": [title, "Open Approvals to approve or decline."],
                            "button_label": "Open Approvals"})
        await svc.hub.to_users(approvers, {"type": "approval.updated", "approval_id": approval["id"]})
    await tickets.announce_new(svc, ticket, requester)
    return ticket, approval


async def decide(svc: Services, ctx, approval_id: str, approve: bool, comment: str | None) -> dict:
    approval = await svc.db.approvals.find_one({"id": approval_id, "org_id": ctx.org_id}, {"_id": 0})
    if not approval:
        raise not_found("That approval")
    if ctx.id not in approval["approver_ids"]:
        raise forbidden()
    t = now()
    status = "approved" if approve else "declined"
    comment = (comment or "").strip() or None
    result = await svc.db.approvals.update_one(
        {"id": approval_id, "status": "waiting"},
        {"$set": {"status": status, "decided_by": ctx.id, "decided_at": t, "comment": comment, "updated_at": t}})
    if result.modified_count != 1:
        raise ApiError(409, "This was already decided and cannot be changed.", "already_decided")
    approval.update({"status": status, "decided_by": ctx.id, "decided_at": t, "comment": comment})
    ticket = await svc.db.tickets.find_one({"id": approval["ticket_id"]}, {"_id": 0})
    who = ctx.user.get("name") or "a manager"
    if ticket:
        await svc.db.tickets.update_one({"id": ticket["id"]}, {"$set": {"approval_status": status, "updated_at": t}})
        ticket["approval_status"] = status
        if approve:
            await tickets.add_event(svc, ticket, "status", actor_id=ctx.id, text=f"Approved by {who}",
                                    data={"approval": "approved"})
            await tickets.announce_to_staff(svc, ticket)
            await svc.hub.to_ticket(ticket, {"type": "ticket.updated", "ticket_id": ticket["id"],
                                             "number": ticket["number"], "status": ticket["status"]})
        else:
            note = f"Declined by {who}" + (f": {comment}" if comment else "")
            await tickets.set_status(svc, ticket, "cancelled", actor=ctx, note=note, quiet=True)
    await notify(svc, "approval.decided", [approval["requested_by"]],
                 title=f"{'Approved' if approve else 'Declined'}: {approval['title']}",
                 body=f"Decided by {who}" + (f". {comment}" if comment else ""),
                 link=f"/requests/{approval['ticket_id']}" if approval.get("ticket_id") else "/approvals",
                 push_body="Your request has been approved." if approve else "Your request was declined.")
    await audit(svc, "approval.decided", actor=ctx, target=approval_id,
                detail={"decision": status, "type": approval["type"]})
    await svc.hub.to_users([*approval["approver_ids"], approval["requested_by"]],
                           {"type": "approval.updated", "approval_id": approval_id})
    return approval
