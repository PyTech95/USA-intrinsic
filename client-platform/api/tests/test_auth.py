"""Sign-in: email codes, the authenticator app, sessions, cookies and Microsoft 365."""
import re
import time
from datetime import timedelta

import httpx
import jwt
import pyotp
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from app.auth.service import SENT_SENTENCE
from app.config import SAMPLE_EMAIL_DOMAIN, Settings
from app.db import ensure_indexes
from app.main import create_app
from app.util import now
from tests.conftest import World, make_settings

API = "/api/v1"
DEVICE = {"id": "device-0001", "platform": "ios", "model": "iPhone", "os_version": "20", "app_version": "1.0.0",
          "name": "Test iPhone"}
WEB = {**DEVICE, "id": "browser-0001", "platform": "web", "name": "Chrome"}


def code_from(svc) -> str:
    text = svc.mailer.outbox[-1]["text"]
    return re.search(r"Your code is (\d{6})", text).group(1)


async def request_code(client, email):
    r = await client.post(f"{API}/auth/email-code/request", json={"email": email})
    assert r.status_code == 200
    return r.json()["detail"]


async def test_same_answer_whether_or_not_the_email_exists(client, world):
    org = await world.org()
    user = await world.user(org)
    assert await request_code(client, user["email"]) == SENT_SENTENCE
    assert len(world.svc.mailer.outbox) == 1
    assert await request_code(client, "nobody@example.test") == SENT_SENTENCE
    assert len(world.svc.mailer.outbox) == 1  # nothing is sent to an unknown address


async def test_code_is_stored_hashed_and_signs_in_without_second_factor(client, world):
    org = await world.org()  # require_second_factor is off for this organization
    user = await world.user(org)
    await request_code(client, user["email"])
    code = code_from(world.svc)
    stored = await world.db.otp_codes.find_one({"email": user["email"]})
    assert code not in str(stored) and len(stored["code_hash"]) == 64
    r = await client.post(f"{API}/auth/email-code/verify", json={"email": user["email"], "code": code,
                                                                 "device": DEVICE})
    body = r.json()
    assert r.status_code == 200 and body["status"] == "signed_in"
    assert body["access_token"] and body["refresh_token"] and body["user"]["email"] == user["email"]
    me = await client.get(f"{API}/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200 and me.json()["org"]["id"] == org["id"]
    # A code works once.
    again = await client.post(f"{API}/auth/email-code/verify", json={"email": user["email"], "code": code,
                                                                     "device": DEVICE})
    assert again.status_code == 400 and again.json()["code"] == "bad_code"


async def test_wrong_code_five_times_locks_the_code(client, world):
    org = await world.org()
    user = await world.user(org)
    await request_code(client, user["email"])
    code = code_from(world.svc)
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5):
        r = await client.post(f"{API}/auth/email-code/verify", json={"email": user["email"], "code": wrong,
                                                                     "device": DEVICE})
        assert r.status_code == 400
    r = await client.post(f"{API}/auth/email-code/verify", json={"email": user["email"], "code": code,
                                                                 "device": DEVICE})
    assert r.status_code == 400  # even the right code is refused after five wrong tries
    failed = await world.db.audit_log.count_documents({"action": "sign_in_failed"})
    assert failed == 6


async def test_expired_code_is_refused(client, world):
    org = await world.org()
    user = await world.user(org)
    await request_code(client, user["email"])
    code = code_from(world.svc)
    await world.db.otp_codes.update_one({"email": user["email"]},
                                        {"$set": {"expires_at": now() - timedelta(seconds=1)}})
    r = await client.post(f"{API}/auth/email-code/verify", json={"email": user["email"], "code": code,
                                                                 "device": DEVICE})
    assert r.status_code == 400


