"""Tokens, one-time codes, authenticator codes and encryption. Nothing here is ever logged."""
import base64
import hashlib
import hmac
import secrets
import time
from datetime import datetime, timedelta, timezone

import jwt
import pyotp
from cryptography.fernet import Fernet, InvalidToken

from .config import COMPANY_NAME, Settings
from .errors import not_signed_in

JWT_ALG = "HS256"


class Crypto:
    def __init__(self, settings: Settings):
        self.s = settings
        key = base64.urlsafe_b64encode(hashlib.sha256(settings.encryption_key.encode()).digest())
        self._fernet = Fernet(key)

    # ---- hashing -------------------------------------------------------------------------
    def _key(self, purpose: str) -> bytes:
        return hmac.new(self.s.jwt_secret.encode(), purpose.encode(), hashlib.sha256).digest()

    def hash_code(self, email: str, code: str) -> str:
        return hmac.new(self._key("otp"), f"{email}:{code}".encode(), hashlib.sha256).hexdigest()

    def hash_ip(self, ip: str | None) -> str:
        return hmac.new(self._key("ip"), (ip or "").encode(), hashlib.sha256).hexdigest()[:32]

    def hash_key(self, value: str) -> str:
        """Keyed hash for rate-limit keys, so emails are not kept in memory as plain text."""
        return hmac.new(self._key("limit"), value.encode(), hashlib.sha256).hexdigest()[:32]

    def csrf_for(self, session_id: str) -> str:
        """The CSRF value of a web session: signed, so the server can check it without storing it."""
        return hmac.new(self._key("csrf"), session_id.encode(), hashlib.sha256).hexdigest()

    @staticmethod
    def hash_token(token: str) -> str:
        return hashlib.sha256(token.encode()).hexdigest()

    @staticmethod
    def same(a: str, b: str) -> bool:
        return hmac.compare_digest(a.encode(), b.encode())

    @staticmethod
    def new_code() -> str:
        return f"{secrets.randbelow(1_000_000):06d}"

    @staticmethod
    def new_secret(nbytes: int = 32) -> str:
        return secrets.token_urlsafe(nbytes)

    # ---- signed tokens -------------------------------------------------------------------
    def _encode(self, claims: dict, minutes: float) -> str:
        t = datetime.now(timezone.utc)
        return jwt.encode({**claims, "iat": t, "exp": t + timedelta(minutes=minutes)}, self.s.jwt_secret, JWT_ALG)

    def access_token(self, user: dict, session_id: str) -> str:
        return self._encode({"typ": "access", "sub": user["id"], "sid": session_id}, self.s.access_token_minutes)

    def challenge_token(self, user_id: str, stage: str, method: str) -> str:
        return self._encode({"typ": "challenge", "sub": user_id, "stage": stage, "method": method}, 10)

    def decode(self, token: str, typ: str) -> dict:
        try:
            claims = jwt.decode(token, self.s.jwt_secret, algorithms=[JWT_ALG])
        except jwt.PyJWTError as exc:
            raise not_signed_in() from exc
        if claims.get("typ") != typ:
            raise not_signed_in()
        return claims

    # ---- encryption at rest --------------------------------------------------------------
    def encrypt(self, text: str) -> str:
        return self._fernet.encrypt(text.encode()).decode()

    def decrypt(self, token: str) -> str | None:
        try:
            return self._fernet.decrypt(token.encode()).decode()
        except (InvalidToken, ValueError):
            return None

    # ---- authenticator app (TOTP) --------------------------------------------------------
    @staticmethod
    def new_totp_secret() -> str:
        return pyotp.random_base32()

    @staticmethod
    def totp_uri(secret: str, email: str) -> str:
        return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name=COMPANY_NAME)

    @staticmethod
    def totp_counter(secret: str, code: str, last_counter: int = 0) -> int | None:
        """Return the time step a code belongs to, or None. A code is accepted once: its step
        must be newer than the last one used. One step of clock drift is allowed each way."""
        code = (code or "").strip().replace(" ", "")
        if not (code.isdigit() and len(code) == 6):
            return None
        totp = pyotp.TOTP(secret)
        step = int(time.time()) // 30
        for offset in (0, -1, 1):
            if hmac.compare_digest(totp.at(time.time(), counter_offset=offset), code):
                counter = step + offset
                return counter if counter > (last_counter or 0) else None
        return None
