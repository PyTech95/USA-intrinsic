"""Sample data for the demo (section 18 of the build brief).

    python -m app.seed.demo            reset the demo database and load the sample data
    python -m app.seed.demo --keep     add the sample organization if it is missing, change nothing else

Everything here is invented sample data on the reserved domain sampleclient.example. It is
labelled "Sample data" in the apps. No real client data is ever used.
"""
import asyncio
import hashlib
import io
import random
import sys
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from ..config import SAMPLE_EMAIL_DOMAIN, SAMPLE_ORG_SLUG, STAFF_SAMPLE_DOMAIN
from ..db import INDEXES
from ..permissions import DEFAULT_FEATURES
from ..services import Services
from ..util import aware, default_month, display_name, month_label, new_id, now, to_db

TZ = "America/New_York"
ZONE = ZoneInfo(TZ)
SHARED_DRIVE_NUMBER = 24817

SUBJECTS = [
    ("printer", "Cannot print to the front desk printer"), ("email", "Outlook will not open"),
    ("email", "Shared calendar is missing"), ("network", "Wi-Fi drops in the meeting room"),
    ("computer", "New monitor is not detected"), ("access", "Password expired"),
    ("computer", "Teams microphone is not working"), ("computer", "Laptop is very slow"),
    ("access", "Need access to the Marketing folder"), ("email", "Email on my phone stopped syncing"),
    ("network", "VPN will not connect from home"), ("computer", "Excel file will not open"),
    ("printer", "Scanner does not send to email"), ("computer", "Keyboard keys are sticking"),
    ("computer", "Software update keeps failing"), ("access", "Locked out of my account"),
    ("other", "Projector has no picture"), ("other", "Request for a second screen"),
    ("other", "Phone voicemail is full"), ("network", "Internet is slow this morning"),
]
# First-reply times in minutes for the 46 requests of the report month. Twenty of them are 9,
# so the median stays 9 even with the few open requests added.
REPLIES = [3, 4, 4, 5, 5, 6, 6, 7, 7, 7, 8, 8, 8] + [9] * 20 + [10, 10, 11, 11, 12, 12, 13, 14, 15, 17, 19, 22, 25]


def tiny_pdf(title: str, lines: list[str]) -> bytes:
    """A small valid PDF for the sample documents and invoices."""
    def esc(s: str) -> str:
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    parts = ["BT", "/F1 20 Tf", "72 720 Td", f"({esc(title)}) Tj", "/F1 11 Tf"]
    for line in lines:
        parts += ["0 -22 Td", f"({esc(line)}) Tj"]
    parts.append("ET")
    stream = "\n".join(parts).encode("latin-1", "replace")
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
            b"/Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, obj in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + obj + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    for off in offsets:
        out += b"%010d 00000 n \n" % off
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    return bytes(out)


def sample_screenshot() -> bytes:
    """A drawn "Access denied" window, used as the photo attached to the sample request."""
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGB", (1200, 760), "#dfe5ee")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 1200, 44], fill="#00388e")
    d.rounded_rectangle([250, 210, 950, 540], radius=14, fill="white", outline="#c8d2de", width=2)
    d.ellipse([300, 270, 380, 350], fill="#c0392b")
    d.line([322, 292, 358, 328], fill="white", width=8)
    d.line([358, 292, 322, 328], fill="white", width=8)
    try:
        big, small = ImageFont.load_default(size=34), ImageFont.load_default(size=22)
    except TypeError:  # older Pillow
        big = small = ImageFont.load_default()
    d.text((410, 272), "Access denied", fill="#1a1a2e", font=big)
    d.text((410, 322), "You do not have permission to open", fill="#4a5568", font=small)
    d.text((410, 352), "the shared drive. (Sample picture)", fill="#4a5568", font=small)
    d.rounded_rectangle([790, 460, 910, 505], radius=8, fill="#084c98")
    d.text((830, 470), "OK", fill="white", font=small)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _at(day: date, hour: int, minute: int) -> datetime:
    return to_db(datetime(day.year, day.month, day.day, hour, minute, tzinfo=ZONE))


def _business_days(start: date, end: date) -> list[date]:
    days, d = [], start
    while d <= end:
        if d.weekday() < 5:
            days.append(d)
        d += timedelta(days=1)
    return days