async def test_at_most_five_codes_per_email_per_hour(client, world):
    org = await world.org()
    user = await world.user(org)
    for _ in range(5):
        assert (await client.post(f"{API}/auth/email-code/request", json={"email": user["email"]})).status_code == 200
    r = await client.post(f"{API}/auth/email-code/request", json={"email": user["email"]})
    assert r.status_code == 429 and r.json()["code"] == "too_many_requests"


async def test_disabled_user_and_disabled_organization_cannot_sign_in(client, world):
    org = await world.org()
    off = await world.user(org, status="disabled")
    await request_code(client, off["email"])
    assert len(world.svc.mailer.outbox) == 0
    closed_org = await world.org("Closed Org", status="disabled")
    member = await world.user(closed_org)
    await request_code(client, member["email"])
    assert len(world.svc.mailer.outbox) == 0


async def test_authenticator_set_up_then_required_and_codes_cannot_be_replayed(client, world):
    org = await world.org(require_second_factor=True)
    user = await world.user(org, status="invited")
    await request_code(client, user["email"])
    r = await client.post(f"{API}/auth/email-code/verify", json={"email": user["email"],
                                                                 "code": code_from(world.svc), "device": DEVICE})
    assert r.json()["status"] == "totp_setup" and "access_token" not in r.json()
    challenge = r.json()["challenge_token"]
    setup = await client.post(f"{API}/auth/totp/setup", json={"challenge_token": challenge})
    secret = setup.json()["secret"]
    assert setup.status_code == 200 and "otpauth://totp/" in setup.json()["otpauth_uri"]
    stored = await world.db.users.find_one({"id": user["id"]})
    assert secret not in str(stored["totp"])  # encrypted at rest
    bad = await client.post(f"{API}/auth/totp/confirm", json={"challenge_token": challenge, "code": "123456",
                                                              "device": DEVICE})
    assert bad.status_code == 400
    good = pyotp.TOTP(secret).now()
    ok = await client.post(f"{API}/auth/totp/confirm", json={"challenge_token": challenge, "code": good,
                                                             "device": DEVICE})
    assert ok.status_code == 200 and ok.json()["status"] == "signed_in" and ok.json()["user"]["second_factor"]
    assert (await world.db.users.find_one({"id": user["id"]}))["status"] == "active"

    # Next sign-in: the authenticator code is asked for, and the code just used does not work again.
    await request_code(client, user["email"])
    r2 = await client.post(f"{API}/auth/email-code/verify", json={"email": user["email"],
                                                                  "code": code_from(world.svc), "device": DEVICE})
    assert r2.json()["status"] == "totp_required"
    replay = await client.post(f"{API}/auth/totp/verify", json={"challenge_token": r2.json()["challenge_token"],
                                                                "code": good, "device": DEVICE})
    assert replay.status_code == 400
    await world.db.users.update_one({"id": user["id"]}, {"$set": {"totp.last_counter": 0}})
    fresh = await client.post(f"{API}/auth/totp/verify", json={"challenge_token": r2.json()["challenge_token"],
                                                               "code": pyotp.TOTP(secret).now(), "device": DEVICE})
    assert fresh.status_code == 200 and fresh.json()["status"] == "signed_in"


async def test_staff_always_need_the_authenticator(client, world):
    staff = await world.staff("technician")
    await request_code(client, staff["email"])
    r = await client.post(f"{API}/auth/email-code/verify", json={"email": staff["email"],
                                                                 "code": code_from(world.svc), "device": WEB})
    assert r.json()["status"] == "totp_setup"


