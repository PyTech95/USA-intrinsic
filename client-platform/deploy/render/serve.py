"""A review demo on one web address (for example on Render): the API, the portal's files, the
phone app's browser preview and a start page for reviewers, served by one process.

Production does not use this file. There, nginx serves the portal and forwards /api
(deploy/nginx-portal.conf). This file exists so that a demo needs one service and one link:

    /                 the client portal, and /staff, the staff console
    /app/             the phone app in its browser preview (full screen; best opened on a phone)
    /review           the start page for reviewers: what to open, who to sign in as, films, documents
    /review/phone     the phone app preview in a phone-sized frame, for a computer
    /api/...          the platform API

Settings come from the environment exactly as for the API (api/.env.example). On Render the
service's own address is read from RENDER_EXTERNAL_URL when PORTAL_URL is not set.

Run it where the port is reachable only through the platform's own proxy: the server trusts
the forwarded client address it is given. See README.md in this folder.
"""
import json
import mimetypes
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]                                   # the client-platform folder
sys.path.insert(0, str(ROOT / "api"))

_external = os.environ.get("RENDER_EXTERNAL_URL", "").rstrip("/")
if _external:
    # The live connection is only accepted from the portal's own address, and emails link to it.
    os.environ.setdefault("PORTAL_URL", _external)
    os.environ.setdefault("CORS_ORIGINS", _external)

from starlette.responses import FileResponse, PlainTextResponse, RedirectResponse, Response  # noqa: E402

PORTAL = Path(os.environ.get("PORTAL_DIST") or ROOT / "portal" / "dist")
PHONE = Path(os.environ.get("APP_DIST") or ROOT / "mobile" / "dist-web")
SITE = HERE / "site"
WEBSITE = os.environ.get("WEBSITE_URL", "https://intrinsicamerica.com").rstrip("/")
SLEEPS = os.environ.get("REVIEW_SLEEPS_WHEN_IDLE", "").strip().lower() in ("1", "true", "yes")

mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("font/ttf", ".ttf")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("video/mp4", ".mp4")

PAGE = "text/html; charset=utf-8"
# Text files have a .gz copy beside them (squeeze.py), so nothing is compressed while serving.
SQUEEZED = {".html", ".js", ".css", ".json", ".svg", ".webmanifest", ".txt", ".map", ".ico"}
ALWAYS = {
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Robots-Tag": "noindex, nofollow",                 # a demo is not for search engines
}


