"""Tests for the form spam protection (inquiry_guard.py) and for the three public form endpoints
that use it. Runs against an in-memory database; no server, network or email is needed:

    cd backend && python -m pytest tests/test_inquiry_guard.py -n 0
"""
import asyncio
import io
import os
import time
from datetime import datetime, timedelta, timezone

import pytest

mongomock_motor = pytest.importorskip("mongomock_motor")

from fastapi import HTTPException                          # noqa: E402
from fastapi.testclient import TestClient                  # noqa: E402

import inquiry_guard                                       # noqa: E402
from inquiry_guard import InquiryGuard, Verdict, score_content, looks_random, count_links   # noqa: E402

BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
SITE = "https://intrinsicamerica.com"


def run(coro):
    return asyncio.run(coro)


def fresh_guard():
    return InquiryGuard(mongomock_motor.AsyncMongoMockClient()["intrinsic_test"], "unit-test-secret")


class FakeRequest:
    def __init__(self, headers=None, peer="127.0.0.1"):
        base = {"host": "intrinsicamerica.com", "origin": SITE, "user-agent": BROWSER}
        base.update({k.lower(): v for k, v in (headers or {}).items()})
        self.headers = {k: v for k, v in base.items() if v is not None}
        self.client = type("Peer", (), {"host": peer})()


def inquiry(**changes):
    doc = {"id": "i-1", "name": "Dana Whitfield", "email": "dana.whitfield@harborlaw.com", "company": "Harbor Law Group", "phone": "212-555-0147",
           "message": "We are a 40 person law firm in Midtown and our current IT provider is slow to respond. Could we set up a call this week?",
           "type": "contact", "details": {}, "status": "new", "created_at": datetime.now(timezone.utc).isoformat()}
    doc.update(changes)
    return doc


def total(doc):
    return sum(points for points, _ in score_content(doc))


# ---------------------------------------------------------------- what the text looks like
REAL_MESSAGES = [
    "We are a 40 person law firm in Midtown and our current IT provider is slow to respond. Could we set up a call this week?",
    "Our firm has 45 users across two offices. We are on Microsoft 365 and need 24/7 support. Our website is harborlaw.com.",
    "Looking for a new MSP. Please call 212-555-0100 after 3pm.",
    "We were hit by ransomware last night and they are asking for bitcoin. We need help urgently.",
    "We currently outsource our IT and want to bring in a co-managed partner. Can you send a quote?",
    "We are a digital marketing agency with 25 staff in Jersey City and need managed IT support and backup.",
    "I was looking at your website and wanted to ask about HIPAA compliance for a medical practice with 3 locations.",
    "We provide accounting services to nonprofits and need help with a SOC 2 readiness review.",
    "Hi, interested in the free risk assessment. We have about 80 endpoints. Site: www.northfieldclinic.org",
    "Necesitamos soporte de TI para nuestra oficina en Paterson. ¿Pueden llamarnos mañana?",
    "我们在法拉盛有一家二十人的会计事务所,需要IT支持,请致电。",
    "",
]
SPAM_MESSAGES = [
    "Hi, I was looking at your website and can help with SEO and backlinks. Shall I send you a quote?",
    "We offer affordable web design services. Are you interested? I can send you our portfolio.",
    "Get more traffic! http://cheap-seo.ru http://best-casino.xyz www.fastlinks.top",
    "Guest post opportunity: we provide high domain authority backlinks for your site at a low price.",
    "Hello, we are a leading digital marketing agency. We offer lead generation and SEO. Let me know if you are interested.",
    '<a href="http://pills.example">cheap viagra</a> best casino bonus',
    "Купить дешево качественные ссылки для вашего сайта прямо сейчас https://ssylki.example.ru",
    "I can help you rank higher on Google. Would you be interested in a free audit? Contact me on telegram.",
]