async def test_refresh_token_works_once_and_reuse_revokes_the_session(client, world):
    org = await world.org()
    user = await world.user(org)
    await request_code(client, user["email"])
    signed = (await client.post(f"{API}/auth/email-code/verify", json={
        "email": user["email"], "code": code_from(world.svc), "device": DEVICE})).json()
    first = signed["refresh_token"]
    r1 = await client.post(f"{API}/auth/refresh", json={"refresh_token": first})
    assert r1.status_code == 200 and r1.json()["refresh_token"] != first
    second = r1.json()["refresh_token"]
    # The same token again right away is a race, not an attack: no tokens, session stays.
    race = await client.post(f"{API}/auth/refresh", json={"refresh_token": first})
    assert race.status_code == 401 and race.json()["code"] == "refresh_in_progress"
    sid = first.split(".")[0]
    assert (await world.db.sessions.find_one({"id": sid}))["revoked_at"] is None
    # Later reuse of an old token revokes the whole session, including the newest token.
    await world.db.sessions.update_one({"id": sid}, {"$set": {"rotated_at": now() - timedelta(minutes=5)}})
    reuse = await client.post(f"{API}/auth/refresh", json={"refresh_token": first})
    assert reuse.status_code == 401
    assert (await world.db.sessions.find_one({"id": sid}))["revoked_at"] is not None
    assert (await client.post(f"{API}/auth/refresh", json={"refresh_token": second})).status_code == 401
    old_access = {"Authorization": f"Bearer {r1.json()['access_token']}"}
    assert (await client.get(f"{API}/me", headers=old_access)).status_code == 401


async def test_devices_signed_in_list_and_sign_out(client, world):
    org = await world.org()
    user = await world.user(org)
    phone = await world.login(user, device_id="phone-000001")
    laptop = await world.login(user, platform="ios", device_id="tablet-00001")
    sessions = (await client.get(f"{API}/auth/sessions", headers=phone)).json()
    assert len(sessions) == 2 and sum(s["current"] for s in sessions) == 1
    other = next(s for s in sessions if not s["current"])
    assert (await client.delete(f"{API}/auth/sessions/{other['id']}", headers=phone)).status_code == 200
    assert (await client.get(f"{API}/me", headers=laptop)).status_code == 401
    assert (await client.post(f"{API}/auth/sessions/sign-out-all", headers=phone)).status_code == 200
    assert (await client.get(f"{API}/me", headers=phone)).status_code == 401


async def test_new_device_email_is_sent_once_per_device(client, world):
    org = await world.org()
    user = await world.user(org)
    await world.login(user, device_id="phone-000001")
    await world.login(user, device_id="phone-000001")
    await world.login(user, device_id="tablet-00002")
    subjects = [m["subject"] for m in world.svc.mailer.outbox]
    assert subjects.count("New sign-in to your account") == 2


async def test_browser_gets_http_only_cookies_and_needs_the_csrf_header(app, world):
    org = await world.org()
    user = await world.user(org)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as browser:
        await browser.post(f"{API}/auth/email-code/request", json={"email": user["email"]})
        r = await browser.post(f"{API}/auth/email-code/verify", json={"email": user["email"],
                                                                      "code": code_from(world.svc), "device": WEB})
        body = r.json()
        assert "access_token" not in body and "refresh_token" not in body and body["csrf_token"]
        cookies = r.headers.get_list("set-cookie")
        access = next(c for c in cookies if c.startswith("cp_at="))
        refresh = next(c for c in cookies if c.startswith("cp_rt="))
        assert "HttpOnly" in access and "SameSite=lax" in access and "HttpOnly" in refresh
        assert "Path=/api/v1/auth" in refresh
        assert (await browser.get(f"{API}/me")).status_code == 200
        no_csrf = await browser.patch(f"{API}/me", json={"phone": "212-555-0100"})
        assert no_csrf.status_code == 403 and no_csrf.json()["code"] == "csrf"
        wrong = await browser.patch(f"{API}/me", json={"phone": "212-555-0100"}, headers={"X-CSRF-Token": "nope"})
        assert wrong.status_code == 403
        ok = await browser.patch(f"{API}/me", json={"phone": "212-555-0100"},
                                 headers={"X-CSRF-Token": body["csrf_token"]})
        assert ok.status_code == 200 and ok.json()["user"]["phone"] == "212-555-0100"
        refreshed = await browser.post(f"{API}/auth/refresh", json={}, headers={"X-CSRF-Token": body["csrf_token"]})
        assert refreshed.status_code == 200 and "access_token" not in refreshed.json()
        assert (await browser.post(f"{API}/auth/refresh", json={})).status_code == 403


