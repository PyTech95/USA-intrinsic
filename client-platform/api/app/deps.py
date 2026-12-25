"""Who is calling, and what they may do. Every router gets the caller through these dependencies.

The organization always comes from the server-side session, never from a value the client sends.
"""
import ipaddress
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Annotated

from fastapi import Depends, Request

from .errors import ApiError, forbidden, not_found, not_signed_in, too_many
from .permissions import DEFAULT_FEATURES, can
from .services import Services
from .util import now

ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE = "cp_at", "cp_rt", "cp_csrf"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


@dataclass
class Ctx:
    user: dict
    session: dict
    via_cookie: bool = False
    ip: str | None = None
    _org: dict | None = field(default=None, repr=False)

    @property
    def id(self) -> str:
        return self.user["id"]

    @property
    def org_id(self) -> str | None:
        return self.user.get("org_id")

    @property
    def kind(self) -> str:
        return self.user["kind"]

    @property
    def role(self) -> str:
        return self.user["role"]

    @property
    def is_staff(self) -> bool:
        return self.user["kind"] == "staff"

    @property
    def scope(self) -> str:
        return self.user.get("scope") or "org"

    @property
    def location_ids(self) -> list[str]:
        return self.user.get("location_ids") or []

    def can(self, cap: str) -> bool:
        return can(self.kind, self.role, cap)

    @property
    def org_wide(self) -> bool:
        """A manager or executive who covers the whole organization."""
        return self.role in ("manager", "executive") and self.scope == "org"


def get_svc(request: Request) -> Services:
    return request.app.state.svc


Svc = Annotated[Services, Depends(get_svc)]


def _public_ip(text: str) -> str | None:
    value = (text or "").strip().strip('"')
    if value.startswith("["):
        value = value[1:].split("]")[0]
    elif value.count(":") == 1:
        value = value.split(":")[0]
    try:
        return str(ipaddress.ip_address(value))
    except ValueError:
        return None


def client_ip(request) -> str | None:
    """The caller's address as the reverse proxy reports it. Used for rate limits only and
    stored only as a keyed hash."""
    headers = request.headers
    ip = _public_ip(headers.get("x-real-ip", ""))
    if ip:
        return ip
    for part in reversed(headers.get("x-forwarded-for", "").split(",")):
        ip = _public_ip(part)
        if ip:
            return ip
    return _public_ip(request.client.host if request.client else "")


async def load_ctx(svc: Services, token: str) -> Ctx:
    claims = svc.crypto.decode(token, "access")
    session = await svc.db.sessions.find_one({"id": claims.get("sid")}, {"_id": 0})
    if not session or session.get("revoked_at") or session["expires_at"] <= now():
        raise not_signed_in()
    user = await svc.db.users.find_one({"id": claims.get("sub")}, {"_id": 0})
    if not user or user.get("status") != "active" or session["user_id"] != user["id"]:
        raise not_signed_in()
    if session.get("last_seen_at") is None or session["last_seen_at"] < now() - timedelta(minutes=5):
        await svc.db.sessions.update_one({"id": session["id"]}, {"$set": {"last_seen_at": now()}})
    return Ctx(user=user, session=session)


async def get_ctx(request: Request, svc: Svc) -> Ctx:
    token, via_cookie = None, False
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
    elif request.cookies.get(ACCESS_COOKIE):
        token, via_cookie = request.cookies[ACCESS_COOKIE], True
    if not token:
        raise not_signed_in()
    ctx = await load_ctx(svc, token)
    if via_cookie and request.method not in SAFE_METHODS:
        sent = request.headers.get("x-csrf-token", "")
        if not sent or not svc.crypto.same(sent, svc.crypto.csrf_for(ctx.session["id"])):
            raise ApiError(403, "Please reload the page and try again.", "csrf")
    ctx.via_cookie = via_cookie
    ctx.ip = client_ip(request)
    request.state.user_id = ctx.id
    return ctx


CtxDep = Annotated[Ctx, Depends(get_ctx)]


def require(cap: str):
    """Dependency: the caller must hold this capability (see permissions.py)."""

    async def dep(ctx: CtxDep) -> Ctx:
        if not ctx.can(cap):
            raise forbidden()
        return ctx

    return dep


async def client_ctx(ctx: CtxDep) -> Ctx:
    if ctx.kind != "client" or not ctx.org_id:
        raise forbidden()
    return ctx


async def staff_ctx(ctx: CtxDep) -> Ctx:
    if not ctx.is_staff:
        raise forbidden()
    return ctx


ClientCtx = Annotated[Ctx, Depends(client_ctx)]
StaffCtx = Annotated[Ctx, Depends(staff_ctx)]


async def org_of(ctx: Ctx, svc: Services) -> dict:
    if ctx._org is None:
        org = await svc.db.organizations.find_one({"id": ctx.org_id}, {"_id": 0})
        if not org:
            raise not_signed_in()
        org["features"] = {**DEFAULT_FEATURES, **(org.get("features") or {})}
        ctx._org = org
    return ctx._org


def require_feature(feature: str, cap: str | None = None):
    """Dependency for the next-release features: when the organization's switch is off the page
    does not exist (404). A feature that is not connected is hidden, not faked."""

    async def dep(ctx: ClientCtx, svc: Svc) -> Ctx:
        org = await org_of(ctx, svc)
        if not org["features"].get(feature):
            raise not_found("That page")
        if cap and not ctx.can(cap):
            raise forbidden()
        return ctx

    return dep


async def limit(svc: Services, key: str, count: int, window_seconds: int) -> None:
    if not await svc.limiter.hit(key, count, window_seconds):
        raise too_many()
