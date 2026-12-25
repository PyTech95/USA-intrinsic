"""Smaller parts: helpers, the email safety checks, the article feed, storage, the limiter,
live updates in the browser, and the monthly report job."""
from datetime import datetime, timedelta, timezone

import pytest

from app.dashboard import service as dashboard
from app.errors import ApiError
from app.integrations.articles import WebsiteArticles, slugify, to_article
from app.services import LocalStorage, MemoryRateLimiter, assert_safe_email, email_layout
from app.util import (
    default_month,
    display_name,
    first_sentence,
    initials,
    iso,
    median,
    month_label,
    month_range,
    new_id,
    now,
    parse_iso,
    to_db,
)

API = "/api/v1"


def test_subject_comes_from_the_first_sentence():
    assert first_sentence("Outlook will not open. It started after lunch.") == "Outlook will not open"
    assert first_sentence("  My screen\n is black ") == "My screen"
    assert first_sentence("") == "Request"
    long = first_sentence("The accounting program shows an error about a missing licence file every time "
                          "I try to print the monthly statement for the partners")
    assert len(long) <= 81 and long.endswith("…") and " " in long


def test_names_times_and_months():
    assert display_name("Michael Rodriguez") == "Michael R." and display_name("Dana") == "Dana"
    assert display_name("") == "Service Desk" and display_name("Ana Maria de Souza") == "Ana S."
    assert initials("Michael Rodriguez") == "MR" and initials("M. Chen") == "MC" and initials("") == "?"
    assert median([]) is None and median([4, 30, 9]) == 9 and median([1, 2, 3, 4]) == 2.5
    assert month_label(2026, 11) == "November 2026"
    # New York is UTC-5 in December: the month starts at 05:00 UTC.
    start, end = month_range(2026, 12, "America/New_York")
    assert start == datetime(2026, 12, 1, 5) and end == datetime(2027, 1, 1, 5)
    # During the first seven days a report opens on last month.
    assert default_month("America/New_York", datetime(2026, 12, 3, 15, tzinfo=timezone.utc)) == (2026, 11)
    assert default_month("America/New_York", datetime(2026, 12, 9, 15, tzinfo=timezone.utc)) == (2026, 12)
    assert default_month("America/New_York", datetime(2027, 1, 2, 15, tzinfo=timezone.utc)) == (2026, 12)
    stored = to_db(datetime(2026, 12, 1, 9, 2, 3, 123456, tzinfo=timezone(timedelta(hours=-5))))
    assert stored == datetime(2026, 12, 1, 14, 2, 3, 123000) and iso(stored) == "2026-12-01T14:02:03.123000Z"
    assert parse_iso("2026-12-01T14:02:03.123Z") == stored
    with pytest.raises(ApiError):
        parse_iso("yesterday")
    assert now().tzinfo is None and now().microsecond % 1000 == 0


def test_emails_carry_no_forms_no_credential_requests_and_only_https_links():
    html, text = email_layout("Your sign-in code", ["Your code is 123456."], ("Open", "https://portal.example.test/x"))
    assert_safe_email("Your sign-in code", html)
    assert "Intrinsic Technology Group" in html and "We never ask for your password by email." in text
    assert "<img" not in html and "<script" not in html
    for bad_html in ('<form action="https://x.example"><input name="p"></form>', '<script>1</script>',
                     '<img src="https://x.example/pixel.gif">', '<a href="http://plain.example">x</a>',
                     '<a href="https://bit.ly/abc">x</a>', '<a href="javascript:alert(1)">x</a>',
                     "<p>Please reply with your password</p>"):
        with pytest.raises(ValueError):
            assert_safe_email("Subject", bad_html)
    assert_safe_email("Subject", '<a href="mailto:help@example.test">x</a><a href="tel:+12125550100">y</a>')
    assert_safe_email("Subject", '<a href="http://localhost:5173/x">local</a>', allow_http=True)
    escaped, _ = email_layout("<b>Heading</b>", ["<script>alert(1)</script>"])
    assert "<script>" not in escaped and "&lt;script&gt;" in escaped