def test_demo_mode_refuses_to_start_in_production():
    with pytest.raises(RuntimeError, match="DEMO_MODE"):
        Settings(env="production", demo_mode=True, jwt_secret="x" * 40, encryption_key="y" * 40,
                 mongo_url="mongodb://db").check()
    with pytest.raises(RuntimeError, match="memory"):
        Settings(env="production", jwt_secret="x" * 40, encryption_key="y" * 40, mongo_url="memory://").check()
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        Settings(env="staging", jwt_secret="short", encryption_key="y" * 40, mongo_url="mongodb://db").check()
    with pytest.raises(RuntimeError, match="wildcard"):
        Settings(env="staging", jwt_secret="x" * 40, encryption_key="y" * 40, mongo_url="mongodb://db",
                 cors_origins="*").check()
    # The store review code is typed into the apps' six-digit code field, so it must be six digits.
    good = dict(env="staging", jwt_secret="x" * 40, encryption_key="y" * 40, mongo_url="mongodb://db",
                portal_url="https://portal.example.test", review_account_email="review@example.test")
    # Outside a developer's computer the portal's own address must be set: emails link to it, and the live
    # connection is only accepted from it.
    for bad in ("http://127.0.0.1:5173", "http://localhost:5173", "http://portal.example.test",
                "https://localhost", ""):
        with pytest.raises(RuntimeError, match="PORTAL_URL"):
            Settings(**{**good, "portal_url": bad, "review_account_email": ""}).check()
    for bad in ("", "12345", "1234567", "abc123", "reviewcode"):
        with pytest.raises(RuntimeError, match="REVIEW_ACCOUNT_CODE"):
            Settings(**good, review_account_code=bad).check()
    Settings(**good, review_account_code="731904").check()
    Settings(**{**good, "review_account_email": ""}, review_account_code="").check()


async def test_demo_fixed_code_only_for_sample_accounts_in_demo_mode():
    app = create_app(make_settings(demo_mode=True, demo_fixed_code="246810"))
    app.state.svc.inline_tasks = True
    await ensure_indexes(app.state.svc.db, True)
    world = World(app)
    org = await world.org(require_second_factor=True)
    sample = await world.user(org, email=f"sarah@{SAMPLE_EMAIL_DOMAIN}",
                              totp={"enabled": True, "secret_encrypted": app.state.svc.crypto.encrypt(
                                  pyotp.random_base32()), "last_counter": 0})
    real = await world.user(org)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        r = await c.post(f"{API}/auth/email-code/verify", json={"email": sample["email"], "code": "246810",
                                                                "device": DEVICE})
        assert r.json()["status"] == "totp_required"
        done = await c.post(f"{API}/auth/totp/verify", json={"challenge_token": r.json()["challenge_token"],
                                                             "code": "246810", "device": DEVICE})
        assert done.status_code == 200 and done.json()["status"] == "signed_in"
        no = await c.post(f"{API}/auth/email-code/verify", json={"email": real["email"], "code": "246810",
                                                                 "device": DEVICE})
        assert no.status_code == 400


async def test_sample_accounts_in_demo_mode_get_no_email_and_a_wider_limit():
    app = create_app(make_settings(demo_mode=True, demo_fixed_code="246810"))
    app.state.svc.inline_tasks = True
    await ensure_indexes(app.state.svc.db, True)
    world = World(app)
    org = await world.org()
    sample = await world.user(org, email=f"sarah@{SAMPLE_EMAIL_DOMAIN}")
    real = await world.user(org)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        for _ in range(12):                              # shown again and again during a demo
            assert (await c.post(f"{API}/auth/email-code/request", json={"email": sample["email"]})).status_code == 200
        assert len(app.state.svc.mailer.outbox) == 0     # the sample addresses do not exist
        codes = [(await c.post(f"{API}/auth/email-code/request", json={"email": real["email"]})).status_code
                 for _ in range(6)]
        assert codes == [200] * 5 + [429]                # a real account keeps the normal limit
        assert len(app.state.svc.mailer.outbox) == 5


