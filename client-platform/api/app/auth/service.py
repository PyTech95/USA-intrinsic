"""Sign-in: email codes, the authenticator app, sessions and refresh tokens."""
import logging
from datetime import timedelta

from fastapi import Response

from ..audit import audit
from ..config import SAMPLE_EMAIL_DOMAIN, STAFF_SAMPLE_DOMAIN
from ..deps import ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE, limit
from ..errors import ApiError, not_signed_in
from ..models import DeviceIn
from ..notifications.service import notify
from ..services import Services
from ..util import new_id, now
from ..views import public_user

logger = logging.getLogger("client_platform")

SENT_SENTENCE = "If that email belongs to an account, we sent a 6-digit code. It is valid for 10 minutes."
MOBILE = ("ios", "android")


def bad_code() -> ApiError:
    return ApiError(400, "That code is not correct or has expired. Please try again or ask for a new code.",
                    "bad_code")


def is_sample_address(email: str) -> bool:
    return email.endswith(("@" + SAMPLE_EMAIL_DOMAIN, "@" + STAFF_SAMPLE_DOMAIN))


def is_demo_account(svc: Services, email: str, user: dict | None = None) -> bool:
    """Demo mode only (it cannot run in production): a sample address, or an account the demo
    made for a named person (DEMO_STAFF_ACCOUNTS). Such an account carries the mark itself, so
    it stays a demo account when its sign-in address is changed."""
    if not svc.settings.demo_mode:
        return False
    return is_sample_address(email) or bool(user and user.get("demo"))


async def is_review_account(svc: Services, user: dict | None) -> bool:
    """The app stores' review account: the address named in the settings, and only while it is a
    client user of the sample organization. Pointing the setting at a real person's address, or
    at a staff address, gives that account no shortcut."""
    review = svc.settings.review_account_email.strip().lower()
    if not review or not user or user["email"] != review or user["kind"] != "client":
        return False
    org = await svc.db.organizations.find_one({"id": user.get("org_id")}, {"_id": 0, "is_demo": 1})
    return bool(org and org.get("is_demo"))


async def find_login_user(svc: Services, email: str) -> dict | None:
    user = await svc.db.users.find_one({"email": email}, {"_id": 0})
    if not user or user.get("status") not in ("active", "invited"):
        return None
    if user["kind"] == "client":
        org = await svc.db.organizations.find_one({"id": user.get("org_id")}, {"_id": 0, "status": 1})
        if not org or org.get("status", "active") != "active":
            return None
    return user


async def request_code(svc: Services, email: str, ip: str | None) -> None:
    # Sample accounts in demo mode (never in production) are signed in again and again while
    # the product is shown, and no real mailbox is behind them, so their limit is wider.
    user = await find_login_user(svc, email)
    demo = is_demo_account(svc, email, user)
    await limit(svc, "otp-ip:" + svc.crypto.hash_ip(ip), 300 if demo else 20, 3600)
    await limit(svc, "otp:" + svc.crypto.hash_key(email), 120 if demo else svc.settings.otp_per_hour, 3600)
    if not user:
        return
    code = svc.crypto.new_code()
    await svc.db.otp_codes.delete_many({"email": email})
    await svc.db.otp_codes.insert_one({
        "id": new_id(), "email": email, "code_hash": svc.crypto.hash_code(email, code), "attempts": 0,
        "created_at": now(), "expires_at": now() + timedelta(minutes=svc.settings.otp_minutes)})
    if demo:
        # Demo mode only (it cannot run in production): the code of a demo account goes to the
        # log. No email is sent: the sample addresses do not exist, and a named person's own
        # address must not get mail from a demo.
        logger.info("demo_sign_in_code", extra={"demo_code": code})
        return
    await svc.spawn(svc.mailer.send(
        email, "Your sign-in code", "Your sign-in code",
        [f"Your code is {code}.", f"It is valid for {svc.settings.otp_minutes} minutes.",
         "If you did not ask for this code, you can ignore this email."]))


async def check_code(svc: Services, email: str, code: str, ip: str | None) -> dict:
    """First factor. Returns the user or raises the same error for every kind of failure."""
    await limit(svc, "verify-ip:" + svc.crypto.hash_ip(ip), 30, 600)
    await limit(svc, "verify:" + svc.crypto.hash_key(email), 15, 600)
    code = code.strip().replace(" ", "")
    user = await find_login_user(svc, email)
    s = svc.settings
    fixed_ok = False
    if await is_review_account(svc, user) and svc.crypto.same(code, s.review_account_code):
        fixed_ok = True
    if user and is_demo_account(svc, email, user) and s.demo_fixed_code and svc.crypto.same(code, s.demo_fixed_code):
        fixed_ok = True
    if not fixed_ok:
        doc = await svc.db.otp_codes.find_one({"email": email}, {"_id": 0})
        valid = bool(user and doc and doc["expires_at"] > now() and doc["attempts"] < s.otp_max_attempts)
        if valid and not svc.crypto.same(doc["code_hash"], svc.crypto.hash_code(email, code)):
            await svc.db.otp_codes.update_one({"id": doc["id"]}, {"$inc": {"attempts": 1}})
            valid = False
        if not valid:
            await audit(svc, "sign_in_failed", actor_id=user["id"] if user else None,
                        actor_kind=user["kind"] if user else None, org_id=user.get("org_id") if user else None,
                        detail={"step": "email_code"}, ip=ip)
            raise bad_code()
        await svc.db.otp_codes.delete_many({"email": email})
    return user


