"""Requests from start to finish: get help, follow the steps, chat, files, approvals."""
import io

from PIL import Image

from app.files import inspect
from app.util import new_id, now
from tests.conftest import mp4_bytes, png_bytes

API = "/api/v1"


async def upload(client, headers, data: bytes, name: str, mime: str = "application/octet-stream", **params):
    return await client.post(f"{API}/files", files={"file": (name, data, mime)}, headers=headers, params=params)


# ------------------------------------------------------------------------------------ get help
async def test_get_help_creates_a_numbered_request_and_tells_the_right_people(world, client):
    org = await world.org()
    user = await world.user(org)
    tech = await world.staff("technician")
    h = await world.login(user)
    await world.push_token(user, h, client)
    world.svc.mailer.outbox.clear()
    t = await world.ticket(client, h, category="email",
                           description="Outlook closes when I open a large attachment. It started today.")
    assert t["number"] == 1001 and t["status"] == "received" and t["status_label"] == "Received"
    assert t["subject"] == "Outlook closes when I open a large attachment"
    assert t["category_label"] == "Email" and t["urgent"] is False and t["source"] == "app"
    assert t["location_name"] == "Main office" and t["requester"]["id"] == user["id"]
    assert [s["state"] for s in t["timeline"]] == ["current", "todo", "todo", "todo"]
    assert t["timeline"][0]["detail"] == "We have your request"
    assert t["can_cancel"] is True and t["can_confirm"] is False and t["can_rate"] is False
    assert t["priority"] is None and t["requester_email"] is None and t["external"] is None   # staff-only fields
    second = await world.ticket(client, h)
    assert second["number"] == 1002
    # The person who asked gets an email and an inbox entry; staff get an inbox entry, and no email
    # because the request is not urgent.
    subjects = [(m["to"], m["subject"]) for m in world.svc.mailer.outbox]
    assert (user["email"], "We have your request #1001") in subjects
    assert all(to != tech["email"] for to, _ in subjects)
    inbox = (await client.get(f"{API}/notifications", headers=h)).json()
    assert inbox["unread"] == 2 and inbox["items"][0]["title"] == "We have your request"
    staff_inbox = (await client.get(f"{API}/notifications", headers=await world.login(tech))).json()
    assert [n["title"] for n in staff_inbox["items"]] == ["New request", "New request"]


async def test_my_work_has_stopped_marks_the_request_urgent_and_emails_staff(world, client):
    org = await world.org()
    user, tech = await world.user(org), await world.staff("technician")
    h, hs = await world.login(user), await world.login(tech)
    world.svc.mailer.outbox.clear()
    normal = await world.ticket(client, h)
    urgent = await world.ticket(client, h, urgent=True, description="Nobody in the office can sign in.")
    assert urgent["urgent"] is True
    queue = (await client.get(f"{API}/staff/queue", headers=hs)).json()["items"]
    assert [q["id"] for q in queue] == [urgent["id"], normal["id"]]      # urgent first, although it is newer
    assert queue[0]["priority"] == "high" and queue[0]["requester_email"] == user["email"]
    to_staff = [m for m in world.svc.mailer.outbox if m["to"] == tech["email"]]
    assert [m["subject"] for m in to_staff] == [f"Urgent request: #{urgent['number']}"]
    assert "sign in" not in to_staff[0]["text"]          # details are not sent by email
    counts = (await client.get(f"{API}/staff/queue/counts", headers=hs)).json()
    assert counts["open"] == 2 and counts["urgent"] == 1 and counts["unassigned"] == 2 and counts["mine"] == 0


async def test_the_same_request_sent_twice_by_the_offline_outbox_is_created_once(world, client):
    org = await world.org()
    h = await world.login(await world.user(org))
    one = await world.ticket(client, h, client_ref="outbox-item-0001")
    two = await world.ticket(client, h, client_ref="outbox-item-0001")
    assert one["id"] == two["id"]
    assert await world.db.tickets.count_documents({}) == 1


async def test_request_form_validation_and_hourly_limit(world, client):
    org = await world.org()
    h = await world.login(await world.user(org))
    bad = await client.post(f"{API}/tickets", headers=h, json={"category": "not-a-category", "description": "Hello"})
    assert bad.status_code == 422 and bad.json()["code"] == "invalid_input" and "detail" in bad.json()
    short = await client.post(f"{API}/tickets", headers=h, json={"category": "email", "description": "x"})
    assert short.status_code == 422
    for _ in range(20):
        await world.ticket(client, h)
    r = await client.post(f"{API}/tickets", headers=h, json={"category": "email", "description": "One more."})
    assert r.status_code == 429 and r.json()["code"] == "too_many_requests"