async def test_demo_mode_without_a_chosen_code_makes_one_for_the_run(capsys):
    app = create_app(make_settings(demo_mode=True, demo_fixed_code="", run_jobs=False))
    app.state.svc.inline_tasks = True
    async with app.router.lifespan_context(app):                    # start-up loads the sample data and makes the code
        code = app.state.svc.settings.demo_fixed_code
        assert len(code) == 6 and code.isdigit()
        assert code in capsys.readouterr().out                      # shown once, to the person who started the demo
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
            email = f"sarah.patel@{SAMPLE_EMAIL_DOMAIN}"
            r = await c.post(f"{API}/auth/email-code/verify", json={"email": email, "code": code, "device": DEVICE})
            assert r.json()["status"] == "totp_required"
            done = await c.post(f"{API}/auth/totp/verify", json={"challenge_token": r.json()["challenge_token"],
                                                                 "code": code, "device": DEVICE})
            assert done.json()["status"] == "signed_in"
            wrong = "000000" if code != "000000" else "111111"
            assert (await c.post(f"{API}/auth/email-code/verify", json={"email": email, "code": wrong,
                                                                        "device": DEVICE})).status_code == 400


async def test_fixed_code_does_nothing_outside_demo_mode(client, world):
    world.svc.settings.demo_fixed_code = "246810"
    org = await world.org()
    sample = await world.user(org, email=f"sarah@{SAMPLE_EMAIL_DOMAIN}")
    r = await client.post(f"{API}/auth/email-code/verify", json={"email": sample["email"], "code": "246810",
                                                                 "device": DEVICE})
    assert r.status_code == 400


async def test_review_account_uses_its_fixed_code_and_skips_the_second_factor(client, world):
    world.svc.settings.review_account_email = "review@example.test"
    world.svc.settings.review_account_code = "731904"
    org = await world.org("Sample Client LLC", is_demo=True, require_second_factor=True)
    await world.user(org, email="review@example.test", role="manager")
    other = await world.user(org)
    r = await client.post(f"{API}/auth/email-code/verify", json={"email": "review@example.test",
                                                                 "code": "731904", "device": DEVICE})
    assert r.status_code == 200 and r.json()["status"] == "signed_in"
    no = await client.post(f"{API}/auth/email-code/verify", json={"email": other["email"],
                                                                  "code": "731904", "device": DEVICE})
    assert no.status_code == 400


async def test_the_review_shortcut_never_reaches_a_real_organization_or_a_staff_account(client, world):
    # Someone points the setting at a real person's address by mistake. Nothing may open.
    world.svc.settings.review_account_code = "731904"
    real = await world.org(require_second_factor=True)
    manager = await world.user(real, email="owner@realclient.test", role="manager")
    admin = await world.user(None, kind="staff", role="administrator", email="admin@company.test")
    for person in (manager, admin):
        world.svc.settings.review_account_email = person["email"]
        r = await client.post(f"{API}/auth/email-code/verify", json={"email": person["email"],
                                                                     "code": "731904", "device": DEVICE})
        assert r.status_code == 400, person["email"]
        # And with a real emailed code the second step is still asked for.
        await client.post(f"{API}/auth/email-code/request", json={"email": person["email"]})
        code = world.svc.mailer.outbox[-1]["text"].split("Your code is ")[1][:6]
        r = await client.post(f"{API}/auth/email-code/verify", json={"email": person["email"], "code": code,
                                                                     "device": DEVICE})
        assert r.status_code == 200 and r.json()["status"] in ("totp_required", "totp_setup"), person["email"]