async def test_rate_limiter_window():
    limiter = MemoryRateLimiter()
    assert [await limiter.hit("k", 3, 60) for _ in range(4)] == [True, True, True, False]
    assert await limiter.hit("other", 3, 60) is True
    await limiter.reset("k")
    assert await limiter.hit("k", 3, 60) is True
    assert await limiter.hit("short", 1, 0) is True and await limiter.hit("short", 1, 0) is True


async def test_storage_never_leaves_its_folder(tmp_path):
    store = LocalStorage(str(tmp_path / "files"))
    await store.put("org/2026/12/a.pdf", b"%PDF-1.7")
    assert await store.get("org/2026/12/a.pdf") == b"%PDF-1.7"
    for key in ("../outside.txt", "org/../../outside.txt", "/etc/passwd"):
        with pytest.raises(ValueError):
            store.path(key)
    await store.delete("org/2026/12/a.pdf")
    await store.delete("org/2026/12/a.pdf")                       # deleting twice is not an error
    assert not (tmp_path / "files" / "org/2026/12/a.pdf").exists()


def test_article_links_follow_the_website_rule():
    site, api = "https://intrinsicamerica.com", "https://intrinsicamerica.com/api"
    assert slugify("Managed IT vs. Co-Managed IT & You") == "managed-it-vs-co-managed-it-and-you"
    a = to_article({"id": 7, "title": " 5 Signs of a Fake Email ", "excerpt": "Short.", "read": "4 min read",
                    "image": "/images/x.webp", "category": "SECURITY"}, site, api)
    assert a == {"id": "7", "title": "5 Signs of a Fake Email", "excerpt": "Short.", "category": "SECURITY",
                 "date": None, "reading_time": "4 min read", "image": "https://intrinsicamerica.com/images/x.webp",
                 "url": "https://intrinsicamerica.com/blog/5-signs-of-a-fake-email"}
    explicit = to_article({"title": "Any title", "slug": "My Own Slug", "image": "abc123"}, site, api)
    assert explicit["url"].endswith("/blog/my-own-slug") and explicit["image"].endswith("/api/files/abc123")
    assert to_article({"title": "Kept", "image": "https://cdn.example/x.png"}, site, api)["image"] == \
        "https://cdn.example/x.png"
    assert to_article({"title": ""}, site, api) is None
    assert to_article({"title": "Draft", "published": False}, site, api) is None


async def test_article_feed_is_cached_and_survives_a_website_outage(world, client):
    org = await world.org()
    h = await world.login(await world.user(org))
    calls = {"n": 0, "fail": False}

    async def fetch(svc):
        calls["n"] += 1
        if calls["fail"]:
            raise RuntimeError("website is down")
        return [{"id": "a1", "title": "First article"}, "not-a-dict-is-skipped" and {"title": ""}]
    world.svc.article_fetcher = fetch
    world.svc.articles = WebsiteArticles()
    one = (await client.get(f"{API}/articles", headers=h)).json()
    two = (await client.get(f"{API}/articles", headers=h)).json()
    assert [a["title"] for a in one["items"]] == ["First article"] and one["stale"] is False
    assert calls["n"] == 1 and two["items"] == one["items"]                      # second call came from the cache
    world.svc.articles._at = now() - timedelta(minutes=16)                       # the cache has run out
    calls["fail"] = True
    stale = (await client.get(f"{API}/articles", headers=h)).json()
    assert stale["stale"] is True and [a["title"] for a in stale["items"]] == ["First article"]
    # After a restart the saved list is used while the website cannot be reached.
    world.svc.articles = WebsiteArticles()
    saved = (await client.get(f"{API}/articles", headers=h)).json()
    assert saved["stale"] is True and len(saved["items"]) == 1
    await world.db.cache.delete_many({})
    world.svc.articles = WebsiteArticles()
    assert (await client.get(f"{API}/articles", headers=h)).json() == {"items": [], "stale": True, "fetched_at": None}