class TestContent:
    @pytest.mark.parametrize("message", REAL_MESSAGES)
    def test_real_inquiries_are_not_held_for_their_wording(self, message):
        assert total(inquiry(message=message)) < inquiry_guard.SPAM_SCORE, score_content(inquiry(message=message))

    @pytest.mark.parametrize("message", SPAM_MESSAGES)
    def test_typical_spam_is_held(self, message):
        assert total(inquiry(message=message, name="Alex Morgan", company="Growth Hub", email="alex@growthhub.io")) >= inquiry_guard.SPAM_SCORE

    @pytest.mark.parametrize("name,expected", [
        ("Dana Whitfield", False), ("Krzysztof Szczęsny", False), ("Srinivasan Krishnamurthy", False), ("Nguyễn Thị Minh", False),
        ("DeShawn McAllister", False), ("JENNIFER SCHWARTZKOPF", False), ("Siobhán O'Callaghan", False),
        ("xJkQwPzRtLm", True), ("qwkjzxvbnmpl", True), ("aBcDeFgHiJ", True),
    ])
    def test_unreadable_names(self, name, expected):
        assert any(looks_random(word) for word in name.split()) is expected

    def test_form_filler_patterns(self):
        assert total(inquiry(name="hBfXqLmTzWp", message="kTzRqWxPbNmJ", company="")) >= inquiry_guard.SPAM_SCORE
        assert total(inquiry(name="Visit www.win-big.top", message="hello")) >= inquiry_guard.SPAM_SCORE
        assert total(inquiry(name="Great offer", company="Great offer", message="Great offer")) == 2
        assert total(inquiry(email="x@mailinator.com")) == 2 and total(inquiry(email="x@localhost")) == 1

    def test_links_and_email_addresses(self):
        assert count_links("write to me at dana@harborlaw.com or sam@harborlaw.com") == 0
        assert count_links("see harborlaw.com and https://example.org/page and www.test.net") == 3

    def test_cover_letters_are_read_leniently(self):
        letter = ("I have five years in digital marketing, SEO and lead generation. Portfolio: https://a.example.com "
                  "https://b.example.com https://linkedin.com/in/someone. I can send you samples of my work.")
        assert total(inquiry(type="application", message=letter, company="")) == 0
        assert total(inquiry(type="contact", message=letter)) >= inquiry_guard.SPAM_SCORE


# ---------------------------------------------------------------- the form token
class TestToken:
    def test_age_and_signature(self):
        guard = fresh_guard()
        age = guard.token_age(guard.issue_token(at=time.time() - 30))
        assert 29 < age < 32
        assert guard.token_age("not-a-token") is None and guard.token_age("") is None
        assert fresh_guard().token_age(guard.issue_token()) is not None            # same secret, same answer
        other = InquiryGuard(guard.db, "another-secret")
        assert other.token_age(guard.issue_token()) is None                        # signed with a different secret


# ---------------------------------------------------------------- scoring one submission
def screened(guard=None, doc=None, headers=None, token="valid", trap="", peer="127.0.0.1"):
    guard = guard or fresh_guard()
    if token == "valid":
        token = guard.issue_token(at=time.time() - 20)
    return run(guard.screen(FakeRequest(headers, peer), doc or inquiry(), token, trap))