# ---------------------------------------------------------------------------------- Microsoft 365
def _ms_token(key, **claims):
    base = {"aud": "client-id-123", "iss": "https://login.microsoftonline.com/tenant-aaa/v2.0", "tid": "tenant-aaa",
            "iat": int(time.time()), "exp": int(time.time()) + 600, "preferred_username": "kim@acme.test"}
    base.update(claims)
    return jwt.encode(base, key, algorithm="RS256")


async def test_microsoft_sign_in_validates_the_token_and_maps_tenant_to_organization(client, world):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    svc = world.svc
    assert (await client.get(f"{API}/auth/microsoft/config")).json()["enabled"] is False
    assert (await client.post(f"{API}/auth/microsoft/nonce")).status_code == 404
    svc.settings.ms_enabled, svc.settings.ms_client_id = True, "client-id-123"
    svc.ms_key_resolver = lambda token: key.public_key()
    org = await world.org(entra_tenant_ids=["tenant-aaa"], require_second_factor=True)
    user = await world.user(org, email="kim@acme.test")

    async def attempt(**claims):
        nonce = (await client.post(f"{API}/auth/microsoft/nonce")).json()["nonce"]
        signing = claims.pop("_key", key)
        token = _ms_token(signing, nonce=claims.pop("nonce", nonce), **claims)
        return await client.post(f"{API}/auth/microsoft/sign-in", json={"id_token": token, "nonce": nonce,
                                                                        "device": DEVICE}), nonce, token

    ok, nonce, token = await attempt()
    assert ok.status_code == 200 and ok.json()["status"] == "signed_in" and ok.json()["user"]["id"] == user["id"]
    replay = await client.post(f"{API}/auth/microsoft/sign-in", json={"id_token": token, "nonce": nonce,
                                                                      "device": DEVICE})
    assert replay.status_code == 400  # a nonce works once
    for bad in ({"aud": "someone-else"}, {"nonce": "different"}, {"exp": int(time.time()) - 5},
                {"tid": "tenant-zzz", "iss": "https://login.microsoftonline.com/tenant-zzz/v2.0"},
                {"iss": "https://evil.example/tenant-aaa/v2.0"}, {"preferred_username": "stranger@acme.test"},
                {"_key": other_key}):
        r, _, _ = await attempt(**bad)
        assert r.status_code == 400 and r.json()["code"] == "microsoft_sign_in_failed", bad


async def test_sign_in_options_list_sample_accounts_only_in_demo_mode(client, world):
    org = await world.org()
    await world.user(org, email=f"sarah@{SAMPLE_EMAIL_DOMAIN}")
    plain = (await client.get(f"{API}/auth/options")).json()
    assert plain == {"company_name": "Intrinsic Technology Group", "demo_mode": False, "demo_accounts": [],
                     "own_address_accounts": False,
                     "microsoft": {"enabled": False, "client_id": None, "authority": plain["microsoft"]["authority"]}}
    app = create_app(make_settings(demo_mode=True, demo_fixed_code="246810"))
    demo_world = World(app)
    sample_org = await demo_world.org()
    await demo_world.user(sample_org, "manager", email=f"sarah@{SAMPLE_EMAIL_DOMAIN}", name="Sarah Patel")
    await demo_world.user(sample_org, email="real.person@example.test")
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        demo = (await c.get(f"{API}/auth/options")).json()
    assert demo["demo_mode"] is True
    assert demo["demo_accounts"] == [{"email": f"sarah@{SAMPLE_EMAIL_DOMAIN}", "name": "Sarah Patel", "kind": "client",
                                      "role_label": "Manager"}]
    assert "246810" not in str(demo)                                  # the code is never published
    assert demo["own_address_accounts"] is False
    # An account the demo made for a named person is never listed. The page only learns that there is one.
    await demo_world.staff("super_administrator", email="nina.owner@named.example", name="Nina Owner", demo=True)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        named = (await c.get(f"{API}/auth/options")).json()
    assert named["own_address_accounts"] is True and named["demo_accounts"] == demo["demo_accounts"]
    assert "nina" not in str(named).lower()