async def test_inbox_mark_as_read(world, client):
    org = await world.org()
    h = await world.login(await world.user(org))
    for _ in range(3):
        await world.ticket(client, h)
    inbox = (await client.get(f"{API}/notifications", headers=h)).json()
    assert inbox["unread"] == 3 and (await client.get(f"{API}/me", headers=h)).json()["unread_notifications"] == 3
    one = await client.post(f"{API}/notifications/read", headers=h, json={"ids": [inbox["items"][0]["id"]]})
    assert one.json() == {"read": 1}
    rest = await client.post(f"{API}/notifications/read", headers=h, json={})
    assert rest.json() == {"read": 2}
    after = (await client.get(f"{API}/notifications", headers=h, params={"limit": 2})).json()
    assert after["unread"] == 0 and len(after["items"]) == 2 and after["next_cursor"]
    assert all(n["read_at"] for n in after["items"])
    someone_else = await world.login(await world.user(org))
    assert (await client.post(f"{API}/notifications/read", headers=someone_else,
                              json={"ids": [inbox["items"][1]["id"]]})).json() == {"read": 0}


async def test_live_updates_in_the_browser_use_the_cookie_and_check_the_origin(app, world, caplog):
    import logging
    import re

    from starlette.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect
    org = await world.org()
    user = await world.user(org)
    with TestClient(app) as browser:
        browser.post(f"{API}/auth/email-code/request", json={"email": user["email"]})
        code = re.search(r"Your code is (\d{6})", world.svc.mailer.outbox[-1]["text"]).group(1)
        signed = browser.post(f"{API}/auth/email-code/verify", json={
            "email": user["email"], "code": code, "device": {"id": "browser-0001", "platform": "web"}})
        assert signed.json()["status"] == "signed_in"
        csrf = {"X-CSRF-Token": signed.json()["csrf_token"]}
        with browser.websocket_connect(f"{API}/chat/ws", headers={"Origin": "http://localhost:5173"}) as ws:
            assert ws.receive_json() == {"type": "ready"}                      # no token message needed
            ticket = browser.post(f"{API}/tickets", headers=csrf,
                                  json={"category": "email", "description": "Outlook is closed."}).json()
            assert ticket["source"] == "portal"
            kinds = {ws.receive_json()["type"], ws.receive_json()["type"]}
            assert kinds == {"notification.new", "ticket.created"}
            ws.send_json({"type": "typing", "ticket_id": ticket["id"]})         # not sent back to the one who types
            ws.send_json({"type": "typing", "ticket_id": "not-mine"})          # ignored
            ws.send_json({"type": "ping"})
            assert ws.receive_json() == {"type": "pong"}
            # The portal's development server is reachable under two names for the same computer; both are accepted.
            with browser.websocket_connect(f"{API}/chat/ws", headers={"Origin": "http://127.0.0.1:5173"}) as second:
                assert second.receive_json() == {"type": "ready"}
            # Another website cannot open the live connection with this browser's cookie, and the log says why
            # (otherwise the only sign of a wrong PORTAL_URL is a portal that updates every 10 seconds).
            with caplog.at_level(logging.WARNING, logger="client_platform.live"), \
                    pytest.raises(WebSocketDisconnect) as refused, browser.websocket_connect(
                    f"{API}/chat/ws", headers={"Origin": "https://evil.example"}) as bad:
                bad.receive_json()
            assert refused.value.code == 4401
            assert any("Live connection refused" in r.getMessage() and "https://evil.example" in r.getMessage()
                       for r in caplog.records)
            # Signing out closes the live connection.
            assert browser.post(f"{API}/auth/sign-out", headers=csrf).status_code == 200
            with pytest.raises(WebSocketDisconnect):
                ws.send_json({"type": "ping"})
                ws.receive_json()