class TestScreening:
    def test_a_normal_submission_passes(self):
        verdict = screened()
        assert (verdict.score, verdict.reasons, verdict.spam) == (0, [], False) and verdict.content_hash

    @pytest.mark.parametrize("kwargs,reason", [
        ({"trap": "http://spam.example"}, "hidden field filled"),
        ({"token": "bm90LW91cnM"}, "forged form token"),
        ({"headers": {"Origin": "https://evil.example"}}, "sent from another website"),
        ({"headers": {"User-Agent": "python-requests/2.32"}}, "automated client"),
        ({"headers": {"User-Agent": "Mozilla/5.0 HeadlessChrome/131.0"}}, "automated client"),
        ({"headers": {"User-Agent": None}}, "automated client"),
    ])
    def test_one_clear_signal_is_enough(self, kwargs, reason):
        verdict = screened(**kwargs)
        assert verdict.spam and reason in verdict.reasons

    def test_sent_too_fast_and_stale_tokens(self):
        guard = fresh_guard()
        fast = screened(guard, token=guard.issue_token())
        assert fast.spam and fast.reasons == ["sent too fast"]
        stale = screened(guard, token=guard.issue_token(at=time.time() - 13 * 3600), doc=inquiry(message="A different question about backup."))
        assert not stale.spam and stale.reasons == ["form open for a very long time"]

    def test_where_the_request_came_from(self):
        assert not screened(headers={"Origin": "https://www.intrinsicamerica.com"}).spam                # www and bare host are the same site
        assert not screened(headers={"Origin": None, "Referer": SITE + "/contact"}).spam
        missing = screened(headers={"Origin": None})
        assert missing.reasons == ["no website address on the request"] and not missing.spam           # 2 points: not enough alone
        assert screened(headers={"Origin": "null", "Referer": "https://other.example/x"}).spam

    def test_a_missing_token_alone_does_not_hold_a_real_visitor(self):
        # A page that was opened before this protection went live sends no token.
        verdict = screened(token="")
        assert verdict.reasons == ["no form token"] and not verdict.spam
        assert screened(token="", doc=inquiry(email="dana@localhost")).spam          # but any second signal does

    def test_a_scripted_post_is_held(self):
        verdict = screened(token="", headers={"Origin": None, "User-Agent": "curl/8.5"})
        assert verdict.score >= 7 and len(verdict.reasons) == 3
        disguised = screened(token="", headers={"Origin": None})                    # browser name copied, nothing else
        assert disguised.spam and len(disguised.reasons) == 2

    def test_many_from_one_network(self):
        guard = fresh_guard()
        results = [screened(guard, doc=inquiry(message=f"Question number {n} about your services"), peer="8.8.8.8") for n in range(7)]
        assert [verdict.spam for verdict in results] == [False] * 5 + [True] * 2
        assert results[-1].reasons == ["many submissions from one network"]
        assert not screened(guard, doc=inquiry(message="From somewhere else"), peer="1.1.1.1").spam
        stored = run(guard.db.inquiry_attempts.find({}).to_list(20))
        assert len(stored) == 8 and all("8.8.8.8" not in repr(row) for row in stored)                 # a keyed hash, not the address

    def test_a_flood_is_refused(self):
        guard = fresh_guard()
        now = datetime.now(timezone.utc)
        screened(guard, peer="9.9.9.9")                                              # records the key used for this network
        key = run(guard.db.inquiry_attempts.find_one({}))["key"]
        run(guard.db.inquiry_attempts.insert_many([{"key": key, "at": now} for _ in range(inquiry_guard.BURST_FLOOD)]))
        with pytest.raises(HTTPException) as refused:
            screened(guard, doc=inquiry(message="one more"), peer="9.9.9.9")
        assert refused.value.status_code == 429

    def test_an_exact_repeat_is_recognised(self):
        guard = fresh_guard()
        first = screened(guard)
        run(guard.db.inquiries.insert_one({**inquiry(), "content_hash": first.content_hash}))
        again = screened(guard, doc=inquiry(id="i-2", message="  We are a 40 person law firm in Midtown and our current IT provider is slow to respond.   Could we set up a call this week?"))
        assert again.duplicate_of == "i-1"
        assert not screened(guard, doc=inquiry(id="i-3", message="A new question")).duplicate_of
        old = (datetime.now(timezone.utc) - timedelta(hours=30)).isoformat()
        run(guard.db.inquiries.update_many({}, {"$set": {"created_at": old}}))
        assert not screened(guard, doc=inquiry(id="i-4")).duplicate_of                               # a day later it counts as new

    def test_over_long_fields_are_refused(self):
        with pytest.raises(HTTPException) as refused:
            screened(doc=inquiry(message="x" * 10001))
        assert refused.value.status_code == 400 and "message" in refused.value.detail
        with pytest.raises(HTTPException):
            screened(doc=inquiry(name="n" * 201))

    def test_switching_the_guard_off(self, monkeypatch):
        monkeypatch.setenv("INQUIRY_GUARD", "off")
        verdict = screened(token="", trap="filled", headers={"User-Agent": "curl/8.5", "Origin": None},
                           doc=inquiry(message=SPAM_MESSAGES[2]))
        assert (verdict.score, verdict.spam) == (0, False)

    def test_setup(self):
        guard = fresh_guard()
        run(guard.initialize())
        run(guard.initialize())
        indexes = run(guard.db.inquiries_spam.index_information())
        assert any(spec.get("expireAfterSeconds") == 0 for spec in indexes.values())


