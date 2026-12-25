"""Intrinsic Technology Group client platform API.

Start with:  uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8100
"""
import asyncio
import json
import logging
import secrets
import time
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware

from . import jobs
from .admin import publish as admin_publish
from .admin import router as admin
from .approvals import router as approvals
from .auth import router as auth
from .catalog import router as catalog
from .chat import router as chat
from .config import COMPANY_NAME, Settings, get_settings
from .dashboard import router as dashboard
from .db import close_client, ensure_indexes, make_client, ping
from .deps import get_ctx
from .documents import router as documents
from .errors import install_error_handlers, not_found
from .files import router as files
from .kb import router as kb
from .me import router as me
from .next import router as next_features
from .notices import router as notices
from .notifications import router as notifications
from .security import router as security
from .services import build_services
from .tickets import router as tickets
from .users import router as users
from .util import new_id

VERSION = "1.0.0"
_EXTRA_KEYS = ("request_id", "method", "path", "status", "ms", "user_id", "result", "demo_code")


class JsonFormatter(logging.Formatter):
    """Structured logs: one JSON object per line. Never codes, tokens, message text or file
    contents (the one exception is the sign-in code of a sample account in demo mode)."""

    def format(self, record: logging.LogRecord) -> str:
        out = {"time": self.formatTime(record, "%Y-%m-%dT%H:%M:%S%z"), "level": record.levelname,
               "logger": record.name, "message": record.getMessage()}
        for key in _EXTRA_KEYS:
            if hasattr(record, key):
                out[key] = getattr(record, key)
        if record.exc_info:
            out["error"] = self.formatException(record.exc_info)
        return json.dumps(out, default=str)


def configure_logging(settings: Settings) -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    logger = logging.getLogger("client_platform")
    logger.handlers = [handler]
    logger.setLevel(settings.log_level.upper())
    logger.propagate = False


def create_app(settings: Settings | None = None, db=None) -> FastAPI:
    settings = settings or get_settings()
    settings.check()
    configure_logging(settings)
    logger = logging.getLogger("client_platform")
    client = None
    if db is None:
        client = make_client(settings)
        db = client[settings.db_name]

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        svc = app.state.svc
        await ensure_indexes(svc.db, settings.in_memory)
        if settings.demo_mode and settings.in_memory and not await svc.db.organizations.count_documents({}):
            from .seed.demo import seed_demo
            await seed_demo(svc)  # a demo without a database server starts with the sample data
        if settings.demo_mode and not settings.demo_fixed_code:
            # No demo code was chosen: make one for this run, so a demo needs no secret in any file.
            settings.demo_fixed_code = str(secrets.randbelow(900_000) + 100_000)
            logger.warning("demo_code_for_this_run", extra={"demo_code": settings.demo_fixed_code})
            if settings.is_local:
                print(f"\n  Demo mode: sample accounts sign in with the code {settings.demo_fixed_code} "
                      "(both steps) until the API restarts.\n", flush=True)
        task = asyncio.create_task(jobs.run_forever(svc)) if settings.run_jobs else None
        logger.info("api_started")
        yield
        if task:
            task.cancel()
        if client is not None:
            await close_client(client)

    app = FastAPI(title=f"{COMPANY_NAME} client platform API", version=VERSION, lifespan=lifespan,
                  docs_url=None, redoc_url=None, openapi_url=None)
    app.state.svc = build_services(settings, db)
    install_error_handlers(app)

    @app.middleware("http")
    async def _request_wrapper(request: Request, call_next):
        request_id = (request.headers.get("x-request-id") or new_id())[:64]
        request.state.request_id = request_id
        started = time.perf_counter()
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        response.headers.setdefault("Cross-Origin-Resource-Policy", "same-site")
        if not settings.is_local:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        if request.url.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
        logger.info("request", extra={"request_id": request_id, "method": request.method,
                                      "path": request.url.path, "status": response.status_code,
                                      "ms": round((time.perf_counter() - started) * 1000),
                                      "user_id": getattr(request.state, "user_id", None)})
        return response

    app.add_middleware(CORSMiddleware, allow_origins=settings.origins, allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                       allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "X-Request-ID"],
                       expose_headers=["X-Request-ID", "Content-Disposition"])

    api = APIRouter(prefix="/api/v1")
    for module in (auth, me, tickets, chat, approvals, notices, security, kb, documents, catalog, dashboard,
                   notifications, files, users, next_features, admin, admin_publish):
        api.include_router(module.router)

    @api.get("/health", tags=["Health"])
    async def health():
        """The process is running."""
        return {"status": "ok", "version": VERSION}

    @api.get("/health/ready", tags=["Health"])
    async def ready():
        """The process is running and the database answers."""
        if not await ping(app.state.svc.db):
            return JSONResponse({"status": "not_ready"}, status_code=503)
        return {"status": "ready", "version": VERSION}

    app.include_router(api)

    @app.get("/health", include_in_schema=False)
    async def root_health():
        return {"status": "ok", "version": VERSION}

    async def _docs_guard(request: Request) -> None:
        """In production the interactive documentation is only for a signed-in administrator."""
        if settings.is_production:
            try:
                ctx = await get_ctx(request, app.state.svc)
            except Exception as exc:  # noqa: BLE001
                raise not_found("That page") from exc
            if not ctx.can("staff.admin"):
                raise not_found("That page")

    @app.get("/api/v1/openapi.json", include_in_schema=False)
    async def openapi(request: Request):
        await _docs_guard(request)
        return JSONResponse(app.openapi())

    @app.get("/api/v1/docs", include_in_schema=False)
    async def docs(request: Request):
        await _docs_guard(request)
        return get_swagger_ui_html(openapi_url="/api/v1/openapi.json", title=f"{COMPANY_NAME} client platform API")

    return app
