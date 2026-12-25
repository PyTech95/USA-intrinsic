"""One place that decides how each event reaches people: push, email, the in-app inbox
(the table in section 15 of the build brief).

Text that can appear on a lock screen stays general ("Update on your request #24817").
The details are in the in-app inbox, which is only readable after the app is unlocked.
"""
import logging

from ..config import COMPANY_NAME
from ..services import Services
from ..util import new_id, now

logger = logging.getLogger("client_platform")

# type -> push?, email? (True | False | "urgent"), in-app?, preference group (None = cannot be switched off)
RULES: dict[str, dict] = {
    "ticket.received":        {"push": False, "email": True,     "inapp": True,  "pref": "requests"},
    "ticket.updated":         {"push": True,  "email": False,    "inapp": True,  "pref": "requests"},
    "ticket.message":         {"push": True,  "email": False,    "inapp": True,  "pref": "messages"},
    "ticket.resolved":        {"push": True,  "email": True,     "inapp": True,  "pref": "requests"},
    "approval.waiting":       {"push": True,  "email": True,     "inapp": True,  "pref": "approvals"},
    "approval.decided":       {"push": True,  "email": False,    "inapp": True,  "pref": "approvals"},
    "notice.published":       {"push": True,  "email": False,    "inapp": True,  "pref": "notices"},
    "advisory.published":     {"push": True,  "email": "urgent", "inapp": True,  "pref": "advisories"},
    "event.invitation":       {"push": True,  "email": False,    "inapp": True,  "pref": "events"},
    "report.ready":           {"push": True,  "email": True,     "inapp": True,  "pref": "documents"},
    "document.added":         {"push": True,  "email": True,     "inapp": True,  "pref": "documents"},
    "signin.new_device":      {"push": False, "email": True,     "inapp": False, "pref": None},
    "user.invited":           {"push": False, "email": True,     "inapp": False, "pref": None},
    "verification.requested": {"push": True,  "email": False,    "inapp": True,  "pref": None},
    # Staff: the browser shows these through the live connection; email for urgent and security only.
    "staff.ticket.new":       {"push": False, "email": "urgent", "inapp": True,  "pref": None},
    "staff.message.new":      {"push": False, "email": False,    "inapp": True,  "pref": None},
    "staff.security_report":  {"push": False, "email": True,     "inapp": True,  "pref": None},
}

PREF_GROUPS = ("requests", "messages", "approvals", "notices", "advisories", "events", "documents")
DEFAULT_PREFS = {g: True for g in PREF_GROUPS}


def prefs_of(user: dict) -> dict:
    return {**DEFAULT_PREFS, **(user.get("notification_prefs") or {})}


async def notify(svc: Services, type_: str, user_ids, *, title: str, body: str, link: str,
                 push_body: str | None = None, email: dict | None = None, urgent: bool = False) -> None:
    """Send one event to a list of users.

    title/body: shown in the in-app inbox. push_body: the general lock-screen sentence.
    email: {"subject", "heading", "paragraphs", "button_label"}; the button opens `link` in the portal.
    """
    rule = RULES[type_]
    ids = list(dict.fromkeys(i for i in user_ids if i))
    if not ids:
        return
    users = await svc.db.users.find({"id": {"$in": ids}, "status": "active"}, {"_id": 0}).to_list(length=None)
    if type_ == "user.invited":  # an invited user is not active yet
        users = await svc.db.users.find({"id": {"$in": ids}}, {"_id": 0}).to_list(length=None)
    t = now()
    inbox, push_users, email_users = [], [], []
    for user in users:
        wanted = urgent or rule["pref"] is None or prefs_of(user).get(rule["pref"], True)
        if rule["inapp"]:
            inbox.append({"id": new_id(), "user_id": user["id"], "type": type_, "title": title, "body": body,
                          "link": link, "read_at": None, "created_at": t})
        if rule["push"] and wanted:
            push_users.append(user["id"])
        wants_email = rule["email"] is True or (rule["email"] == "urgent" and urgent)
        # An account a demo made for a named person carries that person's own address. A demo
        # must never send mail there, so such an account gets the in-app message only.
        named_in_demo = svc.settings.demo_mode and user.get("demo")
        if wants_email and wanted and email and not named_in_demo:
            email_users.append(user)
    if inbox:
        await svc.db.notifications.insert_many(inbox)
        await svc.hub.to_users([n["user_id"] for n in inbox],
                               {"type": "notification.new", "kind": type_, "title": title, "body": body, "link": link})
    if push_users:
        await svc.spawn(_push(svc, push_users, push_body or "You have a new update.", link, type_, urgent))
    for user in email_users:
        button = (email.get("button_label", "Open"), f"{svc.settings.portal_url.rstrip('/')}{link}")
        await svc.spawn(svc.mailer.send(user["email"], email["subject"], email["heading"],
                                        email["paragraphs"], button))


async def _push(svc: Services, user_ids: list[str], body: str, link: str, type_: str, urgent: bool) -> None:
    tokens = await svc.db.push_tokens.find({"user_id": {"$in": user_ids}}, {"_id": 0}).to_list(length=None)
    messages = [{"to": t["expo_token"], "title": COMPANY_NAME, "body": body, "sound": "default",
                 "channelId": "default", "priority": "high" if urgent else "default",
                 "data": {"link": link, "type": type_}} for t in tokens]
    dead = await svc.pusher.send(messages)
    if dead:
        await svc.db.push_tokens.delete_many({"expo_token": {"$in": dead}})


async def staff_ids(svc: Services, *, roles: tuple[str, ...] | None = None) -> list[str]:
    q: dict = {"kind": "staff", "status": "active"}
    if roles:
        q["role"] = {"$in": list(roles)}
    docs = await svc.db.users.find(q, {"_id": 0, "id": 1}).to_list(length=None)
    return [d["id"] for d in docs]


async def ticket_staff(svc: Services, ticket: dict) -> list[str]:
    """Who on the staff side hears about a request: its assignee, or everyone while unassigned."""
    if ticket.get("assignee_id"):
        return [ticket["assignee_id"]]
    return await staff_ids(svc)


async def audience_user_ids(svc: Services, audience: dict | None) -> list[str]:
    """Client users a notice, advisory or event is addressed to."""
    audience = audience or {"all": True}
    q: dict = {"kind": "client", "status": "active"}
    if not audience.get("all"):
        parts = []
        if audience.get("org_ids"):
            parts.append({"org_id": {"$in": audience["org_ids"]}})
        if audience.get("location_ids"):
            parts.append({"location_ids": {"$in": audience["location_ids"]}})
        if not parts:
            return []
        q["$or"] = parts
    docs = await svc.db.users.find(q, {"_id": 0, "id": 1}).to_list(length=None)
    return [d["id"] for d in docs]


def audience_query(org_id: str, location_ids: list[str]) -> dict:
    """Mongo filter: content addressed to everyone, to this organization, or to one of these offices."""
    return {"$or": [{"audience.all": True}, {"audience.org_ids": org_id},
                    {"audience.location_ids": {"$in": location_ids or []}}]}