async def test_a_named_persons_demo_account_signs_in_with_the_demo_code_and_gets_no_email():
    app = create_app(make_settings(demo_mode=True, demo_fixed_code="246810"))
    app.state.svc.inline_tasks = True
    await ensure_indexes(app.state.svc.db, True)
    world = World(app)
    secret = {"enabled": True, "secret_encrypted": app.state.svc.crypto.encrypt(pyotp.random_base32()),
              "last_counter": 0}
    named = await world.staff("administrator", email="raj.named@named.example", name="Raj Named", demo=True,
                              totp=secret)
    plain = await world.staff("administrator", email="other.admin@named.example", totp=secret)  # not the demo's
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        for _ in range(8):                                                  # the wider limit of a demo account
            assert (await c.post(f"{API}/auth/email-code/request", json={"email": named["email"]})).status_code == 200
        assert len(app.state.svc.mailer.outbox) == 0                        # a demo sends a named person no mail
        r = await c.post(f"{API}/auth/email-code/verify", json={"email": named["email"], "code": "246810",
                                                                "device": WEB})
        assert r.json()["status"] == "totp_required"                        # staff always take the second step
        done = await c.post(f"{API}/auth/totp/verify", json={"challenge_token": r.json()["challenge_token"],
                                                             "code": "246810", "device": WEB})
        assert done.status_code == 200 and done.json()["user"]["role"] == "administrator"
        no = await c.post(f"{API}/auth/email-code/verify", json={"email": plain["email"], "code": "246810",
                                                                 "device": WEB})
        assert no.status_code == 400                            # the mark is on the account, not on the address
    # Outside demo mode the mark does nothing at all.
    real = create_app(make_settings(demo_mode=False, demo_fixed_code="246810"))
    await ensure_indexes(real.state.svc.db, True)
    marked = await World(real).staff("administrator", email="raj.named@named.example", demo=True, totp=secret)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=real), base_url="http://test") as c:
        assert (await c.post(f"{API}/auth/email-code/verify", json={"email": marked["email"], "code": "246810",
                                                                    "device": WEB})).status_code == 400


def test_named_demo_accounts_are_refused_outside_a_demo_and_when_written_wrongly():
    line = ("nina.owner@named.example|Nina Owner|super_administrator|Owner; "
            "raj.named@named.example|Raj Named|administrator")
    demo = Settings(env="local", demo_mode=True, demo_staff_accounts=line)
    demo.check()
    assert [(a["name"], a["role"], a["job_title"]) for a in demo.demo_staff] == [
        ("Nina Owner", "super_administrator", "Owner"), ("Raj Named", "administrator", None)]
    off = Settings(env="local", demo_mode=False, demo_staff_accounts=line)
    assert off.demo_staff == []                                             # never used outside demo mode
    with pytest.raises(RuntimeError, match="DEMO_STAFF_ACCOUNTS is only for a demo"):
        off.check()
    for bad, why in (("nina.owner@named.example|Nina Owner", "address\\|name\\|role"),
                     ("not-an-address|Nina Owner|administrator", "email address"),
                     ("nina.owner@named.example|N|administrator", "2 to 120"),
                     ("nina.owner@named.example|Nina Owner|owner", "one of technician"),
                     (line + ";NINA.owner@named.example|Nina Again|technician", "entry 3"),
                     (";".join(f"p{i}@named.example|Person {i}|technician" for i in range(26)), "at most 25")):
        with pytest.raises(RuntimeError, match=why) as failure:
            Settings(env="local", demo_mode=True, demo_staff_accounts=bad).check()
        assert "@" not in str(failure.value)                                # a problem never repeats an address