async def test_device_on_file_and_typed_device_and_call_me_back(world, client):
    org = await world.org()
    user = await world.user(org)
    h = await world.login(user)
    asset_id = new_id()
    await world.db.assets.insert_one({"id": asset_id, "org_id": org["id"], "label": "LT-0042", "os": "Windows 11",
                                      "assigned_user_id": user["id"], "created_at": now()})
    devices = (await client.get(f"{API}/tickets/devices", headers=h)).json()["items"]
    assert devices == [{"id": asset_id, "label": "LT-0042", "os": "Windows 11"}]
    on_file = await world.ticket(client, h, device_asset_id=asset_id)
    assert on_file["device"] == {"label": "LT-0042", "os": "Windows 11", "source": "on_file"}
    typed = await world.ticket(client, h, device_label="  Front desk PC ")
    assert typed["device"] == {"label": "Front desk PC", "os": None, "source": "typed"}
    cb = await world.ticket(client, h, callback_phone="212-555-0142", callback_when="After 2 pm")
    assert cb["callback"] == {"phone": "212-555-0142", "when": "After 2 pm"}
    await world.db.organizations.update_one({"id": org["id"]}, {"$set": {"features.call_me_back": False}})
    off = await world.ticket(client, h, callback_phone="212-555-0142")
    assert off["callback"] is None


# ------------------------------------------------------------------------------- the life of a request
async def test_full_life_of_a_request(world, client):
    org = await world.org()
    user = await world.user(org)
    tech = await world.staff("technician", name="Michael Rodriguez")
    h, hs = await world.login(user), await world.login(tech)
    await world.push_token(user, h, client)
    t = await world.ticket(client, h, description="The printer on floor 2 prints blank pages.")
    tid, n = t["id"], t["number"]
    world.svc.pusher.sent.clear()
    world.svc.mailer.outbox.clear()

    a = (await client.post(f"{API}/staff/tickets/{tid}/assign-me", headers=hs)).json()
    assert a["status"] == "assigned" and a["assignee"]["name"] == "Michael Rodriguez" and a["first_response_at"]
    mine = (await client.get(f"{API}/tickets/{tid}", headers=h)).json()
    assert mine["assignee"] == {"id": tech["id"], "name": "Michael R.", "initials": "MR",
                                "role_label": "Service Desk"}
    assert mine["timeline"][1] == {"key": "assigned", "label": "Assigned", "at": mine["timeline"][1]["at"],
                                   "detail": "Michael R., Service Desk", "state": "current"}
    assert mine["can_cancel"] is True

    w = await client.patch(f"{API}/staff/tickets/{tid}", headers=hs,
                           json={"status": "in_progress", "note": "Replacing the toner"})
    assert w.status_code == 200 and w.json()["status"] == "in_progress"
    mine = (await client.get(f"{API}/tickets/{tid}", headers=h)).json()
    assert mine["status_label"] == "In progress" and mine["timeline"][2]["detail"] == "Replacing the toner"
    assert mine["timeline"][2]["label"] == "Working on it" and mine["can_cancel"] is False
    assert (await client.post(f"{API}/tickets/{tid}/cancel", headers=h)).json()["code"] == "already_started"

    wait = await client.patch(f"{API}/staff/tickets/{tid}", headers=hs, json={"status": "waiting_on_client"})
    assert wait.json()["status_label"] == "Waiting for you"
    assert (await client.post(f"{API}/tickets/{tid}/messages", headers=h, json={"text": "It is the HP one."})
            ).status_code == 201
    assert (await client.get(f"{API}/tickets/{tid}", headers=h)).json()["status"] == "in_progress"

    early = await client.post(f"{API}/tickets/{tid}/confirm", headers=h, json={"works": True})
    assert early.status_code == 409 and early.json()["code"] == "not_resolved"
    done = await client.patch(f"{API}/staff/tickets/{tid}", headers=hs, json={"status": "resolved"})
    assert done.json()["status"] == "resolved" and done.json()["resolved_at"]
    mine = (await client.get(f"{API}/tickets/{tid}", headers=h)).json()
    assert mine["can_confirm"] is True and mine["timeline"][3]["detail"] == "You confirm that it works"
    assert (user["email"], f"Your request #{n} is resolved") in [(m["to"], m["subject"])
                                                                for m in world.svc.mailer.outbox]

    # Lock-screen-safe push: general sentences only, never the subject or any detail.
    bodies = [m["body"] for m in world.svc.pusher.sent]
    assert bodies == [f"Update on your request #{n}", f"Update on your request #{n}",
                      f"Update on your request #{n}", f"Your request #{n} is resolved. Please confirm."]
    assert all("printer" not in b.lower() and "toner" not in b.lower() for b in bodies)
    assert all(m["title"] == "Intrinsic Technology Group" for m in world.svc.pusher.sent)

    too_soon = await client.post(f"{API}/tickets/{tid}/rating", headers=h, json={"score": 5})
    assert too_soon.status_code == 409 and too_soon.json()["code"] == "not_closed"
    closed = (await client.post(f"{API}/tickets/{tid}/confirm", headers=h, json={"works": True})).json()
    assert closed["status"] == "closed" and closed["can_rate"] is True and closed["can_confirm"] is False
    assert closed["timeline"][3]["detail"] == "You confirmed that it works"
    assert all(s["state"] == "done" for s in closed["timeline"])
    rated = (await client.post(f"{API}/tickets/{tid}/rating", headers=h,
                               json={"score": 5, "comment": " Fast and friendly. "})).json()
    assert rated["csat"]["score"] == 5 and rated["csat"]["comment"] == "Fast and friendly." and not rated["can_rate"]
    again = await client.post(f"{API}/tickets/{tid}/rating", headers=h, json={"score": 1})
    assert again.status_code == 409 and again.json()["code"] == "already_rated"
    assert (await client.post(f"{API}/tickets/{tid}/rating", headers=h, json={"score": 6})).status_code == 422
    closed_chat = await client.post(f"{API}/tickets/{tid}/messages", headers=h, json={"text": "Thanks!"})
    assert closed_chat.status_code == 409 and closed_chat.json()["code"] == "request_closed"
    listed = (await client.get(f"{API}/tickets?status=closed", headers=h)).json()["items"]
    assert [x["id"] for x in listed] == [tid]
    assert (await client.get(f"{API}/tickets", headers=h)).json()["items"] == []
    kinds = [e["type"] for e in closed["events"]]
    assert kinds[0] == "created" and "assigned" in kinds and kinds.count("status") >= 4
    audit = await world.db.audit_log.find({"action": "ticket.status_changed"}).to_list(length=20)
    assert len(audit) == 3 and all(a["actor_id"] == tech["id"] for a in audit)


