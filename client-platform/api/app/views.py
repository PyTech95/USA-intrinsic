"""Turn database documents into what a caller is allowed to see. Nothing leaves the API except
through these functions, so internal fields (token hashes, secrets, Mongo _id) never leak."""
from .models import CATEGORY_LABELS, OPEN_STATUSES, ROLE_LABELS, STATUS_LABELS
from .permissions import DEFAULT_FEATURES
from .util import display_name, initials, pub

APPROVAL_LABELS = {"new_employee": "New employee", "leaver": "Leaver", "software": "Software request",
                   "hardware": "Equipment request", "access": "Access request"}


def public_user(user: dict, org_name: str | None = None) -> dict:
    return pub({
        "id": user["id"], "name": user.get("name") or "", "email": user["email"], "phone": user.get("phone"),
        "job_title": user.get("job_title"), "kind": user["kind"], "role": user["role"],
        "role_label": ROLE_LABELS.get(user["role"], user["role"]), "scope": user.get("scope") or "org",
        "location_ids": user.get("location_ids") or [], "status": user["status"], "org_id": user.get("org_id"),
        "org_name": org_name, "second_factor": bool((user.get("totp") or {}).get("enabled")),
        "last_login_at": user.get("last_login_at"), "deletion_requested": bool(user.get("deletion_requested_at")),
    })


def public_org(org: dict) -> dict:
    return pub({
        "id": org["id"], "name": org["name"], "time_zone": org.get("time_zone") or "America/New_York",
        "locations": org.get("locations") or [], "features": {**DEFAULT_FEATURES, **(org.get("features") or {})},
        "is_demo": bool(org.get("is_demo")), "require_second_factor": org.get("require_second_factor", True),
    })


def staff_org(org: dict) -> dict:
    return pub({**public_org(org), "slug": org.get("slug"), "status": org.get("status", "active"),
                "allowed_email_domains": org.get("allowed_email_domains") or [],
                "entra_tenant_ids": org.get("entra_tenant_ids") or [],
                "account_manager_id": org.get("account_manager_id"), "created_at": org.get("created_at"),
                "integrations": org.get("integrations") or {}})


def public_attachment(att: dict) -> dict:
    return {"id": att["id"], "kind": att["kind"], "mime": att["mime"], "size": att["size"],
            "name": att.get("name"), "duration_seconds": att.get("duration_seconds"),
            "url": f"/api/v1/files/{att['id']}"}


def person_ref(user: dict | None, *, for_client: bool) -> dict | None:
    """A name for a timeline or a chat bubble. Clients see staff as 'Michael R.'."""
    if not user:
        return None
    name = user.get("name") or ""
    if for_client and user.get("kind") == "staff":
        name = display_name(name)
    return {"id": user["id"], "name": name}


def public_ticket(t: dict, *, viewer, users: dict, org: dict | None = None, attachments: dict | None = None,
                  unread: int = 0) -> dict:
    """viewer: the Ctx of the caller. users: {id: user doc} for requester and assignee."""
    for_client = not viewer.is_staff
    requester = users.get(t["requester_id"])
    assignee = users.get(t.get("assignee_id")) if t.get("assignee_id") else None
    loc = next((x for x in (org or {}).get("locations", []) if x["id"] == t.get("location_id")), None)
    waiting_approval = t.get("approval_status") == "waiting"
    is_requester = viewer.id == t["requester_id"]
    out = {
        "id": t["id"], "number": t["number"], "org_id": t["org_id"], "org_name": (org or {}).get("name"),
        "location_id": t.get("location_id"), "location_name": loc["name"] if loc else None,
        "requester": {"id": t["requester_id"], "name": (requester or {}).get("name") or "Former user"},
        "category": t["category"], "category_label": CATEGORY_LABELS.get(t["category"], t["category"]),
        "subject": t["subject"], "description": t.get("description") or "", "urgent": bool(t.get("urgent")),
        "status": t["status"],
        "status_label": "Waiting for approval" if waiting_approval and t["status"] == "received"
        else STATUS_LABELS.get(t["status"], t["status"]),
        "assignee": {"id": assignee["id"], "name": display_name(assignee.get("name", "")) if for_client
                     else assignee.get("name", ""), "initials": initials(assignee.get("name", "")),
                     "role_label": ROLE_LABELS.get(assignee.get("role"), "Service Desk")} if assignee else None,
        "device": t.get("device"),
        "attachments": [public_attachment(attachments[a]) for a in t.get("attachment_ids", [])
                        if attachments and a in attachments],
        "source": t.get("source", "app"), "created_at": t["created_at"], "updated_at": t["updated_at"],
        "first_response_at": t.get("first_response_at"), "resolved_at": t.get("resolved_at"),
        "closed_at": t.get("closed_at"), "csat": t.get("csat"),
        "approval": {"id": t["approval_id"], "status": t.get("approval_status")} if t.get("approval_id") else None,
        "callback": t.get("callback"), "unread": unread, "last_message_at": t.get("last_message_at"),
        "merged_into": t.get("merged_into_number"),
        "can_confirm": for_client and is_requester and t["status"] == "resolved",
        "can_rate": for_client and is_requester and t["status"] == "closed" and not t.get("csat"),
        "can_cancel": for_client and is_requester and t["status"] in ("received", "assigned"),
    }
    if not for_client:
        out.update({"priority": t.get("priority") or "normal", "requester_email": (requester or {}).get("email"),
                    "requester_phone": (requester or {}).get("phone"), "external": t.get("external")})
    return pub(out)


