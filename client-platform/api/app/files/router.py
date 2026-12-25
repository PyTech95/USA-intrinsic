"""Uploads and downloads. Files are stored outside the web root under random names and are only
served through this router, which checks the organization and the role every time."""
import asyncio
import hashlib
import logging
import tempfile
from pathlib import Path

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import FileResponse

from ..deps import CtxDep, Svc, limit
from ..errors import ApiError, not_found
from ..models import AttachmentOut
from ..tickets import service as tickets
from ..util import new_id, now
from ..views import public_attachment
from . import inspect

logger = logging.getLogger("client_platform")
router = APIRouter(prefix="/files", tags=["Files"])
CHUNK = 1024 * 1024


def scan_for_viruses(path: Path) -> None:
    """Hook for virus scanning. Connect a scanner here; raise ValueError to refuse a file."""
    return None


async def _receive(upload: UploadFile) -> tuple[Path, int, bytes]:
    tmp = Path(tempfile.mkstemp(prefix="upload-")[1])
    size, head = 0, b""
    with tmp.open("wb") as out:
        while chunk := await upload.read(CHUNK):
            if not head:
                head = chunk[:32]
            size += len(chunk)
            if size > inspect.MAX_UPLOAD:
                out.close()
                tmp.unlink(missing_ok=True)
                raise ApiError(413, "That file is too large.", "file_too_large")
            out.write(chunk)
    return tmp, size, head


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(CHUNK):
            digest.update(chunk)
    return digest.hexdigest()


async def store_upload(svc, *, upload: UploadFile, org_id: str, owner_id: str) -> dict:
    tmp, size, head = await _receive(upload)
    final = tmp
    try:
        mime = inspect.sniff(head)
        if mime not in inspect.ALLOWED:
            raise ApiError(415, "This kind of file is not accepted. Please send a photo, a video, a voice note "
                                "or a PDF.", "file_type_not_allowed")
        kind, max_size = inspect.ALLOWED[mime]
        duration = None
        if mime in ("video/mp4", "video/quicktime", "audio/mp4"):
            info = await asyncio.to_thread(inspect.mp4_info, tmp)
            if info["duration"] is None:
                raise ApiError(415, "This recording could not be read. Please record it again.", "file_unreadable")
            duration = round(info["duration"], 1)
            if not info["has_video"]:
                kind, mime, max_size = "audio", "audio/mp4", inspect.ALLOWED["audio/mp4"][1]
            limit_s = inspect.MAX_VIDEO_SECONDS if kind == "video" else inspect.MAX_AUDIO_SECONDS
            if duration > limit_s + 2:
                msg = "Videos can be up to 60 seconds long." if kind == "video" \
                    else "Voice notes can be up to 5 minutes long."
                raise ApiError(413, msg, "recording_too_long")
        if size > max_size:
            raise ApiError(413, f"That file is too large. The limit is {max_size // inspect.MB} MB.",
                           "file_too_large")
        if kind == "image":
            try:
                final, mime = await asyncio.to_thread(inspect.clean_image, tmp, mime)
            except Exception as exc:  # noqa: BLE001 - a broken image is a client error
                raise ApiError(415, "This photo could not be read. Please take it again.", "file_unreadable") from exc
            size = final.stat().st_size
        try:
            scan_for_viruses(final)
        except ValueError as exc:
            raise ApiError(415, "This file was refused by the safety check.", "file_refused") from exc
        t = now()
        att_id = new_id()
        key = f"{org_id}/{t:%Y/%m}/{att_id}.{inspect.EXTENSIONS[mime]}"
        sha = await asyncio.to_thread(_sha256, final)
        await svc.storage.save(key, final)
        name = (upload.filename or "").replace("\\", "/").split("/")[-1][:120] or None
        doc = {"id": att_id, "org_id": org_id, "owner_id": owner_id, "kind": kind, "mime": mime, "size": size,
               "storage_path": key, "sha256": sha, "duration_seconds": duration, "name": name,
               "ticket_id": None, "document_id": None, "created_at": t, "updated_at": t}
        await svc.db.attachments.insert_one(dict(doc))
        return doc
    finally:
        for p in {tmp, final}:
            p.unlink(missing_ok=True)


@router.post("", response_model=AttachmentOut, status_code=201)
async def upload_file(ctx: CtxDep, svc: Svc, file: UploadFile = File(...), org_id: str | None = None):
    """Upload a photo, video, voice note or PDF, then attach it to a request or a message.
    Staff name the organization the file is for."""
    await limit(svc, "upload:" + ctx.id, 60, 3600)
    target_org = ctx.org_id
    if ctx.is_staff:
        org = await svc.db.organizations.find_one({"id": org_id}, {"_id": 0, "id": 1}) if org_id else None
        if not org:
            raise ApiError(400, "Choose the organization this file is for.", "org_required")
        target_org = org["id"]
    doc = await store_upload(svc, upload=file, org_id=target_org, owner_id=ctx.id)
    return public_attachment(doc)


async def serve(svc, att: dict, *, download_name: str | None = None) -> FileResponse:
    try:
        path = svc.storage.path(att["storage_path"])
    except ValueError as exc:
        raise not_found("That file") from exc
    if not path.is_file():
        raise not_found("That file")
    headers = {"X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"}
    return FileResponse(path, media_type=att["mime"], headers=headers, filename=download_name,
                        content_disposition_type="attachment" if download_name else "inline")


@router.get("/{file_id}")
async def get_file(file_id: str, ctx: CtxDep, svc: Svc):
    att = await svc.db.attachments.find_one({"id": file_id}, {"_id": 0})
    if not att:
        raise not_found("That file")
    if not ctx.is_staff:
        if att["org_id"] != ctx.org_id or att.get("document_id"):
            raise not_found("That file")  # documents go through /documents/{id}/download, which is audited
        if att.get("ticket_id"):
            await tickets.get_visible(svc, ctx, att["ticket_id"])
        elif att["owner_id"] != ctx.id:
            raise not_found("That file")
    return await serve(svc, att)