async def test_still_not_working_reopens_the_request(world, client):
    org = await world.org()
    user, tech = await world.user(org), await world.staff("technician")
    h, hs = await world.login(user), await world.login(tech)
    t = await world.ticket(client, h)
    await client.post(f"{API}/staff/tickets/{t['id']}/assign-me", headers=hs)
    await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs, json={"status": "resolved"})
    r = (await client.post(f"{API}/tickets/{t['id']}/confirm", headers=h, json={"works": False})).json()
    assert r["status"] == "in_progress" and r["resolved_at"] is None and r["can_confirm"] is False
    assert "reopened" in [e["type"] for e in r["events"]]
    inbox = (await client.get(f"{API}/notifications", headers=hs)).json()["items"]
    assert inbox[0]["title"] == "Still not working"


async def test_only_the_person_who_asked_can_confirm_rate_or_cancel(world, client):
    org = await world.org()
    employee, manager = await world.user(org), await world.user(org, "manager")
    tech = await world.staff("technician")
    h, hm, hs = await world.login(employee), await world.login(manager), await world.login(tech)
    t = await world.ticket(client, h)
    assert (await client.get(f"{API}/tickets/{t['id']}", headers=hm)).json()["can_cancel"] is False
    assert (await client.post(f"{API}/tickets/{t['id']}/cancel", headers=hm)).status_code == 403
    await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs, json={"status": "resolved"})
    assert (await client.post(f"{API}/tickets/{t['id']}/confirm", headers=hm, json={"works": True})
            ).status_code == 403
    await client.post(f"{API}/tickets/{t['id']}/confirm", headers=h, json={"works": True})
    assert (await client.post(f"{API}/tickets/{t['id']}/rating", headers=hm, json={"score": 5})).status_code == 403