def timeline(t: dict, assignee: dict | None, attachments: dict | None = None) -> list[dict]:
    """The four steps a client follows, in client words."""
    kinds = {a["kind"] for a in (attachments or {}).values()}
    extra = " and your photo" if "image" in kinds else " and your video" if "video" in kinds \
        else " and your voice note" if "audio" in kinds else ""
    order = {"received": 0, "assigned": 1, "in_progress": 2, "waiting_on_client": 2, "resolved": 3, "closed": 4,
             "cancelled": -1}
    pos = order.get(t["status"], 0)
    closed = t["status"] == "closed"
    steps = [
        ("received", "Received", t["created_at"],
         "Waiting for approval before work starts" if t.get("approval_status") == "waiting"
         else f"We have your request{extra}"),
        ("assigned", "Assigned", t.get("assigned_at"),
         f"{display_name(assignee.get('name', ''))}, Service Desk" if assignee else None),
        ("in_progress", "Waiting for you" if t["status"] == "waiting_on_client" else "Working on it",
         t.get("started_at"), t.get("status_note")),
        ("resolved", "Resolved", t.get("resolved_at"),
         ("You confirmed that it works" if t.get("closed_by") == "client" else "Closed") if closed
         else "You confirm that it works"),
    ]
    out = []
    for i, (key, label, at, detail) in enumerate(steps):
        state = "done" if (pos > i or closed) else "current" if pos == i else "todo"
        out.append({"key": key, "label": label, "at": at if state != "todo" else None,
                    "detail": detail, "state": state})
    if t["status"] == "cancelled":
        out.append({"key": "cancelled", "label": "Cancelled", "at": t.get("closed_at"),
                    "detail": t.get("status_note"), "state": "current"})
    return pub(out)


def public_event(e: dict, users: dict, *, for_client: bool) -> dict:
    return pub({"id": e["id"], "type": e["type"], "text": e.get("text"), "created_at": e["created_at"],
                "actor": person_ref(users.get(e.get("actor_id")), for_client=for_client),
                "visibility": e.get("visibility", "client"), "data": e.get("data") or {}})


def public_message(m: dict, *, viewer, users: dict, attachments: dict | None = None) -> dict:
    sender = users.get(m["sender_id"]) or {"id": m["sender_id"], "name": "Former user", "kind": m["sender_kind"]}
    ref = person_ref(sender, for_client=not viewer.is_staff)
    others_read = [u for u in m.get("read_by", []) if u != m["sender_id"]]
    return pub({"id": m["id"], "ticket_id": m["ticket_id"],
                "sender": {**ref, "kind": m["sender_kind"], "initials": initials(sender.get("name", ""))},
                "text": m.get("text") or "",
                "attachments": [public_attachment(attachments[a]) for a in m.get("attachment_ids", [])
                                if attachments and a in attachments],
                "created_at": m["created_at"], "mine": m["sender_id"] == viewer.id, "seen": bool(others_read)})


def public_approval(a: dict, *, viewer, users: dict, ticket_number: int | None = None) -> dict:
    return pub({
        "id": a["id"], "type": a["type"], "type_label": APPROVAL_LABELS.get(a["type"], a["type"]),
        "title": a["title"], "summary": a.get("summary") or "", "payload": a.get("payload") or {},
        "requested_by": person_ref(users.get(a["requested_by"]), for_client=not viewer.is_staff)
        or {"id": a["requested_by"], "name": "Former user"},
        "status": a["status"],
        "decided_by": person_ref(users.get(a.get("decided_by")), for_client=not viewer.is_staff),
        "decided_at": a.get("decided_at"), "comment": a.get("comment"), "ticket_id": a.get("ticket_id"),
        "ticket_number": ticket_number, "created_at": a["created_at"],
        "can_decide": a["status"] == "waiting" and viewer.id in a.get("approver_ids", []),
    })


def is_open(status: str) -> bool:
    return status in OPEN_STATUSES
