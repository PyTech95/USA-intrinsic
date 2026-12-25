"""The shared parts every router uses: database, limiter, live updates, storage, email, push.

Each part sits behind a small class so it can be replaced later (for example a Redis limiter or
object storage) without touching the routers.
"""
import asyncio
import logging
import shutil
import smtplib
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from email.message import EmailMessage
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from .config import COMPANY_NAME, Settings
from .crypto import Crypto

logger = logging.getLogger("client_platform")


# ---------------------------------------------------------------------------- rate limiting
class MemoryRateLimiter:
    """Sliding window in memory. One API process is the launch set-up; the same two methods can
    be backed by Redis later."""

    def __init__(self) -> None:
        self._hits: dict[str, deque] = {}

    async def hit(self, key: str, limit: int, window_seconds: int) -> bool:
        t = time.monotonic()
        q = self._hits.setdefault(key, deque())
        while q and q[0] <= t - window_seconds:
            q.popleft()
        if len(q) >= limit:
            return False
        q.append(t)
        if len(self._hits) > 20000:
            self._hits = {k: v for k, v in self._hits.items() if v and v[-1] > t - 3600}
        return True

    async def reset(self, key: str) -> None:
        self._hits.pop(key, None)


# ---------------------------------------------------------------------------- live updates
@dataclass(eq=False)
class Conn:
    ws: Any
    user_id: str
    session_id: str
    org_id: str | None
    kind: str
    role: str
    scope: str
    location_ids: list[str]


class Hub:
    """Fan-out of live events to connected apps. In-process now; the publish methods are the
    interface a broker would implement."""

    def __init__(self) -> None:
        self.conns: set[Conn] = set()

    def add(self, conn: Conn) -> None:
        self.conns.add(conn)

    def remove(self, conn: Conn) -> None:
        self.conns.discard(conn)

    async def _send(self, predicate: Callable[[Conn], bool], event: dict) -> int:
        targets = [c for c in list(self.conns) if predicate(c)]
        if not targets:
            return 0
        results = await asyncio.gather(*(c.ws.send_json(event) for c in targets), return_exceptions=True)
        for conn, result in zip(targets, results, strict=True):
            if isinstance(result, Exception):
                self.remove(conn)
        return len(targets)

    async def to_users(self, user_ids, event: dict) -> int:
        ids = set(user_ids)
        return await self._send(lambda c: c.user_id in ids, event)

    async def to_staff(self, event: dict) -> int:
        return await self._send(lambda c: c.kind == "staff", event)

    async def to_ticket(self, ticket: dict, event: dict, staff_only: bool = False,
                        skip_user: str | None = None) -> int:
        """Everyone allowed to see this request: all staff, the requester, and the managers and
        executives of the organization within their offices. `skip_user` leaves one person out
        (the one who is typing does not need to be told so)."""

        def allowed(c: Conn) -> bool:
            if skip_user and c.user_id == skip_user:
                return False
            if c.kind == "staff":
                return True
            if staff_only or c.org_id != ticket["org_id"]:
                return False
            if c.user_id == ticket["requester_id"]:
                return True
            if c.role not in ("manager", "executive"):
                return False
            return c.scope == "org" or ticket.get("location_id") in c.location_ids

        return await self._send(allowed, event)

    async def close_session(self, session_id: str) -> None:
        for conn in [c for c in list(self.conns) if c.session_id == session_id]:
            self.remove(conn)
            try:
                await conn.ws.close(code=4401)
            except Exception:  # noqa: BLE001, S110 - the socket may already be gone
                pass


# ---------------------------------------------------------------------------- file storage
class LocalStorage:
    """Files on this server's disk, outside the web root. Same idea as STORAGE_BACKEND=local on
    the website; object storage can implement the same four methods."""

    def __init__(self, root: str) -> None:
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def path(self, key: str) -> Path:
        target = (self.root / key).resolve()
        if not str(target).startswith(str(self.root) + "/"):
            raise ValueError("Invalid file path")
        return target

    async def save(self, key: str, source: Path) -> None:
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        await asyncio.to_thread(shutil.move, str(source), str(target))

    async def put(self, key: str, data: bytes) -> None:
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        await asyncio.to_thread(target.write_bytes, data)

    async def get(self, key: str) -> bytes:
        return await asyncio.to_thread(self.path(key).read_bytes)

    async def delete(self, key: str) -> None:
        target = self.path(key)
        if target.is_file():
            await asyncio.to_thread(target.unlink)


