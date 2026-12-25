"""Sign-in endpoints. See section 9 of the build brief and docs/SECURITY.md."""
from fastapi import APIRouter, Request, Response

from ..audit import audit
from ..config import COMPANY_NAME
from ..deps import REFRESH_COOKIE, CtxDep, Svc, client_ip, limit
from ..errors import ApiError, not_found, not_signed_in
from ..models import (
    ROLE_LABELS,
    ChallengeIn,
    CodeVerifyIn,
    EmailIn,
    Message,
    MicrosoftIn,
    RefreshIn,
    SessionOut,
    SignInOut,
    TotpIn,
    TotpSetupOut,
)
from ..util import pub
from . import microsoft, service

router = APIRouter(prefix="/auth", tags=["Sign-in"])


@router.post("/email-code/request", response_model=Message)
async def request_email_code(body: EmailIn, request: Request, svc: Svc):
    """Send a 6-digit code. The answer is the same sentence whether or not the email has an account."""
    await service.request_code(svc, body.email, client_ip(request))
    return {"detail": service.SENT_SENTENCE}


@router.post("/email-code/verify", response_model=SignInOut, response_model_exclude_none=True)
async def verify_email_code(body: CodeVerifyIn, request: Request, response: Response, svc: Svc):
    ip = client_ip(request)
    user = await service.check_code(svc, body.email, body.code, ip)
    return await service.after_first_factor(svc, user, body.device, ip, "email", response)


@router.post("/totp/setup", response_model=TotpSetupOut)
async def totp_setup(body: ChallengeIn, svc: Svc):
    """First sign-in: give the key for the authenticator app. It is stored encrypted."""
    user = await service.challenge_user(svc, body.challenge_token, "totp_setup")
    if (user.get("totp") or {}).get("enabled"):
        raise not_signed_in()
    secret = svc.crypto.new_totp_secret()
    await svc.db.users.update_one({"id": user["id"]}, {"$set": {
        "totp": {"enabled": False, "secret_encrypted": svc.crypto.encrypt(secret), "last_counter": 0}}})
    return {"secret": secret, "otpauth_uri": svc.crypto.totp_uri(secret, user["email"])}


@router.post("/totp/confirm", response_model=SignInOut, response_model_exclude_none=True)
async def totp_confirm(body: TotpIn, request: Request, response: Response, svc: Svc):
    ip = client_ip(request)
    user = await service.challenge_user(svc, body.challenge_token, "totp_setup")
    await service.check_totp(svc, user, body.code, pending=True, ip=ip)
    return await service.sign_in(svc, user, body.device, ip, "email+authenticator", response)


@router.post("/totp/verify", response_model=SignInOut, response_model_exclude_none=True)
async def totp_verify(body: TotpIn, request: Request, response: Response, svc: Svc):
    ip = client_ip(request)
    user = await service.challenge_user(svc, body.challenge_token, "totp")
    await service.check_totp(svc, user, body.code, pending=False, ip=ip)
    return await service.sign_in(svc, user, body.device, ip, "email+authenticator", response)


@router.get("/options")
async def sign_in_options(svc: Svc):
    """What the sign-in page needs before anyone is signed in. In demo mode it also lists the
    sample accounts (never a code), so a demo can be tried without typing an address. Accounts
    made for named people are never listed: the page only learns that there are some."""
    on = microsoft.enabled(svc)
    out: dict = {"company_name": COMPANY_NAME, "demo_mode": svc.settings.demo_mode, "demo_accounts": [],
                 "own_address_accounts": False,
                 "microsoft": {"enabled": on, "client_id": svc.settings.ms_client_id if on else None,
                               "authority": microsoft.MS_AUTHORITY}}
    if svc.settings.demo_mode:
        docs = await svc.db.users.find({"status": {"$in": ["active", "invited"]}, "deleted_at": None},
                                       {"_id": 0, "email": 1, "name": 1, "role": 1, "kind": 1, "demo": 1}
                                       ).to_list(length=200)
        order = ["manager", "executive", "employee", "technician", "account_manager", "administrator",
                 "super_administrator"]
        demo = [d for d in docs if service.is_sample_address(d["email"])]
        out["own_address_accounts"] = any(d.get("demo") and not service.is_sample_address(d["email"]) for d in docs)
        demo.sort(key=lambda d: (d["kind"] == "staff", order.index(d["role"]) if d["role"] in order else 9, d["name"]))
        out["demo_accounts"] = [{"email": d["email"], "name": d["name"], "kind": d["kind"],
                                 "role_label": ROLE_LABELS.get(d["role"], d["role"])} for d in demo]
    return out