async def _store(svc: Services, org_id: str, data: bytes, mime: str, name: str, *, owner_id=None, ticket_id=None,
                 document_id=None) -> str:
    t = now()
    att_id = new_id()
    ext = {"application/pdf": "pdf", "image/png": "png"}[mime]
    key = f"{org_id}/sample/{att_id}.{ext}"
    await svc.storage.put(key, data)
    await svc.db.attachments.insert_one({
        "id": att_id, "org_id": org_id, "owner_id": owner_id, "kind": "file" if ext == "pdf" else "image",
        "mime": mime, "size": len(data), "storage_path": key, "sha256": hashlib.sha256(data).hexdigest(),
        "duration_seconds": None, "name": name, "ticket_id": ticket_id, "document_id": document_id,
        "created_at": t, "updated_at": t})
    return att_id


async def seed_demo(svc: Services, *, reset: bool = True, as_of: datetime | None = None) -> dict:
    db = svc.db
    if reset and svc.settings.is_production:
        raise RuntimeError("The demo seed never resets a production database. Use --keep.")
    if reset and not (svc.settings.is_local or svc.settings.demo_mode):
        # A reset empties every collection. A server that is not a demo may hold real requests.
        raise RuntimeError("The demo seed empties the database first, so it only runs where ENV=local or "
                           "DEMO_MODE=true. Use --keep to add the sample organization and delete nothing.")
    existing = await db.organizations.find_one({"slug": SAMPLE_ORG_SLUG}, {"_id": 0, "id": 1})
    if not reset and existing:
        return {"skipped": True, "reason": "The sample organization already exists."}
    if reset:
        for name in INDEXES:
            await db[name].delete_many({})
    rnd = random.Random(SHARED_DRIVE_NUMBER)
    t = as_of or now()
    today = aware(t).astimezone(ZONE)

    # ------------------------------------------------------------ organization and people
    org_id = new_id()
    ny, pat, bos = new_id(), new_id(), new_id()

    def user(name, email, kind, role, **extra):
        return {"id": new_id(), "org_id": org_id if kind == "client" else None, "kind": kind, "role": role,
                "scope": "org", "location_ids": [], "name": name, "email": email, "phone": None, "job_title": None,
                "status": "active",
                "totp": {"enabled": True, "secret_encrypted": svc.crypto.encrypt(svc.crypto.new_totp_secret()),
                         "last_counter": 0},
                "notification_prefs": {}, "last_login_at": None, "deleted_at": None,
                "created_at": t - timedelta(days=90), "updated_at": t, **extra}

    sarah = user("Sarah Patel", f"sarah.patel@{SAMPLE_EMAIL_DOMAIN}", "client", "manager",
                 location_ids=[ny], job_title="Office Manager")
    david = user("David Kim", f"david.kim@{SAMPLE_EMAIL_DOMAIN}", "client", "executive",
                 location_ids=[ny, pat, bos], job_title="Managing Director")
    chen = user("M. Chen", f"m.chen@{SAMPLE_EMAIL_DOMAIN}", "client", "employee",
                location_ids=[ny], job_title="Operations")
    gomez = user("R. Gomez", f"r.gomez@{SAMPLE_EMAIL_DOMAIN}", "client", "employee",
                 location_ids=[pat], job_title="Sales")
    rivera = user("A. Rivera", f"a.rivera@{SAMPLE_EMAIL_DOMAIN}", "client", "employee",
                  location_ids=[bos], job_title="Front Desk")
    michael = user("Michael R.", f"michael.r@{STAFF_SAMPLE_DOMAIN}", "staff", "technician", job_title="Service Desk")
    dana = user("Dana W.", f"dana.w@{STAFF_SAMPLE_DOMAIN}", "staff", "account_manager", job_title="Account Manager")
    alex = user("Alex P.", f"alex.p@{STAFF_SAMPLE_DOMAIN}", "staff", "administrator", job_title="Administrator")
    people = [sarah, david, chen, gomez, rivera]
    staff = [michael, dana, alex]
    # A demo for named people (DEMO_STAFF_ACCOUNTS): they sign in with their own address, and they
    # take the place of the sample staff, so the console shows their own office. Each sample part
    # goes to the first named account that can play it; a part nobody can play keeps its sample person.
    named = [user(a["name"], a["email"], "staff", a["role"], job_title=a["job_title"], demo=True)
             for a in svc.settings.demo_staff]
    if named:
        free = list(named)

        def play(sample, *roles):
            for role in roles:
                found = next((u for u in free if u["role"] == role), None)
                if found:
                    free.remove(found)
                    return found
            return sample

        michael = play(michael, "technician")                                  # works the sample requests
        dana = play(dana, "account_manager", "administrator")                  # the organization's account manager
        alex = play(alex, "administrator", "super_administrator")
        staff = list({u["id"]: u for u in [michael, dana, alex] + named}.values())
    technician_name = display_name(michael["name"])
    review = svc.settings.review_account_email.strip().lower()
    if review:
        # The store reviewers' account: a manager of the sample organization, nothing else.
        people.append({**user("App Review", review, "client", "manager", location_ids=[ny]),
                       "totp": {"enabled": False}})
    features = {**DEFAULT_FEATURES, **{k: True for k in DEFAULT_FEATURES}}
    await db.organizations.insert_one({
        "id": org_id, "name": "Sample Client LLC", "slug": SAMPLE_ORG_SLUG, "status": "active", "time_zone": TZ,
        "is_demo": True, "require_second_factor": True, "features": features,
        "locations": [{"id": ny, "name": "New York", "address": "Sample address, New York, NY", "phone": None},
                      {"id": pat, "name": "Paterson", "address": "Sample address, Paterson, NJ", "phone": None},
                      {"id": bos, "name": "Boston", "address": "Sample address, Boston, MA", "phone": None}],
        "allowed_email_domains": [SAMPLE_EMAIL_DOMAIN], "entra_tenant_ids": [],
        "account_manager_id": dana["id"], "approver_ids": [sarah["id"]], "integrations": {},
        "created_at": t - timedelta(days=90), "updated_at": t})
    await db.users.insert_many([dict(u) for u in people + (staff if reset or not await db.users.count_documents(
        {"kind": "staff"}) else [])])
    await db.settings.update_one({"key": "app"}, {"$setOnInsert": {
        "key": "app", "support_phone": "212-643-4808", "support_phone_label": "Call us"}}, upsert=True)
    audience = {"all": False, "org_ids": [org_id], "location_ids": []}

    # ------------------------------------------------------------ requests
    demo_day = today.date()
    if today.hour * 60 + today.minute < 9 * 60 + 40:
        demo_day -= timedelta(days=1)
    while demo_day.weekday() >= 5:
        demo_day -= timedelta(days=1)
    prev_day = demo_day - timedelta(days=1)
    while prev_day.weekday() >= 5:
        prev_day -= timedelta(days=1)
    year, month = default_month(TZ, t)
    m_start = date(year, month, 1)
    m_end = date(year + (month == 12), month % 12 + 1, 1)
    in_month = m_start <= demo_day < m_end
    last = min(demo_day - timedelta(days=1), m_end - timedelta(days=1))
    month_days = _business_days(m_start, last) or [m_start]
    before_days = _business_days(demo_day - timedelta(days=demo_day.weekday() + 49), m_start - timedelta(days=1))
    tickets: list[dict] = []

    def ticket(requester, category, subject, created, **extra):
        loc = (requester.get("location_ids") or [ny])[0]
        doc = {"id": new_id(), "number": 0, "org_id": org_id, "location_id": loc, "requester_id": requester["id"],
               "category": category, "subject": subject, "description": extra.pop("description", subject + "."),
               "urgent": False, "priority": "normal", "status": "received", "assignee_id": None, "assigned_at": None,
               "device": None, "attachment_ids": [], "source": "app", "first_response_at": None,
               "resolved_at": None, "closed_at": None, "csat": None, "details": None, "callback": None,
               "client_ref": None, "approval_id": None, "approval_status": None, "last_message_at": None,
               "external": {"system": "builtin", "id": None, "url": None, "sync_status": "not_needed",
                            "last_synced_at": None},
               "created_at": created, "updated_at": created, **extra}
        tickets.append(doc)
        return doc

    def closed(requester, category, subject, created, reply_minutes, rating):
        assigned = created + timedelta(minutes=reply_minutes)
        resolved = created + timedelta(minutes=max(reply_minutes + 12, rnd.randint(25, 230)))
        done = resolved + timedelta(minutes=rnd.randint(4, 80))
        return ticket(requester, category, subject, created, status="closed", assignee_id=michael["id"],
                      assigned_at=assigned, started_at=assigned + timedelta(minutes=rnd.randint(2, 9)),
                      first_response_at=assigned, resolved_at=resolved, closed_at=done, closed_by="client",
                      updated_at=done,
                      csat={"score": rating, "comment": None, "at": done + timedelta(minutes=2)} if rating else None)

    replies = REPLIES[:]
    rnd.shuffle(replies)
    ratings = [5] * 32 + [4] * 8 + [None] * 6
    rnd.shuffle(ratings)
    count_in_month = 45 if in_month else 46
    for i in range(count_in_month):
        day = month_days[i % len(month_days)]
        category, subject = SUBJECTS[i % len(SUBJECTS)]
        created = _at(day, rnd.randint(8, 15), rnd.randint(0, 59))
        closed(people[rnd.randrange(5)], category, subject, created, replies[i], ratings[i])
    for i in range(22 if before_days else 0):
        day = rnd.choice(before_days)
        category, subject = SUBJECTS[(i * 3) % len(SUBJECTS)]
        closed(people[rnd.randrange(5)], category, subject, _at(day, rnd.randint(8, 15), rnd.randint(0, 59)),
               rnd.choice([5, 7, 9, 12, 16]), rnd.choice([5, 5, 5, 4, None]))
    printer_created = _at(demo_day, 8, 5)
    printer = ticket(rivera, "printer", "Printer on floor 2", printer_created, status="closed",
                     description="The printer on floor 2 shows offline for everyone.", assignee_id=michael["id"],
                     assigned_at=printer_created + timedelta(minutes=replies[45]),
                     started_at=printer_created + timedelta(minutes=replies[45] + 4),
                     first_response_at=printer_created + timedelta(minutes=replies[45]),
                     resolved_at=_at(demo_day, 8, 40), closed_at=_at(demo_day, 8, 52), closed_by="client",
                     updated_at=_at(demo_day, 8, 52),
                     csat={"score": ratings[45], "comment": None, "at": _at(demo_day, 8, 54)}
                     if in_month and ratings[45] else None)
    shared = ticket(sarah, "access", "Cannot open shared drive", _at(demo_day, 9, 2), urgent=True, priority="high",
                    description='I get "access denied" on the shared drive since this morning.',
                    status="in_progress", assignee_id=michael["id"], assigned_at=_at(demo_day, 9, 6),
                    started_at=_at(demo_day, 9, 15), first_response_at=_at(demo_day, 9, 6),
                    status_note="Checking the folder permissions", last_message_at=_at(demo_day, 9, 25),
                    device={"label": "NYC-LT-014", "os": "Windows 11", "source": "on_file"},
                    updated_at=_at(demo_day, 9, 25))
    outlook = ticket(gomez, "email", "Outlook keeps asking for my password", _at(demo_day, 9, 20),
                     description="Outlook keeps asking for my password since the update.", status="assigned",
                     assignee_id=michael["id"], assigned_at=_at(demo_day, 9, 31),
                     first_response_at=_at(demo_day, 9, 31), updated_at=_at(demo_day, 9, 31))
    start_day = date(2027, 1, 4) if demo_day < date(2026, 12, 28) else demo_day + timedelta(days=10)
    employee_payload = {"name": "Jordan Lee", "job_title": "Accountant", "department": "Finance",
                        "start_date": start_day.isoformat(), "location_id": ny, "manager_name": "David Kim",
                        "device_needed": "Laptop", "licenses": ["Microsoft 365 license"],
                        "access_needed": "the Finance folder", "notes": ""}
    laptop = ticket(david, "onboarding", "New laptop for J. Lee", _at(prev_day, 15, 40),
                    description=f"Name: Jordan Lee\nDepartment: Finance\nStart date: {start_day:%b %d, %Y}\n"
                                "Device needed: Laptop\nLicenses: Microsoft 365 license\n"
                                "Access needed: the Finance folder",
                    details=employee_payload, approval_status="waiting", location_id=ny)
    editor = ticket(chen, "computer", "PDF editor for M. Chen", _at(demo_day, 8, 47),
                    description="I need a PDF editor to fill in and sign supplier forms.",
                    details={"type": "software", "title": "PDF editor for M. Chen"}, approval_status="waiting")
    tickets.sort(key=lambda d: d["created_at"])
    offset = SHARED_DRIVE_NUMBER - tickets.index(shared)
    base = svc.settings.ticket_number_base
    if not reset:
        # Beside existing requests the sample requests take the next free numbers, so nothing collides.
        last = await db.tickets.find_one({}, {"_id": 0, "number": 1}, sort=[("number", -1)])
        counter = await db.counters.find_one({"name": "ticket"}, {"_id": 0, "value": 1})
        highest = max(last["number"] if last else 0, base + int((counter or {}).get("value", 0)))
        offset = max(offset, highest + 1)
    for i, doc in enumerate(tickets):
        doc["number"] = offset + i
    shot = await _store(svc, org_id, sample_screenshot(), "image/png", "access-denied.png", owner_id=sarah["id"],
                        ticket_id=shared["id"])
    shared["attachment_ids"] = [shot]

    def approval(type_, title, summary, payload, requester, tk):
        doc = {"id": new_id(), "org_id": org_id, "type": type_, "title": title, "summary": summary,
               "payload": payload, "requested_by": requester["id"], "approver_ids": [sarah["id"]],
               "status": "waiting", "decided_by": None, "decided_at": None, "comment": None, "ticket_id": tk["id"],
               "created_at": tk["created_at"], "updated_at": tk["created_at"]}
        tk["approval_id"] = doc["id"]
        return doc

    approvals = [
        approval("new_employee", "Jordan Lee, Finance",
                 "Laptop · Microsoft 365 license · access to the Finance folder", employee_payload, david, laptop),
        approval("software", "PDF editor for M. Chen", "Requested by M. Chen, Operations · 1 license",
                 {"type": "software", "title": "PDF editor for M. Chen", "details": "1 license"}, chen, editor),
    ]
    await db.tickets.insert_many([dict(d) for d in tickets])
    await db.approvals.insert_many(approvals)
    # The counter only ever moves forward, so a number is never given twice.
    await db.counters.update_one({"name": "ticket"}, {"$max": {"value": tickets[-1]["number"] - base}}, upsert=True)

    def event(tk, type_, at, actor, text=None, data=None, visibility="client"):
        return {"id": new_id(), "ticket_id": tk["id"], "org_id": org_id, "type": type_, "visibility": visibility,
                "actor_id": actor["id"], "text": text, "data": data or {}, "created_at": at}

    events = [
        event(shared, "created", shared["created_at"], sarah, data={"source": "app"}),
        event(shared, "assigned", _at(demo_day, 9, 6), michael, data={"assignee_id": michael["id"]}),
        event(shared, "status", _at(demo_day, 9, 15), michael, "Checking the folder permissions",
              {"from": "assigned", "to": "in_progress"}),
        event(shared, "note", _at(demo_day, 9, 17), michael,
              "Permission group changed during last night's maintenance. Restoring access.", visibility="staff"),
        event(outlook, "created", outlook["created_at"], gomez, data={"source": "app"}),
        event(outlook, "assigned", _at(demo_day, 9, 31), michael, data={"assignee_id": michael["id"]}),
        event(laptop, "created", laptop["created_at"], david, data={"source": "portal"}),
        event(editor, "created", editor["created_at"], chen, data={"source": "app"}),
        event(printer, "created", printer["created_at"], rivera, data={"source": "app"}),
    ]
    await db.ticket_events.insert_many(events)

    def message(minute, sender, kind, text):
        return {"id": new_id(), "ticket_id": shared["id"], "org_id": org_id, "sender_id": sender["id"],
                "sender_kind": kind, "text": text, "attachment_ids": [],
                "read_by": [sarah["id"], michael["id"]], "created_at": _at(demo_day, 9, minute)}

    await db.messages.insert_many([
        message(16, michael, "staff", "Hi Sarah, I have your request. A permission changed last night. "
                                      "I am fixing it now."),
        message(18, sarah, "client", "Thank you. I need that folder for a 10 AM client call."),
        message(24, michael, "staff", "Done. Please open the shared drive again."),
        message(25, sarah, "client", "It opens. Thanks for the quick help!"),
    ])

    # ------------------------------------------------------------ news and security
    saturday = demo_day + timedelta(days=(5 - demo_day.weekday()) % 7 or 7)
    await db.notices.insert_one({
        "id": new_id(), "title": "Planned maintenance", "kind": "maintenance",
        "body": "Saturday 9 PM to 11 PM. Email may pause briefly while we update the mail servers. "
                "You do not need to do anything.",
        "starts_at": _at(saturday, 21, 0), "ends_at": _at(saturday, 23, 0), "audience": audience,
        "publish_at": t - timedelta(hours=3), "published": True, "notified_at": t, "created_by": dana["id"],
        "created_at": t - timedelta(hours=3), "updated_at": t})
    await db.advisories.insert_one({
        "id": new_id(), "title": "Fake Microsoft 365 sign-in emails: what to look for",
        "summary": "What to look for · 1 minute read", "severity": "important",
        "body": "Some emails pretend to come from Microsoft 365 and ask you to sign in again.\n\n"
                "What to look for:\n"
                "1. The sender address does not end in your company's or Microsoft's real address.\n"
                "2. The message says your mailbox is full or your password expires today.\n"
                "3. The link opens a sign-in page with an unusual web address.\n\n"
                "What to do: do not click the link and do not enter your password. "
                "Use Report a suspicious email in this app. If you already entered your password, "
                "call the service desk now.",
        "audience": audience, "publish_at": t - timedelta(days=1), "published": True, "notified_at": t,
        "created_by": dana["id"], "created_at": t - timedelta(days=1), "updated_at": t})
    webinar_day = demo_day + timedelta(days=14)
    await db.events.insert_one({
        "id": new_id(), "title": "Webinar: Cyber insurance readiness", "kind": "webinar",
        "starts_at": _at(webinar_day, 12, 0), "ends_at": _at(webinar_day, 12, 45),
        "description": "What insurers ask about your security, and how to prepare your answers. 45 minutes, online.",
        "location": "Online", "audience": audience, "publish_at": t - timedelta(days=2), "published": True,
        "notified_at": t, "created_by": dana["id"], "created_at": t - timedelta(days=2), "updated_at": t})
    kb = [("Set up work email on a new phone", "Email", ["email", "phone", "outlook", "mobile"],
           ["Install Outlook from your app store.", "Sign in with your work email address.",
            "Approve the sign-in on your authenticator."]),
          ("Reset my password", "Access", ["password", "reset", "locked", "sign-in"],
           ["Open the Microsoft 365 sign-in page and choose \"Forgot my password\".",
            "Confirm it is you with your authenticator, then choose a new password."]),
          ("Connect to office Wi-Fi", "Network", ["wifi", "wi-fi", "wireless", "internet", "network"],
           ["Open the Wi-Fi list on your device and choose the office network.",
            "Sign in with your work email address and password.", "Accept the certificate when your device asks."])]
    await db.kb_articles.insert_many([
        {"id": new_id(), "org_id": org_id, "title": title, "category": cat, "steps": steps, "body": None,
         "keywords": keys, "published": True, "helpful_yes": 0, "helpful_no": 0, "created_by": dana["id"],
         "created_at": t - timedelta(days=30), "updated_at": t} for title, cat, keys, steps in kb])
    if not await db.service_catalog.count_documents({}):
        notes = [{"key": "details", "label": "Tell us more", "type": "textarea", "required": False, "options": []}]
        when = [{"key": "when", "label": "When do you need it?", "type": "text", "required": False, "options": []}]
        catalog = [("Add a new employee", "Accounts, a device and access for someone who is joining."),
                   ("New office or office move", "Network, Wi-Fi, phones and equipment for a new or moved office."),
                   ("Security risk assessment", "A review of your security with a written list of findings."),
                   ("Cloud migration", "Move files, email or servers to the cloud with a plan and a timeline."),
                   ("AI readiness assessment", "A review of how ready your data and tools are for AI assistants.")]
        await db.service_catalog.insert_many([
            {"id": new_id(), "title": title, "description": desc, "form_fields": when + notes, "active": True,
             "order": i, "created_at": t, "updated_at": t} for i, (title, desc) in enumerate(catalog)])

    # ------------------------------------------------------------ documents and invoices
    prev_month = (m_start - timedelta(days=1)) if in_month else m_start
    prev_y, prev_m = (prev_month.year, prev_month.month) if in_month else (year, month)
    backup_day = demo_day - timedelta(days=11)

    async def document(title, period, category, lines, min_role="manager", kind="uploaded"):
        doc_id = new_id()
        att = await _store(svc, org_id, tiny_pdf(title, ["Sample Client LLC", *lines, "", "Sample document."]),
                           "application/pdf", f"{title}.pdf", document_id=doc_id)
        await db.documents.insert_one({"id": doc_id, "org_id": org_id, "category": category, "kind": kind,
                                       "title": title, "period": period, "attachment_id": att,
                                       "min_role": min_role, "created_at": t - timedelta(days=rnd.randint(1, 9)),
                                       "updated_at": t})

    report_title = f"Monthly service report, {month_label(prev_y, prev_m)}"
    made = False
    try:
        from ..dashboard.service import store_report
        org_doc = await db.organizations.find_one({"id": org_id}, {"_id": 0})
        await store_report(svc, org_doc, prev_y, prev_m, tell=False)
        made = True
    except Exception:  # noqa: BLE001 - no PDF library on this machine: use the small sample file
        made = False
    if not made:
        await document(report_title, f"{prev_y:04d}-{prev_m:02d}", "reports",
                       [month_label(prev_y, prev_m)], kind="monthly_report")
    await document("Backup test report", f"{backup_day:%b} {backup_day.day}, {backup_day:%Y}", "reports",
                   ["Last backup test: passed."])
    await document(f"Technology roadmap {demo_day.year + (demo_day.month > 6)}", "Updated this month", "reports",
                   ["Planned replacements and renewals by quarter."], min_role="executive")
    await document("Managed services agreement", None, "agreements", ["Sample agreement."], min_role="executive")
    await document("Acceptable use policy", None, "policies", ["Sample policy."])
    first_of = date(demo_day.year, demo_day.month, 1)
    month_before = (first_of - timedelta(days=1)).replace(day=1)
    month_after = (first_of + timedelta(days=32)).replace(day=1)
    for number, start, status in ((1029, month_before, "paid"), (1042, first_of, "paid"), (1057, month_after, "due")):
        inv_id = new_id()
        label = f"{start:%B %Y}"
        att = await _store(svc, org_id, tiny_pdf(f"Invoice {number}", ["Sample Client LLC", label, "",
                                                                       "Sample invoice. Not a real charge."]),
                           "application/pdf", f"invoice-{number}.pdf", document_id=inv_id)
        await db.invoices.insert_one({
            "id": inv_id, "org_id": org_id, "number": number, "period": label, "status": status,
            "issued_at": _at(start, 9, 0), "due_at": _at(start + timedelta(days=14), 9, 0),
            "paid_at": _at(start + timedelta(days=11), 9, 0) if status == "paid" else None, "attachment_id": att,
            "created_at": t, "updated_at": t})

    # ------------------------------------------------------------ devices, licenses, status
    assets = [
        {"label": "NYC-LT-014", "kind": "laptop", "os": "Windows 11", "assigned_user_id": sarah["id"],
         "location_id": ny, "purchased_at": _at(date(demo_day.year - 2, 3, 10), 9, 0),
         "warranty_end": _at(date(demo_day.year + 2, 3, 31), 9, 0)},
        {"label": "NYC-LT-009", "kind": "laptop", "os": "Windows 10", "assigned_user_id": gomez["id"],
         "location_id": pat, "purchased_at": _at(demo_day - timedelta(days=5 * 365 + 40), 9, 0)},
        {"label": "FS-01", "kind": "server", "os": "Windows Server 2016", "location_id": ny,
         "purchased_at": _at(date(demo_day.year - 4, 6, 1), 9, 0),
         "support_end": _at(demo_day + timedelta(days=18), 9, 0)},
        {"label": "Main office Wi-Fi", "kind": "network", "os": None, "location_id": ny,
         "note": "6 access points online"},
        {"label": "NYC-LT-021", "kind": "laptop", "os": "Windows 11", "assigned_user_id": chen["id"],
         "location_id": ny, "warranty_end": _at(date(demo_day.year + 1, 9, 30), 9, 0)},
        {"label": "BOS-LT-003", "kind": "laptop", "os": "Windows 11", "assigned_user_id": rivera["id"],
         "location_id": bos, "warranty_end": _at(date(demo_day.year + 1, 5, 31), 9, 0)},
    ]
    old = 0
    for i in range(52):
        prefix, loc = (("NYC", ny), ("PAT", pat), ("BOS", bos))[i % 3]
        item = {"label": f"{prefix}-{'LT' if i % 4 else 'PC'}-{100 + i}", "kind": "laptop" if i % 4 else "desktop",
                "os": "Windows 11", "location_id": loc}
        if old < 5 and i % 9 == 4:
            item["purchased_at"] = _at(demo_day - timedelta(days=5 * 365 + 20 + i), 9, 0)
            item["os"] = "Windows 10"
            old += 1
        else:
            item["purchased_at"] = _at(demo_day - timedelta(days=200 + i * 17), 9, 0)
            item["warranty_end"] = _at(demo_day + timedelta(days=200 + i * 21), 9, 0)
        assets.append(item)
    await db.assets.insert_many([{"id": new_id(), "org_id": org_id, "source": "sample", "created_at": t,
                                  "updated_at": t, **{"assigned_user_id": None, "note": None, "purchased_at": None,
                                                      "warranty_end": None, "support_end": None, **a}}
                                 for a in assets])
    renew = (first_of + timedelta(days=64)).replace(day=1)
    await db.licenses.insert_many([
        {"id": new_id(), "org_id": org_id, "name": "Microsoft 365", "seats": 50, "in_use": 48,
         "renews_at": _at(renew, 9, 0), "note": None, "source": "sample", "created_at": t, "updated_at": t},
        {"id": new_id(), "org_id": org_id, "name": "Firewall license", "seats": 1, "in_use": 1,
         "renews_at": _at(demo_day + timedelta(days=40), 9, 0), "note": None, "source": "sample",
         "created_at": t, "updated_at": t}])
    await db.security_snapshots.insert_one({
        "id": new_id(), "org_id": org_id, "at": _at(demo_day, 8, 0), "score": 92, "label": "Good",
        "action": "No action needed", "mfa_users": 48, "total_users": 50, "devices_up_to_date_percent": 96,
        "last_backup_test_at": _at(backup_day, 9, 0), "last_backup_test_passed": True})
    due = _at(m_end - timedelta(days=1) if in_month else demo_day + timedelta(days=20), 17, 0)
    await db.lessons.insert_many([
        {"id": new_id(), "title": "Spot a fake sign-in page", "summary": "Three things to check before you type "
         "your password.", "minutes": 3,
         "steps": ["Look at the web address. It must be your company's or Microsoft's real address.",
                   "Be careful when a page asks you to sign in right after you clicked a link in an email.",
                   "When you are not sure, close the page and open the site yourself from a bookmark."],
         "due_at": due, "audience": audience, "published": True, "created_at": t, "updated_at": t},
        {"id": new_id(), "title": "Think before you click a link", "summary": "How to check a link without "
         "opening it.", "minutes": 2,
         "steps": ["Rest your pointer on the link, or press and hold it on a phone, to see where it goes.",
                   "If the address looks unusual, do not open it.",
                   "Report the email with Report a suspicious email."],
         "due_at": due, "audience": audience, "published": True, "created_at": t, "updated_at": t}])
    q_year = demo_day.year + (demo_day.month >= 10)
    await db.roadmap_items.insert_many([
        {"id": new_id(), "org_id": org_id, "quarter": f"{q_year}-Q1", "order": 0, "status": "planned",
         "title": "Replace file server FS-01", "description": "Windows Server 2016 reaches the end of support. "
         "Move shared files to Microsoft 365.", "estimated_cost": 6500, "created_at": t, "updated_at": t},
        {"id": new_id(), "org_id": org_id, "quarter": f"{q_year}-Q2", "order": 0, "status": "planned",
         "title": "Replace 6 laptops", "description": "Laptops that are five years old or older.",
         "estimated_cost": 7800, "created_at": t, "updated_at": t},
        {"id": new_id(), "org_id": org_id, "quarter": f"{q_year}-Q3", "order": 0, "status": "planned",
         "title": "Renew firewall and review Wi-Fi coverage", "description": "Renewal and a check of all three "
         "offices.", "estimated_cost": 2400, "created_at": t, "updated_at": t}])
    await db.notifications.insert_many([
        {"id": new_id(), "user_id": sarah["id"], "type": "ticket.updated", "read_at": None,
         "title": f"{technician_name} is working on your request",
         "body": f"#{shared['number']} Cannot open shared drive",
         "link": f"/requests/{shared['id']}", "created_at": _at(demo_day, 9, 15)},
        {"id": new_id(), "user_id": sarah["id"], "type": "approval.waiting", "read_at": None,
         "title": "Waiting for your approval", "body": "Jordan Lee, Finance", "link": "/approvals",
         "created_at": laptop["created_at"]}])
    return {"organization": "Sample Client LLC", "requests": len(tickets),
            "report_month": month_label(year, month),
            "client_sign_in": [u["email"] for u in people],
            # Sample addresses only: a named person's own address is never printed or logged.
            "staff_sign_in": [u["email"] for u in staff if not u.get("demo")], "named_staff": len(named)}


async def _main() -> None:
    from ..config import get_settings
    from ..db import close_client, ensure_indexes, make_client
    from ..services import build_services
    settings = get_settings()
    settings.check()
    if settings.in_memory:
        raise SystemExit("MONGO_URL=memory:// keeps nothing. The API loads the sample data by itself at start "
                         "when DEMO_MODE=true.")
    client = make_client(settings)
    svc = build_services(settings, client[settings.db_name])
    svc.inline_tasks = True
    await ensure_indexes(svc.db)
    print(await seed_demo(svc, reset="--keep" not in sys.argv))
    await close_client(client)


if __name__ == "__main__":
    asyncio.run(_main())
