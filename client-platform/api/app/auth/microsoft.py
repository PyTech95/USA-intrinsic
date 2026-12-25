"""Sign in with Microsoft 365 (OpenID Connect). The app gets an ID token with the authorization-code
flow and PKCE; this module checks it. Work accounts only, no self-registration.

Switched on with MS_ENABLED and MS_CLIENT_ID once Intrinsic Technology Group has created the app
registration (open decision 5).
"""
import asyncio
from datetime import timedelta

import jwt

from ..errors import ApiError
from ..services import Services
from ..util import new_id, now

MS_KEYS_URL = "https://login.microsoftonline.com/common/discovery/v2.0/keys"
MS_AUTHORITY = "https://login.microsoftonline.com/organizations"
PERSONAL_ACCOUNTS_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad"
_jwk_client = None


def enabled(svc: Services) -> bool:
    return bool(svc.settings.ms_enabled and svc.settings.ms_client_id)


def failure() -> ApiError:
    return ApiError(400, "We could not sign you in with Microsoft 365. Ask your manager to add you, "
                         "or sign in with an email code.", "microsoft_sign_in_failed")


def _signing_key(token: str):
    global _jwk_client
    if _jwk_client is None:
        _jwk_client = jwt.PyJWKClient(MS_KEYS_URL, cache_keys=True, lifespan=3600)
    return _jwk_client.get_signing_key_from_jwt(token).key


async def new_nonce(svc: Services) -> str:
    nonce = svc.crypto.new_secret(24)
    await svc.db.ms_nonces.insert_one({"id": new_id(), "nonce_hash": svc.crypto.hash_token(nonce),
                                       "expires_at": now() + timedelta(minutes=10)})
    return nonce


async def validate_id_token(svc: Services, id_token: str, nonce: str) -> dict:
    """Signature from Microsoft's published keys, audience, issuer, expiry and nonce."""
    resolver = svc.ms_key_resolver or _signing_key
    try:
        key = await asyncio.to_thread(resolver, id_token)
        claims = jwt.decode(id_token, key, algorithms=["RS256"], audience=svc.settings.ms_client_id,
                            options={"require": ["exp", "iat", "aud", "iss"]})
    except Exception as exc:  # noqa: BLE001 - every failure is the same answer
        raise failure() from exc
    tid = claims.get("tid") or ""
    if not tid or tid == PERSONAL_ACCOUNTS_TENANT:
        raise failure()
    if claims.get("iss") != f"https://login.microsoftonline.com/{tid}/v2.0":
        raise failure()
    if not nonce or not svc.crypto.same(str(claims.get("nonce") or ""), nonce):
        raise failure()
    used = await svc.db.ms_nonces.delete_one({"nonce_hash": svc.crypto.hash_token(nonce),
                                              "expires_at": {"$gt": now()}})
    if used.deleted_count != 1:
        raise failure()
    return claims


async def user_for_claims(svc: Services, claims: dict) -> dict:
    """Tenant ID -> organization, then email -> an existing user of that organization."""
    org = await svc.db.organizations.find_one({"entra_tenant_ids": claims["tid"]}, {"_id": 0})
    if not org or org.get("status", "active") != "active":
        raise failure()
    emails = {str(claims.get(k) or "").strip().lower() for k in ("email", "preferred_username")} - {""}
    if not emails:
        raise failure()
    user = await svc.db.users.find_one({"org_id": org["id"], "email": {"$in": sorted(emails)},
                                        "status": {"$in": ["active", "invited"]}}, {"_id": 0})
    if not user:
        raise failure()
    return user