async def needs_second_factor(svc: Services, user: dict) -> bool:
    if await is_review_account(svc, user):
        return False  # the store reviewers' account, confined to the sample organization
    if user["kind"] == "staff":
        return True
    org = await svc.db.organizations.find_one({"id": user["org_id"]}, {"_id": 0, "require_second_factor": 1})
    return bool(org and org.get("require_second_factor", True))


async def after_first_factor(svc: Services, user: dict, device: DeviceIn, ip: str | None, method: str,
                             response: Response) -> dict:
    if method == "email" and await needs_second_factor(svc, user):
        stage = "totp" if (user.get("totp") or {}).get("enabled") else "totp_setup"
        return {"status": "totp_required" if stage == "totp" else "totp_setup",
                "challenge_token": svc.crypto.challenge_token(user["id"], stage, method)}
    return await sign_in(svc, user, device, ip, method, response)


async def challenge_user(svc: Services, token: str, stage: str) -> dict:
    claims = svc.crypto.decode(token, "challenge")
    if claims.get("stage") != stage:
        raise not_signed_in()
    user = await svc.db.users.find_one({"id": claims["sub"]}, {"_id": 0})
    if not user or user.get("status") not in ("active", "invited"):
        raise not_signed_in()
    await limit(svc, "totp:" + user["id"], 10, 600)
    return user


async def check_totp(svc: Services, user: dict, code: str, *, pending: bool, ip: str | None) -> None:
    totp = user.get("totp") or {}
    secret = svc.crypto.decrypt(totp.get("secret_encrypted") or "")
    code = code.strip().replace(" ", "")
    s = svc.settings
    if is_demo_account(svc, user["email"], user) and s.demo_fixed_code and svc.crypto.same(code, s.demo_fixed_code):
        return
    counter = svc.crypto.totp_counter(secret, code, totp.get("last_counter", 0)) if secret else None
    if counter is None or (not pending and not totp.get("enabled")):
        await audit(svc, "sign_in_failed", actor_id=user["id"], actor_kind=user["kind"],
                    org_id=user.get("org_id"), detail={"step": "authenticator"}, ip=ip)
        raise bad_code()
    await svc.db.users.update_one({"id": user["id"]}, {"$set": {"totp.enabled": True, "totp.last_counter": counter}})
    user["totp"] = {**totp, "enabled": True, "last_counter": counter}


async def sign_in(svc: Services, user: dict, device: DeviceIn, ip: str | None, method: str,
                  response: Response) -> dict:
    """Create the session and answer with tokens (phone) or cookies (browser)."""
    s = svc.settings
    t = now()
    # Only an active or invited account can get a session. A disabled or removed account never
    # becomes active again by signing in, whatever the earlier steps said.
    claimed = await svc.db.users.update_one({"id": user["id"], "status": {"$in": ["active", "invited"]}},
                                            {"$set": {"status": "active", "last_login_at": t}})
    if claimed.matched_count != 1:
        raise not_signed_in()
    sid, secret = new_id(), svc.crypto.new_secret()
    known = await svc.db.sessions.find_one({"user_id": user["id"], "device.id": device.id}, {"_id": 0, "id": 1})
    session = {
        "id": sid, "user_id": user["id"], "device": device.model_dump(), "method": method,
        "refresh_token_hash": svc.crypto.hash_token(secret), "prev_refresh_hash": None, "rotated_at": t,
        "created_at": t, "last_seen_at": t, "expires_at": t + timedelta(days=s.refresh_token_days),
        "purge_at": t + timedelta(days=s.refresh_token_days + 30), "revoked_at": None,
        "ip_hash": svc.crypto.hash_ip(ip),
    }
    await svc.db.sessions.insert_one(dict(session))
    user = {**user, "status": "active", "last_login_at": t}
    await audit(svc, "sign_in", actor_id=user["id"], actor_kind=user["kind"], org_id=user.get("org_id"),
                detail={"method": method, "platform": device.platform}, ip=ip)
    if not known:
        name = device.name or device.model or device.platform
        await notify(svc, "signin.new_device", [user["id"]], title="New sign-in", body="", link="/settings/devices",
                     email={"subject": "New sign-in to your account", "heading": "A new device signed in",
                            "paragraphs": [f"Your account was just used to sign in on: {name}.",
                                           "If this was you, there is nothing to do.",
                                           "If this was not you, open Devices signed in and sign that device out, "
                                           "then call the service desk."],
                            "button_label": "See devices signed in"})
    org_name = None
    if user.get("org_id"):
        org = await svc.db.organizations.find_one({"id": user["org_id"]}, {"_id": 0, "name": 1})
        org_name = org["name"] if org else None
    return session_answer(svc, response, user, org_name, sid, secret, device.platform)