# ---------------------------------------------------------------- the real endpoints
@pytest.fixture(scope="module")
def site():
    """The real FastAPI app on an in-memory database, with email and file storage recorded."""
    import motor.motor_asyncio as motor_asyncio
    for key, value in {"MONGO_URL": "mongodb://localhost:27017", "DB_NAME": "intrinsic_guard_test",
                       "JWT_SECRET": "test-secret-test-secret-test-secret-123", "STORAGE_BACKEND": "local",
                       "CORS_ORIGINS": "http://localhost:3000", "ADMIN_EMAIL": "admin@example.com", "ADMIN_PASSWORD": "test-admin-pw",
                       "LOCAL_STORAGE_DIR": "/tmp/intrinsic-guard-test-uploads"}.items():
        os.environ.setdefault(key, value)
    real_client = motor_asyncio.AsyncIOMotorClient
    motor_asyncio.AsyncIOMotorClient = mongomock_motor.AsyncMongoMockClient
    try:
        import sys
        sys.modules.pop("server", None)
        import server
    finally:
        motor_asyncio.AsyncIOMotorClient = real_client
    sent = {"notify": [], "confirm": [], "files": []}

    async def notify(doc):
        sent["notify"].append(doc)

    async def confirm(to_email, ctx):
        sent["confirm"].append(to_email)

    server.send_inquiry_notification, server.send_confirmation_email = notify, confirm
    server.put_object = lambda path, data, ctype: sent["files"].append(path) or {"path": path}
    client = TestClient(server.app)
    yield server, client, sent
    sys.modules.pop("server", None)


@pytest.fixture()
def clean(site):
    server, client, sent = site
    for name in ("inquiries", "inquiries_spam", "inquiry_attempts", "inquiry_blocklist", "service_briefs", "users", "files"):
        run(server.db[name].delete_many({}))
    for values in sent.values():
        values.clear()
    os.environ.pop("INQUIRY_GUARD", None)
    run(server.db.users.insert_one({"id": "admin-1", "email": "admin@example.com", "password_hash": "x"}))
    admin = {"Authorization": "Bearer " + server.create_access_token("admin-1", "admin@example.com")}
    return server, client, sent, admin


def browser(server, **extra):
    """What the website sends: its own origin, a browser, and a token fetched a little earlier."""
    return {"headers": {"Origin": "http://testserver", "User-Agent": BROWSER},
            "token": server.inquiry_guard.issue_token(at=time.time() - 15), **extra}


def post_inquiry(client, server, body=None, token="valid", headers=None, **fields):
    sender = browser(server)
    payload = {"name": "Dana Whitfield", "email": "dana.whitfield@harborlaw.com", "company": "Harbor Law Group",
               "message": REAL_MESSAGES[0], "type": "contact", **(body or {}), **fields}
    if token:
        payload["form_token"] = sender["token"] if token == "valid" else token
    return client.post("/api/inquiries", json=payload, headers={**sender["headers"], **(headers or {})})