def page_rules(kind: str, live: str) -> dict[str, str]:
    """Headers of a page, by kind. The portal's are the ones deploy/nginx-portal.conf sets."""
    if kind == "portal":
        return {
            "X-Frame-Options": "DENY",
            "Permissions-Policy": "geolocation=(), camera=(), microphone=(), payment=(), usb=()",
            "Content-Security-Policy": (
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                f"img-src 'self' data: blob: {WEBSITE}; font-src 'self'; "
                f"connect-src 'self' {live} https://login.microsoftonline.com; media-src 'self' blob:; "
                "object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"),
        }
    if kind == "phone":
        # The preview is shown inside the frame on /review/phone, and may use the camera for a photo.
        return {
            "X-Frame-Options": "SAMEORIGIN",
            "Permissions-Policy": "geolocation=(), camera=(self), microphone=(self), payment=(), usb=()",
            "Content-Security-Policy": (
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                f"img-src 'self' data: blob: {WEBSITE}; font-src 'self' data:; connect-src 'self' blob: data: {live}; "
                "media-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'self'"),
        }
    return {                                              # the two pages of this folder
        "X-Frame-Options": "DENY",
        "Permissions-Policy": "geolocation=(), camera=(self), microphone=(self), payment=(), usb=()",
        "Content-Security-Policy": (
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; "
            "media-src 'self'; connect-src 'self'; frame-src 'self'; object-src 'none'; "
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"),
    }


def inside(base: Path, relative: str) -> Path | None:
    """The file below `base`, or None if the path leaves the folder or is not a file."""
    try:
        target = (base / relative.lstrip("/")).resolve()
        target.relative_to(base.resolve())
    except (ValueError, OSError):
        return None
    return target if target.is_file() else None


def looks_like_a_file(path: str) -> bool:
    return "." in path.rsplit("/", 1)[-1]


def find(path: str) -> tuple[Path | None, str, str]:
    """Which file answers this address: (file, kind of page, cache rule). No file means 404."""
    if path in ("/review", "/review/"):
        return SITE / "index.html", "review", "no-cache"
    if path in ("/review/phone", "/review/phone/"):
        return SITE / "phone.html", "review", "no-cache"
    if path.startswith("/review/static/"):
        return inside(SITE / "static", path[len("/review/static/"):]), "review", "no-cache"
    if path.startswith("/review/media/"):
        # Films and documents for reviewers. The folder is filled on the review branch only.
        return inside(SITE / "media", path[len("/review/media/"):]), "review", "public, max-age=3600"
    if path.startswith("/review/"):
        return None, "review", "no-cache"
    if path == "/app" or path.startswith("/app/"):
        inner = path[len("/app"):] or "/"
        found = inside(PHONE, inner) if inner != "/" else None
        if found:
            fingerprinted = inner.startswith(("/_expo/", "/assets/"))
            return found, "phone", "public, max-age=31536000, immutable" if fingerprinted else "no-cache"
        if looks_like_a_file(inner):
            return None, "phone", "no-cache"             # a missing file is a real 404, never the app's shell
        return PHONE / "index.html", "phone", "no-cache"
    found = inside(PORTAL, path) if path != "/" else None
    if found:
        if path.startswith("/assets/"):
            return found, "portal", "public, max-age=31536000, immutable"
        fresh = found.name in ("sw.js", "manifest.webmanifest", "index.html")
        return found, "portal", "no-cache" if fresh else "public, max-age=3600"
    if path.startswith("/assets/") or looks_like_a_file(path):
        return None, "portal", "no-cache"
    return PORTAL / "index.html", "portal", "no-cache"   # every other address is a screen of the portal


def answer(scope) -> Response:
    """The answer for everything that is not the API."""
    path = scope["path"]
    headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
    secure = headers.get("x-forwarded-proto", scope.get("scheme", "http")).split(",")[0].strip() == "https"
    live = ("wss://" if secure else "ws://") + headers.get("host", "localhost")
    if scope["method"] not in ("GET", "HEAD"):
        return PlainTextResponse("Method not allowed", status_code=405, headers={"Allow": "GET, HEAD"})
    if path == "/app":
        return RedirectResponse("/app/", status_code=308)
    if path == "/robots.txt":
        return PlainTextResponse("User-agent: *\nDisallow: /\n")
    if path == "/review/config.json":
        # What the start page cannot know by itself. Never a code, a key or an address.
        body = json.dumps({"sleeps_when_idle": SLEEPS})
        return Response(body, media_type="application/json", headers={"Cache-Control": "no-store"})
    file, kind, cache = find(path)
    if file is None or not file.is_file():
        response: Response = PlainTextResponse("Not found", status_code=404, headers={"Cache-Control": "no-store"})
        response.headers.update(page_rules(kind, live))
        return response
    media_type = PAGE if file.suffix == ".html" else (mimetypes.guess_type(file.name)[0] or "application/octet-stream")
    extra = {"Cache-Control": cache}
    send = file
    if file.suffix in SQUEEZED:
        extra["Vary"] = "Accept-Encoding"
        squeezed = file.with_name(file.name + ".gz")
        if "gzip" in headers.get("accept-encoding", "") and "range" not in headers and squeezed.is_file():
            send, extra["Content-Encoding"] = squeezed, "gzip"
    if file.suffix == ".html":
        extra.update(page_rules(kind, live))
    elif file.suffix == ".pdf":
        extra["Content-Disposition"] = f'inline; filename="{file.name}"'
    return FileResponse(send, media_type=media_type, headers=extra)


async def files(scope, receive, send):
    response = answer(scope)
    response.headers.update(ALWAYS)
    await response(scope, receive, send)


def can_make_reports() -> bool:
    """The monthly report needs system libraries (Pango). Without them the API still starts and
    answers "the report cannot be created on this server", so the start of the demo says which it is."""
    try:
        from app.dashboard.service import to_pdf
        return to_pdf("<p>Check</p>").startswith(b"%PDF")
    except Exception:  # noqa: BLE001 - any failure means: no reports here
        return False


def build():
    """The whole demo as one ASGI application."""
    missing = [str(p) for p in (PORTAL / "index.html", PHONE / "index.html") if not p.is_file()]
    if missing:
        raise SystemExit("Build the portal and the phone app's browser preview first (see deploy/render/README.md). "
                         "Missing: " + ", ".join(missing))
    from app.main import create_app
    api = create_app()
    films = (SITE / "media" / "manifest.json").is_file()
    squeezed = (PORTAL / "index.html.gz").is_file()
    # How many staff accounts were set up for named people. The number only: never a name or an address.
    named = len(api.state.svc.settings.demo_staff)
    print(json.dumps({"message": "review_demo", "address": os.environ.get("PORTAL_URL", ""),
                      "monthly_report_pdf": can_make_reports(), "films_and_documents": films,
                      "files_kept_compressed": squeezed, "says_it_sleeps": SLEEPS,
                      "staff_accounts_for_named_people": named}), flush=True)

    async def demo(scope, receive, send):
        path = scope.get("path", "")
        if scope["type"] != "http" or path == "/api" or path.startswith("/api/"):
            await api(scope, receive, send)              # also start-up, shut-down and the live connection
        else:
            await files(scope, receive, send)

    return demo


if __name__ == "__main__":
    import uvicorn
    # No access log: the API writes its own request log without addresses, and visitors' addresses stay out of the logs.
    uvicorn.run(build(), host="0.0.0.0", port=int(os.environ.get("PORT", "10000")),  # noqa: S104 - behind the platform's proxy
                proxy_headers=True, forwarded_allow_ips="*", access_log=False,
                log_level=os.environ.get("LOG_LEVEL", "info").lower())