@router.get("/microsoft/config")
async def microsoft_config(svc: Svc):
    on = microsoft.enabled(svc)
    return {"enabled": on, "client_id": svc.settings.ms_client_id if on else None,
            "authority": microsoft.MS_AUTHORITY, "scopes": ["openid", "profile", "email"]}


@router.post("/microsoft/nonce")
async def microsoft_nonce(request: Request, svc: Svc):
    if not microsoft.enabled(svc):
        raise not_found("That page")
    await limit(svc, "ms-nonce:" + svc.crypto.hash_ip(client_ip(request)), 30, 600)
    return {"nonce": await microsoft.new_nonce(svc)}


@router.post("/microsoft/sign-in", response_model=SignInOut, response_model_exclude_none=True)
async def microsoft_sign_in(body: MicrosoftIn, request: Request, response: Response, svc: Svc):
    if not microsoft.enabled(svc):
        raise not_found("That page")
    ip = client_ip(request)
    await limit(svc, "ms-sign-in:" + svc.crypto.hash_ip(ip), 30, 600)
    try:
        claims = await microsoft.validate_id_token(svc, body.id_token, body.nonce)
        user = await microsoft.user_for_claims(svc, claims)
    except ApiError:
        await audit(svc, "sign_in_failed", detail={"step": "microsoft"}, ip=ip)
        raise
    # The second factor is handled by the client's own Microsoft 365.
    return await service.sign_in(svc, user, body.device, ip, "microsoft", response)


@router.post("/refresh", response_model=SignInOut, response_model_exclude_none=True)
async def refresh(body: RefreshIn, request: Request, response: Response, svc: Svc):
    """Exchange a refresh token for new tokens. Each refresh token works once."""
    from_cookie = not body.refresh_token
    token = body.refresh_token or request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise not_signed_in()
    if from_cookie:
        sid = token.split(".", 1)[0]
        sent = request.headers.get("x-csrf-token", "")
        if not sent or not svc.crypto.same(sent, svc.crypto.csrf_for(sid)):
            raise ApiError(403, "Please reload the page and try again.", "csrf")
    try:
        session, secret, user = await service.rotate(svc, token)
    except ApiError as exc:
        if from_cookie and exc.code == "not_signed_in":
            service.clear_cookies(response)
        raise
    platform = "web" if from_cookie else "ios"
    out = service.session_answer(svc, response, user, None, session["id"], secret, platform)
    out.pop("user", None)
    return out


@router.post("/sign-out", response_model=Message)
async def sign_out(ctx: CtxDep, response: Response, svc: Svc):
    await service.revoke_session(svc, ctx.session["id"])
    await audit(svc, "sign_out", actor=ctx)
    if ctx.via_cookie:
        # Only a browser session has cookies to remove. The phone app signs out with its token; where its
        # browser preview shares an address with the portal, clearing here would sign the portal out too.
        service.clear_cookies(response)
    return {"detail": "You are signed out."}


@router.get("/sessions", response_model=list[SessionOut])
async def list_sessions(ctx: CtxDep, svc: Svc):
    """Devices signed in."""
    docs = await svc.db.sessions.find({"user_id": ctx.id, "revoked_at": None}, {"_id": 0}) \
        .sort([("last_seen_at", -1)]).to_list(length=100)
    return [pub({"id": d["id"], "device": d.get("device") or {}, "created_at": d["created_at"],
                 "last_seen_at": d.get("last_seen_at"), "current": d["id"] == ctx.session["id"]}) for d in docs]


@router.delete("/sessions/{session_id}", response_model=Message)
async def sign_out_device(session_id: str, ctx: CtxDep, svc: Svc):
    session = await svc.db.sessions.find_one({"id": session_id, "user_id": ctx.id}, {"_id": 0, "id": 1})
    if not session:
        raise not_found("That device")
    await service.revoke_session(svc, session_id, "signed_out_from_other_device")
    return {"detail": "That device is signed out."}


@router.post("/sessions/sign-out-all", response_model=Message)
async def sign_out_everywhere(ctx: CtxDep, response: Response, svc: Svc, keep_current: bool = False):
    count = await service.revoke_all(svc, ctx.id, except_session=ctx.session["id"] if keep_current else None)
    await audit(svc, "sessions.signed_out_everywhere", actor=ctx, detail={"count": count})
    if not keep_current and ctx.via_cookie:
        service.clear_cookies(response)
    return {"detail": "All devices are signed out."}
