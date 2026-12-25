"""Checks on uploaded files. The type is read from the file's content, never from its name."""
import struct
from pathlib import Path

MB = 1024 * 1024
# mime -> (kind, largest size in bytes)
ALLOWED: dict[str, tuple[str, int]] = {
    "image/jpeg": ("image", 10 * MB),
    "image/png": ("image", 10 * MB),
    "image/heic": ("image", 10 * MB),
    "video/mp4": ("video", 100 * MB),
    "video/quicktime": ("video", 100 * MB),
    "audio/mp4": ("audio", 25 * MB),
    "application/pdf": ("file", 25 * MB),
}
MAX_UPLOAD = 100 * MB
MAX_VIDEO_SECONDS = 60
MAX_AUDIO_SECONDS = 5 * 60
EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "video/mp4": "mp4",
              "video/quicktime": "mov", "audio/mp4": "m4a", "application/pdf": "pdf"}
_HEIC_BRANDS = {b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1", b"heim", b"heis"}


def sniff(head: bytes) -> str | None:
    """Tell the file type from its first bytes. Returns None for anything not on the allow-list."""
    if head[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if head[:5] == b"%PDF-":
        return "application/pdf"
    if len(head) >= 12 and head[4:8] == b"ftyp":
        brand = head[8:12]
        if brand in _HEIC_BRANDS:
            return "image/heic"
        if brand in (b"M4A ", b"M4B "):
            return "audio/mp4"
        if brand == b"qt  ":
            return "video/quicktime"
        return "video/mp4"
    return None


def _boxes(f, end: int):
    """Yield (type, start of content, end of box) for the boxes between the current position and end."""
    while f.tell() + 8 <= end:
        start = f.tell()
        header = f.read(8)
        if len(header) < 8:
            return
        size, kind = struct.unpack(">I4s", header)
        if size == 1:
            size = struct.unpack(">Q", f.read(8))[0]
        elif size == 0:
            size = end - start
        if size < 8 or start + size > end:
            return
        yield kind, f.tell(), start + size
        f.seek(start + size)


def mp4_info(path: Path) -> dict:
    """Length in seconds and whether there is a picture track, from an MP4, MOV or M4A file."""
    info = {"duration": None, "has_video": False}
    total = path.stat().st_size
    with path.open("rb") as f:
        for kind, start, end in _boxes(f, total):
            if kind != b"moov":
                continue
            f.seek(start)
            for k2, s2, e2 in list(_boxes(f, end)):
                f.seek(s2)
                if k2 == b"mvhd":
                    version = f.read(1)[0]
                    f.read(3)
                    if version == 1:
                        f.read(16)
                        timescale, duration = struct.unpack(">IQ", f.read(12))
                    else:
                        f.read(8)
                        timescale, duration = struct.unpack(">II", f.read(8))
                    if timescale:
                        info["duration"] = duration / timescale
                elif k2 == b"trak":
                    for k3, s3, e3 in list(_boxes(f, e2)):
                        if k3 != b"mdia":
                            continue
                        f.seek(s3)
                        for k4, s4, _ in list(_boxes(f, e3)):
                            if k4 == b"hdlr":
                                f.seek(s4 + 8)
                                if f.read(4) == b"vide":
                                    info["has_video"] = True
            break
    return info


def clean_image(source: Path, mime: str) -> tuple[Path, str]:
    """Re-save a photo without its metadata, so GPS position and device details are removed.
    HEIC photos become JPEG, which every browser can show."""
    from PIL import Image, ImageOps
    if mime == "image/heic":
        try:
            import pillow_heif
        except ImportError as exc:  # pragma: no cover - optional dependency missing on the server
            raise ValueError("HEIC photos are not supported on this server") from exc
        pillow_heif.register_heif_opener()
    with Image.open(source) as img:
        img = ImageOps.exif_transpose(img)
        if max(img.size) > 2400:
            img.thumbnail((2400, 2400))
        if mime == "image/png":
            out = source.with_suffix(".clean.png")
            clean = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
            clean.save(out, format="PNG")
            return out, "image/png"
        out = source.with_suffix(".clean.jpg")
        img.convert("RGB").save(out, format="JPEG", quality=85)
        return out, "image/jpeg"
