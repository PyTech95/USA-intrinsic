"""Small helpers shared by every module: time, ids, pagination, public output."""
import base64
import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from .errors import ApiError


def now() -> datetime:
    """Current time as naive UTC, cut to milliseconds (what MongoDB stores)."""
    dt = datetime.now(timezone.utc).replace(tzinfo=None)
    return dt.replace(microsecond=dt.microsecond // 1000 * 1000)


def new_id() -> str:
    return str(uuid.uuid4())


def to_db(dt: datetime | None) -> datetime | None:
    """Turn a datetime from a request into naive UTC for storage."""
    if dt is None:
        return None
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt.replace(microsecond=dt.microsecond // 1000 * 1000)


def aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def iso(dt: datetime | None) -> str | None:
    return aware(dt).isoformat().replace("+00:00", "Z") if dt else None


def parse_iso(value: str) -> datetime:
    try:
        return to_db(datetime.fromisoformat(value.replace("Z", "+00:00")))
    except ValueError as exc:
        raise ApiError(400, "That date is not valid.", "bad_date") from exc


def pub(value: Any) -> Any:
    """Prepare a database document for the outside: no Mongo _id, datetimes carry UTC."""
    if isinstance(value, dict):
        return {k: pub(v) for k, v in value.items() if k != "_id"}
    if isinstance(value, list):
        return [pub(v) for v in value]
    if isinstance(value, datetime):
        return aware(value)
    return value


def stamp(doc: dict) -> dict:
    t = now()
    doc.setdefault("id", new_id())
    doc.setdefault("created_at", t)
    doc["updated_at"] = t
    return doc


def encode_cursor(doc: dict, field: str) -> str:
    raw = json.dumps([iso(doc[field]), doc["id"]]).encode()
    return base64.urlsafe_b64encode(raw).decode()


def decode_cursor(cursor: str) -> tuple[datetime, str]:
    try:
        ts, id_ = json.loads(base64.urlsafe_b64decode(cursor.encode()))
        return parse_iso(ts), str(id_)
    except Exception as exc:  # noqa: BLE001 - any malformed cursor is the same client error
        raise ApiError(400, "That page link is not valid.", "bad_cursor") from exc


async def paginate(coll, query: dict, *, limit: int | None = 20, cursor: str | None = None,
                   field: str = "created_at") -> tuple[list[dict], str | None]:
    """Newest first. Returns the page and the cursor of the next page (or None)."""
    limit = max(1, min(int(limit or 20), 100))
    q = dict(query)
    if cursor:
        ts, id_ = decode_cursor(cursor)
        page = {"$or": [{field: {"$lt": ts}}, {field: ts, "id": {"$lt": id_}}]}
        q = {"$and": [q, page]} if q else page
    docs = await coll.find(q, {"_id": 0}).sort([(field, -1), ("id", -1)]).limit(limit + 1).to_list(length=limit + 1)
    nxt = None
    if len(docs) > limit:
        docs = docs[:limit]
        nxt = encode_cursor(docs[-1], field)
    return docs, nxt


def page(items: list, next_cursor: str | None = None) -> dict:
    return {"items": items, "next_cursor": next_cursor}


_SENTENCE_END = re.compile(r"(?<=[.!?])\s|\n")


def first_sentence(text: str, limit: int = 80) -> str:
    """The subject of a request: its first sentence, shortened at a word."""
    text = " ".join((text or "").strip().split("\n")[0].split())
    part = _SENTENCE_END.split(text, maxsplit=1)[0].strip().rstrip(".!?")
    if len(part) <= limit:
        return part or "Request"
    cut = part[:limit].rsplit(" ", 1)[0].rstrip(",;:")
    return cut + "…"


def display_name(name: str) -> str:
    """How a staff member is shown to clients: first name and initial, 'Michael R.'."""
    parts = (name or "").split()
    if len(parts) < 2:
        return name or "Service Desk"
    last = parts[-1]
    return f"{parts[0]} {last[0].upper()}."


def initials(name: str) -> str:
    parts = [p for p in (name or "").replace(".", " ").split() if p]
    return "".join(p[0].upper() for p in parts[:2]) or "?"


def month_range(year: int, month: int, tz: str) -> tuple[datetime, datetime]:
    """Start and end of a calendar month in the organization's time zone, as naive UTC."""
    zone = ZoneInfo(tz or "America/New_York")
    start = datetime(year, month, 1, tzinfo=zone)
    end = datetime(year + (month == 12), month % 12 + 1, 1, tzinfo=zone)
    return to_db(start), to_db(end)


def default_month(tz: str, today: datetime | None = None) -> tuple[int, int]:
    """The month a report opens on: this month, or last month during the first seven days."""
    local = aware(today or now()).astimezone(ZoneInfo(tz or "America/New_York"))
    if local.day < 8:
        local = local.replace(day=1) - timedelta(days=1)
    return local.year, local.month


def month_label(year: int, month: int) -> str:
    return datetime(year, month, 1).strftime("%B %Y")


def median(values: list[float]) -> float | None:
    if not values:
        return None
    s = sorted(values)
    mid = len(s) // 2
    return s[mid] if len(s) % 2 else (s[mid - 1] + s[mid]) / 2