async def test_cancel_before_work_starts(world, client):
    org = await world.org()
    h = await world.login(await world.user(org))
    t = await world.ticket(client, h)
    c = (await client.post(f"{API}/tickets/{t['id']}/cancel", headers=h)).json()
    assert c["status"] == "cancelled" and c["status_label"] == "Cancelled" and c["can_cancel"] is False
    assert c["timeline"][-1]["key"] == "cancelled" and c["timeline"][-1]["detail"] == "Cancelled by the requester"


async def test_resolved_requests_close_by_themselves_after_the_set_days(world, client):
    from datetime import timedelta

    from app.tickets.service import auto_close
    org = await world.org()
    user, tech = await world.user(org), await world.staff("technician")
    h, hs = await world.login(user), await world.login(tech)
    old, fresh = await world.ticket(client, h), await world.ticket(client, h)
    for t in (old, fresh):
        await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs, json={"status": "resolved"})
    await world.db.tickets.update_one({"id": old["id"]}, {"$set": {"resolved_at": now() - timedelta(days=6)}})
    assert await auto_close(world.svc, 5) == 1
    closed = (await client.get(f"{API}/tickets/{old['id']}", headers=h)).json()
    assert closed["status"] == "closed" and closed["timeline"][3]["detail"] == "Closed" and closed["can_rate"]
    assert (await client.get(f"{API}/tickets/{fresh['id']}", headers=h)).json()["status"] == "resolved"


# ------------------------------------------------------------------------------------------- chat
async def test_chat_between_client_and_service_desk(world, client):
    org = await world.org()
    user = await world.user(org, name="Sarah Patel")
    tech = await world.staff("technician", name="Michael Rodriguez")
    h, hs = await world.login(user), await world.login(tech)
    await world.push_token(user, h, client)
    t = await world.ticket(client, h, description="The shared drive is not showing.")
    tid = t["id"]
    empty = await client.post(f"{API}/tickets/{tid}/messages", headers=h, json={"text": "   "})
    assert empty.status_code == 400 and empty.json()["code"] == "empty_message"
    m1 = (await client.post(f"{API}/tickets/{tid}/messages", headers=h, json={"text": "It worked yesterday."})).json()
    assert m1["mine"] is True and m1["seen"] is False and m1["sender"]["kind"] == "client"
    queue = (await client.get(f"{API}/staff/queue", headers=hs)).json()["items"]
    assert queue[0]["unread"] == 1
    assert [x["id"] for x in (await client.get(f"{API}/staff/inbox", headers=hs)).json()] == [tid]

    world.svc.pusher.sent.clear()
    m2 = (await client.post(f"{API}/tickets/{tid}/messages", headers=hs,
                            json={"text": "Please restart and try again."})).json()
    assert m2["sender"]["name"] == "Michael Rodriguez"                 # staff see full names
    assert world.svc.pusher.sent[-1]["body"] == f"New message about your request #{t['number']}"
    assert "restart" not in str(list(world.svc.pusher.sent))           # the message text is not on the lock screen
    detail = (await client.get(f"{API}/tickets/{tid}", headers=h)).json()
    assert detail["unread"] == 1 and detail["first_response_at"] is not None
    msgs = (await client.get(f"{API}/tickets/{tid}/messages", headers=h)).json()
    assert [m["text"] for m in msgs] == ["It worked yesterday.", "Please restart and try again."]
    assert msgs[1]["sender"] == {"id": tech["id"], "name": "Michael R.", "kind": "staff", "initials": "MR"}
    assert msgs[1]["mine"] is False
    newer = (await client.get(f"{API}/tickets/{tid}/messages", headers=h,
                              params={"after": msgs[0]["created_at"]})).json()
    assert [m["id"] for m in newer] == [m2["id"]]

    assert (await client.post(f"{API}/tickets/{tid}/read", headers=h)).json() == {"read": 1}
    assert (await client.get(f"{API}/tickets/{tid}", headers=h)).json()["unread"] == 0
    seen = (await client.get(f"{API}/tickets/{tid}/messages", headers=hs)).json()
    assert seen[1]["seen"] is True and seen[0]["seen"] is False
    await client.post(f"{API}/tickets/{tid}/read", headers=hs)
    assert (await client.get(f"{API}/staff/inbox", headers=hs)).json() == []
    assert (await client.get(f"{API}/tickets/{tid}/messages", headers=h)).json()[0]["seen"] is True