# ---------------------------------------------------------------------------- email
_SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly")
_CRED_ASK = ("reply with your password", "reply with the code", "send your password", "cvv",
             "enter your password below", "confirm your card number", "social security number")


class _Scan(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.tags: set[str] = set()
        self.urls: list[str] = []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())
        self.urls += [v for k, v in attrs if k.lower() in ("href", "src") and v]


def assert_safe_email(subject: str, html: str, allow_http: bool = False) -> None:
    """Same checks as the website's email service: no forms, no request for credentials, and
    only plain https links to named hosts."""
    scan = _Scan()
    scan.feed(html)
    if scan.tags & {"form", "input", "textarea", "select", "script", "img"}:
        raise ValueError("Emails carry no forms, scripts or images")
    body = f"{subject}\n{html}".lower()
    for phrase in _CRED_ASK:
        if phrase in body:
            raise ValueError("Email asks the reader for credentials")
    for url in scan.urls:
        low = url.strip().lower()
        if low.startswith(("mailto:", "tel:")):
            continue
        local = allow_http and low.startswith(("http://localhost", "http://127.0.0.1"))   # a developer's own computer
        if not (low.startswith("https://") or local):
            raise ValueError("Email links must be absolute https")
        host = urlparse(low).hostname or ""
        if not host or any(host == s or host.endswith("." + s) for s in _SHORTENERS):
            raise ValueError("Shortened link in email")


def email_layout(heading: str, paragraphs: list[str], button: tuple[str, str] | None = None) -> tuple[str, str]:
    """Simple branded HTML with a plain-text part. No images and no tracking pixel."""
    body_html = "".join(
        f'<p style="margin:0 0 14px;font:400 15px/1.6 Arial,Helvetica,sans-serif;color:#1a1a2e">{escape(p)}</p>'
        for p in paragraphs)
    button_html = ""
    if button:
        label, url = button
        button_html = (f'<p style="margin:22px 0 6px"><a href="{escape(url, quote=True)}" '
                       f'style="display:inline-block;background:#faaf6a;color:#1a1a2e;text-decoration:none;'
                       f'font:700 14px Arial,Helvetica,sans-serif;padding:12px 22px;border-radius:8px">'
                       f'{escape(label)}</a></p>')
    html = (
        '<table role="presentation" width="100%" style="background:#eef1f7;padding:24px 12px"><tr><td align="center">'
        '<table role="presentation" width="600" style="max-width:600px;background:#ffffff;border:1px solid #c8d2de;'
        'border-radius:12px;overflow:hidden">'
        f'<tr><td style="background:#00388e;padding:18px 24px;font:700 16px Georgia,serif;color:#ffffff">'
        f'{escape(COMPANY_NAME)}</td></tr>'
        f'<tr><td style="padding:26px 24px 20px"><h1 style="margin:0 0 16px;font:700 22px Georgia,serif;'
        f'color:#084c98">{escape(heading)}</h1>{body_html}{button_html}</td></tr>'
        f'<tr><td style="padding:14px 24px;border-top:1px solid #eef1f7;font:400 12px/1.5 Arial,Helvetica,sans-serif;'
        f'color:#6b7a78">Sent by {escape(COMPANY_NAME)}. We never ask for your password by email.</td></tr>'
        '</table></td></tr></table>')
    text = "\n\n".join([heading, *paragraphs, *([f"{button[0]}: {button[1]}"] if button else []),
                        f"Sent by {COMPANY_NAME}. We never ask for your password by email."])
    return html, text


