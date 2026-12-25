"""Test set-up: every test gets its own API with an empty in-memory database.

Set TEST_MONGO_URL to run the same tests against a real MongoDB server instead.
"""
import os
import tempfile
import uuid

import httpx
import pytest
import pytest_asyncio
from fastapi import Response

from app.auth import service as auth_service
from app.config import Settings
from app.db import ensure_indexes
from app.main import create_app
from app.models import DeviceIn
from app.permissions import DEFAULT_FEATURES
from app.util import new_id, now


def make_settings(**overrides) -> Settings:
    base = dict(env="local", mongo_url=os.environ.get("TEST_MONGO_URL", "memory://"),
                db_name=f"client_platform_test_{uuid.uuid4().hex[:10]}", run_jobs=False,
                local_storage_dir=tempfile.mkdtemp(prefix="cp-test-"), jwt_secret="test-secret-" + "x" * 32,
                encryption_key="test-key-" + "y" * 32, cors_origins="http://localhost:5173",
                smtp_host="", email_from="", review_account_email="", review_account_code="", log_level="WARNING",
                push_enabled=False)
    base.update(overrides)
    return Settings(**base)


class World:
    """Small helpers to build organizations, users, sessions and requests for a test."""

    def __init__(self, app):
        self.app = app
        self.svc = app.state.svc
        self.db = self.svc.db

    async def org(self, name="Acme Dental", **extra) -> dict:
        t = now()
        loc1, loc2 = new_id(), new_id()
        org = {"id": new_id(), "name": name, "slug": name.lower().replace(" ", "-") + "-" + new_id()[:6],
               "status": "active", "time_zone": "America/New_York", "is_demo": False,
               "require_second_factor": False, "features": dict(DEFAULT_FEATURES),
               "locations": [{"id": loc1, "name": "Main office", "address": None, "phone": None},
                             {"id": loc2, "name": "Second office", "address": None, "phone": None}],
               "allowed_email_domains": [], "entra_tenant_ids": [], "account_manager_id": None,
               "approver_ids": [], "integrations": {}, "created_at": t, "updated_at": t, **extra}
        await self.db.organizations.insert_one(dict(org))
        return org

    async def user(self, org=None, role="employee", kind="client", **extra) -> dict:
        t = now()
        uid = new_id()
        user = {"id": uid, "org_id": org["id"] if org else None, "kind": kind, "role": role, "scope": "org",
                "location_ids": [org["locations"][0]["id"]] if org else [], "name": f"{role.title()} {uid[:4]}",
                "email": f"{role}-{uid[:8]}@example.test", "phone": None, "job_title": None, "status": "active",
                "totp": {"enabled": False}, "notification_prefs": {}, "last_login_at": None, "deleted_at": None,
                "created_at": t, "updated_at": t, **extra}
        await self.db.users.insert_one(dict(user))
        return user

    async def staff(self, role="technician", **extra) -> dict:
        return await self.user(None, role, kind="staff", **extra)

    async def login(self, user, platform="ios", device_id=None) -> dict:
        """Sign in without the code steps and return the Authorization header."""
        device = DeviceIn(id=device_id or ("dev-" + new_id()[:12]), platform=platform, name="Test phone")
        out = await auth_service.sign_in(self.svc, user, device, "203.0.113.9", "test", Response())
        return {"Authorization": f"Bearer {out['access_token']}"}

    async def push_token(self, user, headers, client) -> str:
        token = f"ExponentPushToken[{new_id()[:20].replace('-', '')}]"
        r = await client.post("/api/v1/me/push-token", json={"token": token, "platform": "ios"}, headers=headers)
        assert r.status_code == 200, r.text
        return token

    async def ticket(self, client, headers, **body) -> dict:
        payload = {"category": "computer", "description": "My laptop will not start. It shows a black screen."}
        payload.update(body)
        r = await client.post("/api/v1/tickets", json=payload, headers=headers)
        assert r.status_code == 201, r.text
        return r.json()


async def fake_articles(svc) -> list[dict]:
    return [{"id": "a1", "title": "Managed IT vs. Co-Managed IT", "excerpt": "How to choose.", "read": "5 min read",
             "image": "/images/a.webp", "category": "MANAGED IT", "date": "12 Dec 2026", "published": True},
            {"id": "a2", "title": "Draft article", "published": False}]


@pytest_asyncio.fixture
async def app():
    application = create_app(make_settings())
    application.state.svc.inline_tasks = True
    application.state.svc.article_fetcher = fake_articles   # tests never call the real website
    await ensure_indexes(application.state.svc.db, application.state.svc.settings.in_memory)
    yield application
    if not application.state.svc.settings.in_memory:
        await application.state.svc.db.client.drop_database(application.state.svc.settings.db_name)


@pytest_asyncio.fixture
async def client(app):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


@pytest.fixture
def world(app) -> World:
    return World(app)


def png_bytes(with_gps: bool = False) -> bytes:
    """A small real photo for upload tests, optionally carrying a GPS position in its metadata."""
    import io

    from PIL import Image
    img = Image.new("RGB", (64, 48), "#084c98")
    buf = io.BytesIO()
    if with_gps:
        exif = Image.Exif()
        exif[0x010F] = "TestCam"
        gps = exif.get_ifd(0x8825)
        gps[1], gps[2] = "N", (40.0, 42.0, 46.0)
        gps[3], gps[4] = "W", (74.0, 0.0, 21.0)
        img.save(buf, format="JPEG", exif=exif)
    else:
        img.save(buf, format="PNG")
    return buf.getvalue()


def mp4_bytes(seconds: float, video: bool = True) -> bytes:
    """A minimal MP4 container with a length and one track, enough for the upload checks."""
    import struct

    def box(kind: bytes, payload: bytes) -> bytes:
        return struct.pack(">I4s", 8 + len(payload), kind) + payload

    timescale = 1000
    mvhd = box(b"mvhd", bytes(4) + bytes(8) + struct.pack(">II", timescale, int(seconds * timescale)) + bytes(80))
    hdlr = box(b"hdlr", bytes(8) + (b"vide" if video else b"soun") + bytes(13))
    trak = box(b"trak", box(b"mdia", hdlr))
    brand = b"isom" if video else b"M4A "
    return box(b"ftyp", brand + bytes(4) + brand) + box(b"moov", mvhd + trak) + box(b"mdat", b"\x00" * 64)