async def test_internal_notes_never_reach_a_client(world, client):
    org = await world.org()
    user, manager = await world.user(org), await world.user(org, "executive")
    tech = await world.staff("technician")
    h, hm, hs = await world.login(user), await world.login(manager), await world.login(tech)
    await world.push_token(user, h, client)
    t = await world.ticket(client, h)
    secret = "INTERNAL-ONLY: user shared a password by phone"
    world.svc.pusher.sent.clear()
    world.svc.mailer.outbox.clear()
    before = (await client.get(f"{API}/notifications", headers=h)).json()["items"]
    r = await client.post(f"{API}/staff/tickets/{t['id']}/notes", headers=hs, json={"text": secret})
    assert r.status_code == 200
    staff_view = (await client.get(f"{API}/tickets/{t['id']}", headers=hs)).json()
    assert [e["text"] for e in staff_view["events"] if e["type"] == "note"] == [secret]
    for headers in (h, hm):
        detail = await client.get(f"{API}/tickets/{t['id']}", headers=headers)
        messages = await client.get(f"{API}/tickets/{t['id']}/messages", headers=headers)
        listing = await client.get(f"{API}/tickets?status=all", headers=headers)
        inbox = await client.get(f"{API}/notifications", headers=headers)
        home = await client.get(f"{API}/me/home", headers=headers)
        for resp in (detail, messages, listing, inbox, home):
            assert resp.status_code == 200 and "INTERNAL-ONLY" not in resp.text
        assert all(e["visibility"] == "client" for e in detail.json()["events"])
    assert (await client.get(f"{API}/notifications", headers=h)).json()["items"] == before   # nothing new
    assert not world.svc.pusher.sent and not world.svc.mailer.outbox
    assert (await client.post(f"{API}/staff/tickets/{t['id']}/notes", headers=h, json={"text": "x"})
            ).status_code == 403


async def test_files_in_a_request_and_in_the_chat(world, client):
    org = await world.org()
    user, tech = await world.user(org), await world.staff("technician")
    h, hs = await world.login(user), await world.login(tech)
    shot = (await upload(client, h, png_bytes(), "screen.png")).json()
    t = await world.ticket(client, h, attachment_ids=[shot["id"]])
    assert [a["id"] for a in t["attachments"]] == [shot["id"]] and t["attachments"][0]["kind"] == "image"
    assert t["timeline"][0]["detail"] == "We have your request and your photo"
    # A file can be attached once.
    again = await client.post(f"{API}/tickets/{t['id']}/messages", headers=h,
                              json={"attachment_ids": [shot["id"]]})
    assert again.status_code == 400 and again.json()["code"] == "bad_attachment"
    photo = (await upload(client, h, png_bytes(), "error.png")).json()
    m = (await client.post(f"{API}/tickets/{t['id']}/messages", headers=h, json={"attachment_ids": [photo["id"]]})
         ).json()
    assert m["text"] == "" and m["attachments"][0]["url"] == f"/api/v1/files/{photo['id']}"
    for headers in (h, hs):
        got = await client.get(m["attachments"][0]["url"], headers=headers)
        assert got.status_code == 200 and got.headers["content-type"] == "image/png"
        assert got.headers["x-content-type-options"] == "nosniff"
    # Staff attach a file for the client's organization.
    need_org = await upload(client, hs, png_bytes(), "fix.png")
    assert need_org.status_code == 400 and need_org.json()["code"] == "org_required"
    staff_file = (await upload(client, hs, png_bytes(), "fix.png", org_id=org["id"])).json()
    reply = await client.post(f"{API}/tickets/{t['id']}/messages", headers=hs,
                              json={"text": "See the steps.", "attachment_ids": [staff_file["id"]]})
    assert reply.status_code == 201
    assert (await client.get(f"/api/v1/files/{staff_file['id']}", headers=h)).status_code == 200


# ------------------------------------------------------------------------------------------ uploads
async def test_photo_position_data_is_removed(world, client):
    org = await world.org()
    h = await world.login(await world.user(org))
    original = png_bytes(with_gps=True)
    assert Image.open(io.BytesIO(original)).getexif().get_ifd(0x8825)       # the test photo really has GPS data
    r = await upload(client, h, original, "IMG_0042.JPG", "image/jpeg")
    assert r.status_code == 201 and r.json()["mime"] == "image/jpeg" and r.json()["name"] == "IMG_0042.JPG"
    stored = await client.get(r.json()["url"], headers=h)
    exif = Image.open(io.BytesIO(stored.content)).getexif()
    assert not exif.get_ifd(0x8825) and 0x010F not in exif and len(exif) == 0