def session_answer(svc: Services, response: Response, user: dict | None, org_name: str | None, sid: str,
                   secret: str, platform: str) -> dict:
    s = svc.settings
    access = svc.crypto.access_token(user or {"id": ""}, sid) if user else ""
    refresh = f"{sid}.{secret}"
    out: dict = {"status": "signed_in", "expires_in": s.access_token_minutes * 60}
    if user:
        out["user"] = public_user(user, org_name)
    if platform in MOBILE:
        out.update({"access_token": access, "refresh_token": refresh})
    else:
        set_cookies(svc, response, access, refresh, sid)
        out["csrf_token"] = svc.crypto.csrf_for(sid)
    return out


def set_cookies(svc: Services, response: Response, access: str, refresh: str, sid: str) -> None:
    s = svc.settings
    common = {"httponly": True, "secure": s.cookie_secure, "samesite": "lax"}
    response.set_cookie(ACCESS_COOKIE, access, max_age=s.access_token_minutes * 60, path="/api", **common)
    response.set_cookie(REFRESH_COOKIE, refresh, max_age=s.refresh_token_days * 86400, path="/api/v1/auth", **common)
    response.set_cookie(CSRF_COOKIE, svc.crypto.csrf_for(sid), max_age=s.refresh_token_days * 86400, path="/",
                        httponly=False, secure=s.cookie_secure, samesite="lax")


def clear_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/api")
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth")
    response.delete_cookie(CSRF_COOKIE, path="/")


async def rotate(svc: Services, refresh_token: str) -> tuple[dict, str, dict]:
    """Use a refresh token once. An old token used again revokes the whole session."""
    try:
        sid, secret = refresh_token.split(".", 1)
    except ValueError as exc:
        raise not_signed_in() from exc
    session = await svc.db.sessions.find_one({"id": sid}, {"_id": 0})
    t = now()
    if not session or session.get("revoked_at") or session["expires_at"] <= t:
        raise not_signed_in()
    presented = svc.crypto.hash_token(secret)
    if not svc.crypto.same(presented, session["refresh_token_hash"]):
        prev = session.get("prev_refresh_hash")
        if prev and svc.crypto.same(presented, prev):
            if session["rotated_at"] > t - timedelta(seconds=10):
                # Two calls raced with the same token. No new token is given; the app retries.
                raise ApiError(401, "Please try again.", "refresh_in_progress")
            await revoke_session(svc, sid, "refresh_token_reuse")
        raise not_signed_in()
    user = await svc.db.users.find_one({"id": session["user_id"]}, {"_id": 0})
    if not user or user.get("status") != "active":
        raise not_signed_in()
    new_secret = svc.crypto.new_secret()
    s = svc.settings
    result = await svc.db.sessions.update_one(
        {"id": sid, "refresh_token_hash": presented, "revoked_at": None},
        {"$set": {"refresh_token_hash": svc.crypto.hash_token(new_secret), "prev_refresh_hash": presented,
                  "rotated_at": t, "last_seen_at": t, "expires_at": t + timedelta(days=s.refresh_token_days),
                  "purge_at": t + timedelta(days=s.refresh_token_days + 30)}})
    if result.modified_count != 1:
        raise ApiError(401, "Please try again.", "refresh_in_progress")
    return session, new_secret, user


async def revoke_session(svc: Services, session_id: str, reason: str = "sign_out") -> None:
    await svc.db.sessions.update_one({"id": session_id, "revoked_at": None},
                                     {"$set": {"revoked_at": now(), "revoke_reason": reason}})
    await svc.db.push_tokens.delete_many({"session_id": session_id})
    await svc.hub.close_session(session_id)


async def revoke_all(svc: Services, user_id: str, *, except_session: str | None = None,
                     reason: str = "sign_out_everywhere") -> int:
    q: dict = {"user_id": user_id, "revoked_at": None}
    if except_session:
        q["id"] = {"$ne": except_session}
    sessions = await svc.db.sessions.find(q, {"_id": 0, "id": 1}).to_list(length=None)
    for s in sessions:
        await revoke_session(svc, s["id"], reason)
    return len(sessions)