class TestEndpoints:
    def test_the_token_endpoint(self, clean):
        server, client, _, _ = clean
        response = client.get("/api/inquiries/form-token")
        body = response.json()
        assert response.status_code == 200 and response.headers["cache-control"] == "no-store" and body["wait_ms"] == 2000
        assert 0 <= server.inquiry_guard.token_age(body["token"]) < 2

    def test_a_real_inquiry_is_delivered_as_before(self, clean):
        server, client, sent, admin = clean
        response = post_inquiry(client, server)
        assert response.status_code == 200 and set(response.json()) == {"success", "id"}
        inbox = client.get("/api/inquiries?kind=inquiries", headers=admin).json()
        assert len(inbox) == 1 and inbox[0]["name"] == "Dana Whitfield" and "spam" not in inbox[0]
        assert sent["notify"][0]["email"] == "dana.whitfield@harborlaw.com" and sent["confirm"] == ["dana.whitfield@harborlaw.com"]
        assert client.get("/api/inquiries?kind=inquiries&spam=true", headers=admin).json() == []

    def test_spam_is_held_without_email_and_the_form_still_says_sent(self, clean):
        server, client, sent, admin = clean
        hidden = post_inquiry(client, server, subject_line="http://spam.example")
        pitch = post_inquiry(client, server, name="Alex Morgan", email="alex@growthhub.io", message=SPAM_MESSAGES[0])
        script = client.post("/api/inquiries", json={"name": "Bot", "email": "bot@example.com", "message": "hello there"}, headers={"User-Agent": "python-requests/2.32"})
        for response in (hidden, pitch, script):
            assert response.status_code == 200 and response.json()["success"] is True and response.json()["review"] is True
        assert client.get("/api/inquiries", headers=admin).json() == [] and sent["notify"] == [] and sent["confirm"] == []
        held = client.get("/api/inquiries?spam=true", headers=admin).json()
        assert len(held) == 3 and all(item["spam"]["reasons"] and "expires_at" not in item for item in held)
        assert {"hidden field filled"} <= {reason for item in held for reason in item["spam"]["reasons"]}
        stored = run(server.db.inquiries_spam.find_one({}))
        kept = stored["expires_at"] - datetime.fromisoformat(stored["spam"]["held_at"]).replace(tzinfo=None)
        assert timedelta(days=29, hours=23) < kept <= timedelta(days=30)

    def test_a_repeat_is_not_stored_twice(self, clean):
        server, client, sent, admin = clean
        first = post_inquiry(client, server).json()
        second = post_inquiry(client, server).json()
        assert second == {"success": True, "id": first["id"]}
        assert len(client.get("/api/inquiries", headers=admin).json()) == 1 and len(sent["notify"]) == 1

    def test_release_and_mark_as_spam(self, clean):
        server, client, sent, admin = clean
        held_id = post_inquiry(client, server, subject_line="autofilled by mistake").json()["id"]
        assert client.post(f"/api/inquiries/{held_id}/not-spam").status_code == 401
        assert client.post(f"/api/inquiries/{held_id}/not-spam", headers=admin).json() == {"released": True}
        inbox = client.get("/api/inquiries", headers=admin).json()
        assert [item["id"] for item in inbox] == [held_id] and "spam" not in inbox[0] and inbox[0]["released_at"]
        assert len(sent["notify"]) == 1 and sent["confirm"] == []                  # the team is told; the visitor is not emailed late
        assert client.post(f"/api/inquiries/{held_id}/not-spam", headers=admin).status_code == 404

        assert client.post(f"/api/inquiries/{held_id}/spam", headers=admin).json() == {"moved": True}
        assert client.get("/api/inquiries", headers=admin).json() == []
        held = client.get("/api/inquiries?spam=true", headers=admin).json()
        assert held[0]["spam"]["by"] == "admin"
        again = post_inquiry(client, server, message="A brand new message from the same sender")
        assert again.json()["review"] is True                                       # the sender is remembered
        assert client.delete(f"/api/inquiries/{held_id}", headers=admin).json() == {"deleted": True}
        assert len(client.get("/api/inquiries?spam=true", headers=admin).json()) == 1

    def test_job_applications(self, clean):
        server, client, sent, admin = clean
        sender = browser(server)
        form = {"name": "Priya Raman", "email": "priya.raman@example.com", "role": "Security Analyst",
                "cover_letter": "Five years in SOC work. Portfolio https://a.example.com https://b.example.com https://c.example.com"}
        resume = {"resume": ("resume.pdf", io.BytesIO(b"%PDF-1.4 test"), "application/pdf")}
        good = client.post("/api/applications", data={**form, "form_token": sender["token"]}, files=resume, headers=sender["headers"])
        assert good.status_code == 200 and set(good.json()) == {"success", "id"}
        stored = client.get("/api/inquiries?kind=applications", headers=admin).json()
        assert len(stored) == 1 and stored[0]["details"]["resume"] == sent["files"][0] and stored[0]["details"]["role"] == "Security Analyst"

        repeat = client.post("/api/applications", data={**form, "form_token": sender["token"]},
                             files={"resume": ("resume.pdf", io.BytesIO(b"%PDF-1.4 test"), "application/pdf")}, headers=sender["headers"])
        assert repeat.json()["id"] == good.json()["id"] and len(sent["files"]) == 1          # nothing stored twice

        bot = client.post("/api/applications", data={**form, "email": "other@example.com", "subject_line": "x", "form_token": sender["token"]},
                          files={"resume": ("cv.pdf", io.BytesIO(b"%PDF-1.4 other"), "application/pdf")}, headers=sender["headers"])
        assert bot.json()["review"] is True
        held = client.get("/api/inquiries?kind=applications&spam=true", headers=admin).json()
        assert len(held) == 1 and held[0]["details"]["resume"] == sent["files"][1]            # kept with its file
        assert client.post("/api/applications", data={"name": "A", "email": "a@example.com"},
                           files={"resume": ("x.exe", io.BytesIO(b"MZ"), "application/octet-stream")}, headers=sender["headers"]).status_code == 400

    def test_service_brief_download(self, clean):
        server, client, sent, admin = clean
        run(server.db.service_briefs.insert_one({"id": "b1", "title": "Managed IT brief", "service": "Managed IT", "file": "briefs/managed-it.pdf", "available": True}))
        sender = browser(server)
        body = {"brief_id": "b1", "name": "Dana Whitfield", "email": "dana.whitfield@harborlaw.com", "company": "Harbor Law Group",
                "message": "Please send the brief; we are comparing providers."}
        good = client.post("/api/brief-download", json={**body, "form_token": sender["token"]}, headers=sender["headers"])
        assert good.json() == {"success": True, "file": "briefs/managed-it.pdf", "title": "Managed IT brief"}
        held = client.post("/api/brief-download", json={**body, "email": "x@mailinator.com", "message": SPAM_MESSAGES[1], "form_token": sender["token"]}, headers=sender["headers"])
        assert held.json()["file"] == "briefs/managed-it.pdf" and held.json()["review"] is True
        assert len(client.get("/api/inquiries", headers=admin).json()) == 1 and len(sent["notify"]) == 1
        assert client.get("/api/inquiries?spam=true", headers=admin).json()[0]["type"] == "brief_download"

    def test_with_the_guard_off_everything_is_delivered(self, clean):
        server, client, sent, admin = clean
        os.environ["INQUIRY_GUARD"] = "off"
        try:
            response = client.post("/api/inquiries", json={"name": "Legacy Test", "email": "legacy@example.com"}, headers={"User-Agent": "python-requests/2.32"})
        finally:
            os.environ.pop("INQUIRY_GUARD", None)
        assert set(response.json()) == {"success", "id"} and len(client.get("/api/inquiries", headers=admin).json()) == 1

    def test_existing_validation_is_unchanged(self, clean):
        server, client, _, _ = clean
        assert post_inquiry(client, server, name="", email="").status_code == 400
        assert post_inquiry(client, server, message="x" * 10001).status_code == 400