async def test_the_phone_app_beside_the_portal_keeps_its_own_identity(app, world):
    """One address can serve the portal and the phone app's browser preview (deploy/render). The browser
    then sends the portal's cookies with the app's calls and with its live connection too."""
    import re

    from starlette.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect
    org = await world.org()
    manager = await world.user(org, "manager")
    employee = await world.user(org)
    phone = await world.login(employee)                                        # the app's own token
    with TestClient(app) as browser:
        browser.post(f"{API}/auth/email-code/request", json={"email": manager["email"]})
        code = re.search(r"Your code is (\d{6})", world.svc.mailer.outbox[-1]["text"]).group(1)
        signed = browser.post(f"{API}/auth/email-code/verify", json={
            "email": manager["email"], "code": code, "device": {"id": "browser-0002", "platform": "web"}})
        assert signed.json()["status"] == "signed_in" and browser.cookies.get("cp_at")
        # Calls: the app's token wins over the portal's cookie.
        assert browser.get(f"{API}/me").json()["user"]["id"] == manager["id"]
        assert browser.get(f"{API}/me", headers=phone).json()["user"]["id"] == employee["id"]
        # Live connection: with ?auth=token the cookie is not used, the first message says who it is.
        origin = {"Origin": "http://localhost:5173"}
        with browser.websocket_connect(f"{API}/chat/ws?auth=token", headers=origin) as ws:
            ws.send_json({"type": "auth", "token": phone["Authorization"][7:]})
            assert ws.receive_json() == {"type": "ready"}
            ticket = browser.post(f"{API}/tickets", headers=phone,
                                  json={"category": "email", "description": "Outlook is closed."}).json()
            assert ticket["source"] == "app" and ticket["requester"]["id"] == employee["id"]
            ws.send_json({"type": "ping"})                                     # read up to the answer: never waits
            got = []
            while (signal := ws.receive_json())["type"] != "pong":
                got.append(signal["type"])
            assert set(got) == {"notification.new", "ticket.created"}          # the employee's own signals
        # The marker never lets a connection in on the cookie alone.
        with pytest.raises(WebSocketDisconnect) as refused, \
                browser.websocket_connect(f"{API}/chat/ws?auth=token", headers=origin) as nobody:
            nobody.send_json({"type": "auth", "token": "not-a-token"})
            nobody.receive_json()
        assert refused.value.code == 4401
        # Signing out in the app leaves the portal in the same browser signed in.
        out = browser.post(f"{API}/auth/sign-out", headers=phone)
        assert out.status_code == 200 and "set-cookie" not in out.headers
        assert browser.get(f"{API}/me", headers=phone).status_code == 401
        assert browser.get(f"{API}/me").json()["user"]["id"] == manager["id"]
        # "Sign out everywhere" from the app ends the app's sessions and leaves the browser's cookies alone.
        phone_again = await world.login(employee)
        everywhere = browser.post(f"{API}/auth/sessions/sign-out-all", headers=phone_again)
        assert everywhere.status_code == 200 and "set-cookie" not in everywhere.headers
        assert browser.get(f"{API}/me").json()["user"]["id"] == manager["id"]


async def test_monthly_job_creates_last_months_report_once(world, client, monkeypatch):
    org = await world.org()
    manager = await world.user(org, "manager")
    quiet_org = await world.org("No Requests Inc")
    await world.user(quiet_org, "manager")
    prev = now().replace(day=1) - timedelta(days=1)
    await world.db.tickets.insert_one({
        "id": new_id(), "number": 9001, "org_id": org["id"], "location_id": None, "requester_id": manager["id"],
        "category": "email", "subject": "Old", "description": "", "urgent": False, "status": "closed",
        "attachment_ids": [], "created_at": prev.replace(day=10, hour=15), "updated_at": prev,
        "first_response_at": prev.replace(day=10, hour=15, minute=6), "resolved_at": prev.replace(day=10, hour=16),
        "csat": None, "approval_status": None})
    # The job only works during the first five days of a month.
    monkeypatch.setattr(dashboard, "_local", lambda dt, tz: datetime(now().year, now().month, 9, 12,
                                                                     tzinfo=timezone.utc))
    assert await dashboard.monthly_job(world.svc) == 0
    monkeypatch.setattr(dashboard, "_local", lambda dt, tz: datetime(now().year, now().month, 2, 12,
                                                                     tzinfo=timezone.utc))
    assert await dashboard.monthly_job(world.svc) == 1
    assert await dashboard.monthly_job(world.svc) == 0
    doc = await world.db.documents.find_one({"kind": "monthly_report"})
    assert doc["org_id"] == org["id"] and doc["period"] == f"{prev.year:04d}-{prev.month:02d}"
    assert await world.db.documents.count_documents({"org_id": quiet_org["id"]}) == 0