async def test_only_listed_file_types_and_the_type_comes_from_the_content(world, client):
    org = await world.org()
    h = await world.login(await world.user(org))
    for data, name, mime in ((b"MZ\x90\x00" + bytes(200), "invoice.pdf", "application/pdf"),
                             (b"<html><script>alert(1)</script></html>", "photo.png", "image/png"),
                             (b"PK\x03\x04" + bytes(100), "notes.docx", "application/zip"),
                             (b"just some text", "readme.txt", "text/plain")):
        r = await upload(client, h, data, name, mime)
        assert r.status_code == 415 and r.json()["code"] == "file_type_not_allowed", name
    disguised = await upload(client, h, png_bytes(), "document.pdf", "application/pdf")
    assert disguised.status_code == 201 and disguised.json()["mime"] == "image/png"
    pdf = await upload(client, h, b"%PDF-1.7\n%test\n", "../../etc/policy.pdf", "application/pdf")
    assert pdf.status_code == 201 and pdf.json()["kind"] == "file" and pdf.json()["name"] == "policy.pdf"
    broken = await upload(client, h, b"\x89PNG\r\n\x1a\n" + b"not really a picture", "broken.png")
    assert broken.status_code == 415 and broken.json()["code"] == "file_unreadable"
    assert await world.db.attachments.count_documents({}) == 2
    stored = await world.db.attachments.find_one({"id": pdf.json()["id"]})
    assert stored["storage_path"].startswith(org["id"] + "/") and ".." not in stored["storage_path"]
    assert len(stored["sha256"]) == 64


async def test_video_up_to_60_seconds_and_voice_note_up_to_5_minutes(world, client):
    org = await world.org()
    h = await world.login(await world.user(org))
    ok = await upload(client, h, mp4_bytes(58.4), "clip.mp4")
    assert ok.status_code == 201 and ok.json()["kind"] == "video" and ok.json()["duration_seconds"] == 58.4
    long = await upload(client, h, mp4_bytes(75), "long.mp4")
    assert long.status_code == 413 and long.json()["detail"] == "Videos can be up to 60 seconds long."
    voice = await upload(client, h, mp4_bytes(240, video=False), "note.m4a")
    assert voice.status_code == 201 and voice.json()["kind"] == "audio" and voice.json()["mime"] == "audio/mp4"
    # An Android voice note is an MP4 container without a picture track: it counts as a voice note.
    android = mp4_bytes(200, video=False).replace(b"M4A ", b"mp42")
    assert (await upload(client, h, android, "voice.mp4")).json()["kind"] == "audio"
    too_long = await upload(client, h, mp4_bytes(360, video=False), "note.m4a")
    assert too_long.status_code == 413 and too_long.json()["detail"] == "Voice notes can be up to 5 minutes long."
    unreadable = await upload(client, h, b"\x00\x00\x00\x18ftypisom" + bytes(40), "x.mp4")
    assert unreadable.status_code == 415 and unreadable.json()["code"] == "file_unreadable"


async def test_size_limit_per_kind(world, client, monkeypatch):
    org = await world.org()
    h = await world.login(await world.user(org))
    monkeypatch.setitem(inspect.ALLOWED, "application/pdf", ("file", 1024))
    big = await upload(client, h, b"%PDF-1.7\n" + bytes(4000), "big.pdf")
    assert big.status_code == 413 and big.json()["code"] == "file_too_large"
    monkeypatch.setattr(inspect, "MAX_UPLOAD", 2048)
    huge = await upload(client, h, b"%PDF-1.7\n" + bytes(1024 * 1024 + 4000), "huge.pdf")
    assert huge.status_code == 413


async def test_virus_scan_hook_can_refuse_a_file(world, client, monkeypatch):
    from app.files import router as files_router

    def refuse(path):
        raise ValueError("test signature found")
    monkeypatch.setattr(files_router, "scan_for_viruses", refuse)
    org = await world.org()
    h = await world.login(await world.user(org))
    r = await upload(client, h, png_bytes(), "a.png")
    assert r.status_code == 415 and r.json()["code"] == "file_refused"
    assert await world.db.attachments.count_documents({}) == 0


