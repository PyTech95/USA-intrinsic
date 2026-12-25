"""Notices, advisories and events: who can see them, and telling the audience when they go live."""
from .audit import audit
from .notifications.service import audience_query, audience_user_ids, notify
from .services import Services
from .util import now

COLLECTIONS = {"notice": "notices", "advisory": "advisories", "event": "events"}


def visible_query(org_id: str, location_ids: list[str]) -> dict:
    """Published, already live, and addressed to this user."""
    return {"published": True, "publish_at": {"$lte": now()}, **audience_query(org_id, location_ids)}


def client_view(doc: dict) -> dict:
    """Clients never see who else something was addressed to."""
    return {k: v for k, v in doc.items() if k not in ("audience", "notified_at", "created_by", "_id")}


async def announce(svc: Services, kind: str, doc: dict, actor=None) -> None:
    ids = await audience_user_ids(svc, doc.get("audience"))
    if kind == "notice":
        await notify(svc, "notice.published", ids, title=doc["title"], body=(doc.get("body") or "")[:160],
                     link=f"/news/notices/{doc['id']}", push_body="There is a new notice for you.")
        await audit(svc, "notice.published", actor=actor, org_id=None, target=doc["id"],
                    detail={"title": doc["title"], "recipients": len(ids)})
    elif kind == "advisory":
        urgent = doc.get("severity") == "urgent"
        await notify(svc, "advisory.published", ids, title=doc["title"], body=doc.get("summary") or "",
                     link=f"/security/advisories/{doc['id']}", urgent=urgent,
                     push_body="Urgent security advisory. Please read it now." if urgent
                     else "There is a new security advisory.",
                     email={"subject": "Urgent security advisory", "heading": doc["title"],
                            "paragraphs": [doc.get("summary") or "", "Open the advisory to read what to do."],
                            "button_label": "Read the advisory"})
        await audit(svc, "advisory.published", actor=actor, org_id=None, target=doc["id"],
                    detail={"title": doc["title"], "severity": doc.get("severity"), "recipients": len(ids)})
    elif kind == "event":
        await notify(svc, "event.invitation", ids, title=f"You are invited: {doc['title']}",
                     body=(doc.get("description") or "")[:160], link=f"/news/events/{doc['id']}",
                     push_body="You are invited to an event.")
        await audit(svc, "event.published", actor=actor, org_id=None, target=doc["id"],
                    detail={"title": doc["title"], "recipients": len(ids)})
    await svc.hub.to_users(ids, {"type": "content.changed", "kind": kind, "id": doc["id"]})


async def dispatch_due(svc: Services, actor=None) -> int:
    """Announce everything that is published and due but has not been announced yet. Runs right
    after a staff member publishes, and every minute for items scheduled for later."""
    count = 0
    for kind, name in COLLECTIONS.items():
        coll = svc.db[name]
        due = await coll.find({"published": True, "publish_at": {"$lte": now()}, "notified_at": None},
                              {"_id": 0}).to_list(length=100)
        for doc in due:
            claimed = await coll.update_one({"id": doc["id"], "notified_at": None}, {"$set": {"notified_at": now()}})
            if claimed.modified_count == 1:
                await announce(svc, kind, doc, actor)
                count += 1
    return count