async def test_retention_removes_old_request_files_and_old_audit_entries_only(world, client):
    from app.retention import purge
    from tests.conftest import png_bytes
    org = await world.org()
    h = await world.login(await world.user(org))

    async def upload():
        r = await client.post(f"{API}/files", files={"file": ("screen.png", png_bytes(), "image/png")}, headers=h)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    old_file, fresh_file, unused, vault = await upload(), await upload(), await upload(), await upload()
    ticket = await world.ticket(client, h, attachment_ids=[old_file, fresh_file])
    await world.db.attachments.update_one({"id": old_file}, {"$set": {"created_at": now() - timedelta(days=760)}})
    await world.db.attachments.update_one({"id": unused}, {"$set": {"created_at": now() - timedelta(days=8)}})
    await world.db.attachments.update_one({"id": vault}, {"$set": {"created_at": now() - timedelta(days=900),
                                                                   "document_id": "doc-1"}})
    await world.db.audit_log.insert_one({"id": new_id(), "at": now() - timedelta(days=760), "action": "sign_in",
                                         "actor_id": "x", "actor_kind": "client", "org_id": org["id"], "detail": {}})
    recent = await world.db.audit_log.count_documents({"at": {"$gt": now() - timedelta(days=1)}})
    old_path = (await world.db.attachments.find_one({"id": old_file}))["storage_path"]
    assert world.svc.storage.path(old_path).is_file()

    result = await purge(world.svc, {"attachments_months": 24, "audit_months": 24})
    assert result == {"files": 2, "audit_entries": 1}          # the 25-month-old file and the unused upload
    left = {a["id"] async for a in world.db.attachments.find({})}
    assert left == {fresh_file, vault}                                          # vault documents are never purged
    assert not world.svc.storage.path(old_path).exists()
    assert await world.db.audit_log.count_documents({"action": "sign_in", "actor_id": "x"}) == 0
    assert await world.db.audit_log.count_documents({"at": {"$gt": now() - timedelta(days=1)}}) == recent + 1
    assert await world.db.audit_log.count_documents({"action": "retention.purged"}) == 1
    # The request still opens, with the file that is left.
    detail = (await client.get(f"{API}/tickets/{ticket['id']}", headers=h)).json()
    assert [a["id"] for a in detail["attachments"]] == [fresh_file]
    assert await purge(world.svc, {"attachments_months": 24, "audit_months": 24}) == {"files": 0, "audit_entries": 0}


async def test_the_typing_signal_reaches_the_others_but_not_the_one_who_types():
    from app.services import Conn, Hub

    class Socket:
        def __init__(self):
            self.got = []

        async def send_json(self, event):
            self.got.append(event)

    def conn(user_id, kind="client", role="employee", org="org-a"):
        return Conn(ws=Socket(), user_id=user_id, session_id="s-" + user_id, org_id=org, kind=kind, role=role,
                    scope="org", location_ids=[])

    hub = Hub()
    requester, second_device = conn("u-requester"), conn("u-requester")
    technician, manager = conn("u-tech", kind="staff", role="technician", org=None), conn("u-manager", role="manager")
    colleague, stranger = conn("u-colleague"), conn("u-other-org", role="manager", org="org-b")
    for c in (requester, second_device, technician, manager, colleague, stranger):
        hub.add(c)
    ticket = {"id": "t-1", "org_id": "org-a", "requester_id": "u-requester", "location_id": None}
    event = {"type": "typing", "ticket_id": "t-1", "user_id": "u-requester"}
    sent = await hub.to_ticket(ticket, event, skip_user="u-requester")
    assert sent == 2 and technician.ws.got == [event] and manager.ws.got == [event]
    assert requester.ws.got == [] and second_device.ws.got == []          # not on any of the typist's own devices
    assert colleague.ws.got == [] and stranger.ws.got == []               # as before: only who may see the request
    # Without the exception everyone who may see the request is told, the requester included.
    assert await hub.to_ticket(ticket, {"type": "ticket.updated", "ticket_id": "t-1"}) == 4