# ---------------------------------------------------------------------------------------- approvals
async def test_employee_request_waits_for_a_manager_and_starts_after_a_yes(world, client):
    org = await world.org()
    employee = await world.user(org, name="Chris Morgan")
    manager = await world.user(org, "manager", name="Sarah Patel")
    tech = await world.staff("technician")
    h, hm, hs = await world.login(employee), await world.login(manager), await world.login(tech)
    await world.push_token(manager, hm, client)
    await world.push_token(employee, h, client)
    world.svc.pusher.sent.clear()
    world.svc.mailer.outbox.clear()
    r = await client.post(f"{API}/approvals/requests", headers=h,
                          json={"type": "software", "title": "Adobe Acrobat Pro", "details": "For signing contracts."})
    assert r.status_code == 201
    t = r.json()
    assert t["approval"]["status"] == "waiting" and t["status_label"] == "Waiting for approval"
    assert t["timeline"][0]["detail"] == "Waiting for approval before work starts"
    # The manager is told; the service desk does not see the request yet and cannot start it.
    assert world.svc.pusher.sent[0]["body"] == "A request is waiting for your approval."
    assert (manager["email"], "A request is waiting for your approval") in [
        (m["to"], m["subject"]) for m in world.svc.mailer.outbox]
    assert (await client.get(f"{API}/staff/queue", headers=hs)).json()["items"] == []
    waiting = (await client.get(f"{API}/staff/queue?status=waiting_approval", headers=hs)).json()["items"]
    assert [w["id"] for w in waiting] == [t["id"]]
    assert (await client.get(f"{API}/notifications", headers=hs)).json()["items"] == []
    blocked = await client.post(f"{API}/staff/tickets/{t['id']}/assign-me", headers=hs)
    assert blocked.status_code == 409 and blocked.json()["code"] == "waiting_for_approval"
    blocked = await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs, json={"status": "in_progress"})
    assert blocked.status_code == 409

    mine = (await client.get(f"{API}/approvals", headers=hm)).json()["items"]
    assert len(mine) == 1 and mine[0]["can_decide"] and mine[0]["type_label"] == "Software request"
    assert mine[0]["title"] == "Adobe Acrobat Pro" and mine[0]["requested_by"]["name"] == "Chris Morgan"
    assert mine[0]["ticket_number"] == t["number"]
    own = (await client.get(f"{API}/approvals", headers=h)).json()["items"]
    assert len(own) == 1 and own[0]["can_decide"] is False
    not_allowed = await client.post(f"{API}/approvals/{mine[0]['id']}/decide", headers=h, json={"approve": True})
    assert not_allowed.status_code == 403

    world.svc.pusher.sent.clear()
    yes = await client.post(f"{API}/approvals/{mine[0]['id']}/decide", headers=hm, json={"approve": True})
    assert yes.status_code == 200 and yes.json()["status"] == "approved" and yes.json()["can_decide"] is False
    assert yes.json()["decided_by"]["name"] == "Sarah Patel"
    assert world.svc.pusher.sent[0]["body"] == "Your request has been approved."
    final = await client.post(f"{API}/approvals/{mine[0]['id']}/decide", headers=hm, json={"approve": False})
    assert final.status_code == 409 and final.json()["code"] == "already_decided"
    queue = (await client.get(f"{API}/staff/queue", headers=hs)).json()["items"]
    assert [q["id"] for q in queue] == [t["id"]] and queue[0]["approval"]["status"] == "approved"
    assert (await client.post(f"{API}/staff/tickets/{t['id']}/assign-me", headers=hs)).status_code == 200
    detail = (await client.get(f"{API}/tickets/{t['id']}", headers=h)).json()
    assert "Approved by Sarah Patel" in [e["text"] for e in detail["events"]]
    assert (await client.get(f"{API}/approvals", headers=hm)).json()["items"] == []
    decided = (await client.get(f"{API}/approvals?status=decided", headers=hm)).json()["items"]
    assert [d["status"] for d in decided] == ["approved"]
    logged = await world.db.audit_log.find_one({"action": "approval.decided"})
    assert logged["actor_id"] == manager["id"] and logged["detail"]["decision"] == "approved"