class Mailer:
    def __init__(self, settings: Settings) -> None:
        self.s = settings
        self.outbox: deque = deque(maxlen=200)  # kept in memory when no SMTP server is set (local, tests)

    @property
    def configured(self) -> bool:
        return bool(self.s.smtp_host and self.s.email_from)

    def _smtp_send(self, msg: EmailMessage) -> None:
        if self.s.smtp_port == 465:
            server = smtplib.SMTP_SSL(self.s.smtp_host, self.s.smtp_port, timeout=20)
        else:
            server = smtplib.SMTP(self.s.smtp_host, self.s.smtp_port, timeout=20)
            server.starttls()
        with server:
            if self.s.smtp_user:
                server.login(self.s.smtp_user, self.s.smtp_password)
            server.send_message(msg)

    async def send(self, to: str, subject: str, heading: str, paragraphs: list[str],
                   button: tuple[str, str] | None = None) -> bool:
        html, text = email_layout(heading, paragraphs, button)
        assert_safe_email(subject, html, allow_http=self.s.is_local)
        if not self.configured:
            self.outbox.append({"to": to, "subject": subject, "text": text})
            logger.info("email_not_sent_no_smtp")
            return False
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = f"{self.s.email_from_name} <{self.s.email_from}>"
        msg["To"] = to
        msg.set_content(text)
        msg.add_alternative(html, subtype="html")
        try:
            await asyncio.to_thread(self._smtp_send, msg)
            return True
        except Exception:  # noqa: BLE001 - email is never allowed to break a request
            logger.exception("email_send_failed")
            return False


# ---------------------------------------------------------------------------- push
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


class Pusher:
    """Sends through Expo's push service. Text shown on a lock screen stays general."""

    def __init__(self, settings: Settings) -> None:
        self.s = settings
        self.sent: deque = deque(maxlen=500)  # what was handed over, for tests and local runs
        self.enabled = settings.push_enabled

    async def send(self, messages: list[dict]) -> list[str]:
        """Returns the tokens Expo reports as no longer registered."""
        self.sent.extend(messages)
        if not messages or not self.enabled:
            return []
        headers = {"Accept": "application/json", "Content-Type": "application/json"}
        if self.s.expo_access_token:
            headers["Authorization"] = f"Bearer {self.s.expo_access_token}"
        dead: list[str] = []
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                for i in range(0, len(messages), 100):
                    batch = messages[i:i + 100]
                    resp = await client.post(EXPO_PUSH_URL, json=batch, headers=headers)
                    resp.raise_for_status()
                    for message, ticket in zip(batch, resp.json().get("data", []), strict=False):
                        if ticket.get("status") == "error" and \
                                (ticket.get("details") or {}).get("error") == "DeviceNotRegistered":
                            dead.append(message["to"])
        except Exception:  # noqa: BLE001 - push is best effort
            logger.warning("push_send_failed")
        return dead


# ---------------------------------------------------------------------------- container
@dataclass
class Services:
    settings: Settings
    db: Any
    crypto: Crypto
    limiter: MemoryRateLimiter = field(default_factory=MemoryRateLimiter)
    hub: Hub = field(default_factory=Hub)
    storage: Any = None
    mailer: Any = None
    pusher: Any = None
    article_fetcher: Any = None       # set by tests; None means "fetch from the website"
    ms_key_resolver: Any = None       # set by tests; None means "Microsoft's published keys"
    desk: Any = None                  # ServiceDeskAdapter (see integrations/service_desk.py)
    articles: Any = None              # ArticleSource (see integrations/articles.py)
    inline_tasks: bool = False        # tests run side work inline so results are visible at once
    _tasks: set = field(default_factory=set)

    async def spawn(self, coro) -> None:
        """Side work that must not slow down or break the request (push, email)."""
        if self.inline_tasks:
            try:
                await coro
            except Exception:  # noqa: BLE001
                logger.exception("side_task_failed")
            return
        task = asyncio.create_task(self._guard(coro))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    @staticmethod
    async def _guard(coro) -> None:
        try:
            await coro
        except Exception:  # noqa: BLE001
            logger.exception("side_task_failed")


def build_services(settings: Settings, db) -> Services:
    from .integrations.articles import WebsiteArticles
    from .integrations.service_desk import make_desk
    return Services(settings=settings, db=db, crypto=Crypto(settings),
                    storage=LocalStorage(settings.local_storage_dir),
                    mailer=Mailer(settings), pusher=Pusher(settings),
                    desk=make_desk(settings.service_desk_adapter), articles=WebsiteArticles())