async def test_decline_cancels_the_request_and_tells_the_requester(world, client):
    org = await world.org()
    employee, manager = await world.user(org), await world.user(org, "manager", name="Sarah Patel")
    tech = await world.staff("technician")
    h, hm, hs = await world.login(employee), await world.login(manager), await world.login(tech)
    t = (await client.post(f"{API}/approvals/requests", headers=h,
                           json={"type": "hardware", "title": "Second monitor"})).json()
    approval_id = t["approval"]["id"]
    no = await client.post(f"{API}/approvals/{approval_id}/decide", headers=hm,
                           json={"approve": False, "comment": "Not in this year's budget"})
    assert no.json()["status"] == "declined" and no.json()["comment"] == "Not in this year's budget"
    detail = (await client.get(f"{API}/tickets/{t['id']}", headers=h)).json()
    assert detail["status"] == "cancelled"
    assert detail["timeline"][-1]["detail"] == "Declined by Sarah Patel: Not in this year's budget"
    assert (await client.get(f"{API}/staff/queue", headers=hs)).json()["items"] == []
    assert (await client.get(f"{API}/staff/queue?status=waiting_approval", headers=hs)).json()["items"] == []
    inbox = (await client.get(f"{API}/notifications", headers=h)).json()["items"]
    assert inbox[0]["title"] == "Declined: Second monitor"
    assert (await client.get(f"{API}/notifications", headers=hs)).json()["items"] == []


async def test_new_employee_and_leaver_requests_from_a_manager_go_straight_to_the_service_desk(world, client):
    org = await world.org()
    manager, tech = await world.user(org, "manager"), await world.staff("technician")
    hm, hs = await world.login(manager), await world.login(tech)
    r = await client.post(f"{API}/onboarding/new-employee", headers=hm, json={
        "name": "Jordan Lee", "job_title": "Accountant", "department": "Finance", "start_date": "2027-01-04",
        "device_needed": "Laptop", "licenses": ["Microsoft 365"], "access_needed": "the finance share"})
    assert r.status_code == 201
    t = r.json()
    assert t["subject"] == "New employee: Jordan Lee" and t["category"] == "onboarding" and t["approval"] is None
    assert "Start date: Jan 04, 2027" in t["description"] and "Licenses: Microsoft 365" in t["description"]
    assert t["details"]["name"] == "Jordan Lee" and t["details"]["start_date"] == "2027-01-04"
    lv = await client.post(f"{API}/onboarding/leaver", headers=hm, json={
        "name": "Pat Doe", "last_day": "2027-01-29", "last_time": "5:00 pm", "forward_email_to": "office@example.test",
        "device_return": "Laptop and badge to the front desk"})
    assert lv.status_code == 201 and lv.json()["category"] == "offboarding"
    assert "Last day: Jan 29, 2027, 5:00 pm" in lv.json()["description"]
    queue = (await client.get(f"{API}/staff/queue", headers=hs)).json()["items"]
    assert {q["subject"] for q in queue} == {"New employee: Jordan Lee", "Leaver: Pat Doe"}
    bad = await client.post(f"{API}/onboarding/leaver", headers=hm, json={"name": "P", "last_day": "not-a-date"})
    assert bad.status_code == 422


async def test_named_approvers_and_office_approvers(world, client):
    org = await world.org()
    main, second = org["locations"][0]["id"], org["locations"][1]["id"]
    whole = await world.user(org, "executive")
    office = await world.user(org, "manager", scope="locations", location_ids=[second])
    employee = await world.user(org, location_ids=[main])
    h = await world.login(employee)
    t = (await client.post(f"{API}/approvals/requests", headers=h, json={"type": "access", "title": "Payroll share"}
                           )).json()
    approval = await world.db.approvals.find_one({"id": t["approval"]["id"]})
    assert approval["approver_ids"] == [whole["id"]]          # the manager of the other office is not asked
    assert t["category"] == "access"
    other_office = await client.post(f"{API}/approvals/{approval['id']}/decide", headers=await world.login(office),
                                     json={"approve": True})
    assert other_office.status_code == 403
    assert (await world.db.approvals.find_one({"id": approval["id"]}))["status"] == "waiting"
    # The organization names its approvers: only they are asked.
    await world.db.organizations.update_one({"id": org["id"]}, {"$set": {"approver_ids": [office["id"]]}})
    t2 = (await client.post(f"{API}/approvals/requests", headers=h, json={"type": "software", "title": "Visio"})
          ).json()
    approval2 = await world.db.approvals.find_one({"id": t2["approval"]["id"]})
    assert approval2["approver_ids"] == [office["id"]]
    not_named = await client.post(f"{API}/approvals/{approval2['id']}/decide", headers=await world.login(whole),
                                  json={"approve": True})
    assert not_named.status_code == 403
    # No manager or executive at all: nothing to wait for.
    solo_org = await world.org("Solo Practice")
    solo = await world.login(await world.user(solo_org))
    t3 = (await client.post(f"{API}/approvals/requests", headers=solo, json={"type": "software", "title": "Zoom"})
          ).json()
    assert t3["approval"] is None and t3["status_label"] == "Received"
