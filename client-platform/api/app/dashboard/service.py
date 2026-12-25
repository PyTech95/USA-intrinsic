"""Overview numbers and the monthly service report. Every number is calculated from the
platform's own requests. Nothing is estimated or made up."""
from datetime import datetime, timedelta
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo

from ..config import COMPANY_NAME
from ..errors import ApiError
from ..models import CATEGORY_LABELS, OPEN_STATUSES
from ..notifications.service import notify
from ..services import Services
from ..util import aware, median, month_label, month_range, new_id, now, to_db

FONTS = Path(__file__).resolve().parent.parent / "assets" / "fonts"


def _local(dt: datetime, tz: str) -> datetime:
    return aware(dt).astimezone(ZoneInfo(tz))


async def compute(svc: Services, org: dict, year: int, month: int, location_ids: list[str] | None = None) -> dict:
    tz = org.get("time_zone") or "America/New_York"
    start, end = month_range(year, month, tz)
    base: dict = {"org_id": org["id"]}
    if location_ids is not None:
        base["location_id"] = {"$in": location_ids}
    t = now()
    today = _local(t, tz)
    monday = (today - timedelta(days=today.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    weeks_start = to_db(monday - timedelta(weeks=7))
    created = await svc.db.tickets.find(
        {**base, "created_at": {"$gte": min(start, weeks_start), "$lt": max(end, t + timedelta(days=1))}},
        {"_id": 0, "created_at": 1, "first_response_at": 1, "category": 1}).to_list(length=None)
    in_month = [d for d in created if start <= d["created_at"] < end]
    replies = [(d["first_response_at"] - d["created_at"]).total_seconds() / 60
               for d in in_month if d.get("first_response_at")]
    resolved = await svc.db.tickets.count_documents(
        {**base, "status": {"$in": ["resolved", "closed"]}, "resolved_at": {"$gte": start, "$lt": end}})
    rated = await svc.db.tickets.find({**base, "csat.at": {"$gte": start, "$lt": end}},
                                      {"_id": 0, "csat": 1}).to_list(length=None)
    scores = [d["csat"]["score"] for d in rated if d.get("csat")]
    # Open right now: with the service desk. A request that still waits for the client's own
    # approval is not counted until it is approved.
    open_now = await svc.db.tickets.count_documents({**base, "status": {"$in": list(OPEN_STATUSES)},
                                                     "approval_status": {"$ne": "waiting"}})

    weeks = []
    for i in range(8):
        ws = monday - timedelta(weeks=7 - i)
        a, b = to_db(ws), to_db(ws + timedelta(weeks=1))
        weeks.append({"label": f"{ws:%b} {ws.day}", "start": a,
                      "count": sum(1 for d in created if a <= d["created_at"] < b)})
    month_weeks = []
    first = _local(start, tz)
    last = _local(end, tz)
    n, cursor = 1, first
    while cursor < last:
        nxt = min(cursor + timedelta(days=7), last)
        a, b = to_db(cursor), to_db(nxt)
        month_weeks.append({"label": f"Week {n}", "start": a,
                            "count": sum(1 for d in in_month if a <= d["created_at"] < b)})
        n, cursor = n + 1, nxt
    cats: dict = {}
    for d in in_month:
        cats[d["category"]] = cats.get(d["category"], 0) + 1
    med = median(replies)
    return {
        "year": year, "month": month, "month_label": month_label(year, month), "resolved": resolved,
        "median_first_reply_minutes": round(med, 1) if med is not None else None,
        "average_rating": round(sum(scores) / len(scores), 1) if scores else None, "ratings": len(scores),
        "open_now": open_now, "weeks": weeks, "month_weeks": month_weeks,
        "by_category": [{"category": c, "label": CATEGORY_LABELS.get(c, c), "count": n}
                        for c, n in sorted(cats.items(), key=lambda x: -x[1])],
        "is_demo": bool(org.get("is_demo")),
    }


def _font_face() -> str:
    faces = []
    for family, weight, name in (("DM Sans", 400, "dm-sans-latin-400-normal.woff2"),
                                 ("DM Sans", 700, "dm-sans-latin-700-normal.woff2"),
                                 ("Playfair Display", 700, "playfair-display-latin-700-normal.woff2")):
        path = FONTS / name
        if path.is_file():
            faces.append(f"@font-face{{font-family:'{family}';font-weight:{weight};"
                         f"src:url('{path.as_uri()}') format('woff2')}}")
    return "".join(faces)


def report_html(org: dict, data: dict) -> str:
    """The monthly service report as HTML: brand colors, the company's full name, plain words."""
    peak = max([w["count"] for w in data["month_weeks"]] + [1])
    bars = "".join(
        f'<div class="bar"><div class="fill" style="height:{max(4, round(w["count"] / peak * 120))}px"></div>'
        f'<div class="n">{w["count"]}</div><div class="l">{escape(w["label"])}</div></div>'
        for w in data["month_weeks"])
    cats = "".join(f'<tr><td>{escape(c["label"])}</td><td class="r">{c["count"]}</td></tr>'
                   for c in data["by_category"]) or '<tr><td colspan="2">No requests this month.</td></tr>'
    med = data["median_first_reply_minutes"]
    rating = data["average_rating"]
    sample = '<div class="sample">Sample data</div>' if data.get("is_demo") else ""
    cards = "".join(
        f'<div class="card"><div class="num">{number}</div><div class="lab">{escape(label)}</div></div>'
        for number, label in (
            (data["resolved"], "requests resolved"),
            (f"{med:g} min" if med is not None else "-", "median first reply"),
            (f"{rating:.1f} / 5" if rating is not None else "-", f"average rating ({data['ratings']} ratings)"),
            (data["open_now"], "open right now")))
    generated = _local(now(), org.get("time_zone") or "America/New_York")
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
{_font_face()}
@page {{ size: Letter; margin: 0 }}
body {{ margin:0; font-family:'DM Sans',Arial,sans-serif; color:#1a1a2e; font-size:11pt }}
.head {{ background:#00388e; color:#fff; padding:34px 48px 30px }}
.brand {{ font-family:'Playfair Display',Georgia,serif; font-weight:700; font-size:13pt; letter-spacing:.02em }}
h1 {{ font-family:'Playfair Display',Georgia,serif; font-weight:700; font-size:26pt; margin:18px 0 4px }}
.sub {{ color:#c8d2de; font-size:11pt }}
.sample {{ display:inline-block; margin-top:12px; background:#faaf6a; color:#1a1a2e; font-weight:700;
          font-size:9pt; padding:3px 10px; border-radius:20px }}
.body {{ padding:30px 48px }}
.cards {{ display:flex; gap:14px }}
.card {{ flex:1; border:1px solid #c8d2de; border-radius:12px; padding:16px 16px 14px; background:#fff }}
.num {{ font-family:'Playfair Display',Georgia,serif; font-weight:700; font-size:24pt; color:#084c98 }}
.lab {{ color:#6b7a78; font-size:9.5pt; margin-top:2px }}
h2 {{ font-family:'Playfair Display',Georgia,serif; font-size:14pt; color:#084c98; margin:30px 0 12px }}
.chart {{ display:flex; align-items:flex-end; gap:22px; height:170px; padding:10px 6px 0;
         border-bottom:1px solid #c8d2de }}
.bar {{ text-align:center; width:70px }} .fill {{ background:#084c98; border-radius:6px 6px 0 0; margin:0 12px }}
.n {{ font-weight:700; margin-top:4px }} .l {{ color:#6b7a78; font-size:9pt; padding-bottom:6px }}
table {{ width:100%; border-collapse:collapse }} td {{ padding:8px 4px; border-bottom:1px solid #eef1f7 }}
.r {{ text-align:right; font-weight:700 }}
.foot {{ position:fixed; bottom:26px; left:48px; right:48px; color:#6b7a78; font-size:8.5pt;
        border-top:1px solid #eef1f7; padding-top:8px }}
</style></head><body>
<div class="head"><div class="brand">{escape(COMPANY_NAME)}</div><h1>Monthly service report</h1>
<div class="sub">{escape(org["name"])} · {escape(data["month_label"])}</div>{sample}</div>
<div class="body">
<div class="cards">{cards}</div>
<h2>Requests per week</h2><div class="chart">{bars}</div>
<h2>Requests by topic</h2><table>{cats}</table>
</div>
<div class="foot">All numbers are calculated from the requests in the {escape(COMPANY_NAME)} client app and portal.
Created {generated:%b} {generated.day}, {generated:%Y}.</div>
</body></html>"""


def to_pdf(html: str) -> bytes:
    try:
        from weasyprint import HTML
    except Exception as exc:  # noqa: BLE001 - missing system libraries raise OSError at import
        raise ApiError(503, "The report cannot be created on this server right now.", "pdf_unavailable") from exc
    return HTML(string=html).write_pdf()


async def report_pdf(svc: Services, org: dict, year: int, month: int, location_ids: list[str] | None = None) -> bytes:
    import asyncio
    data = await compute(svc, org, year, month, location_ids)
    return await asyncio.to_thread(to_pdf, report_html(org, data))


async def store_report(svc: Services, org: dict, year: int, month: int, *, tell: bool = True) -> dict:
    """Create the report of a finished month once and keep it in Documents, under Reports."""
    period = f"{year:04d}-{month:02d}"
    existing = await svc.db.documents.find_one({"org_id": org["id"], "kind": "monthly_report", "period": period},
                                               {"_id": 0})
    if existing:
        return existing
    pdf = await report_pdf(svc, org, year, month)
    t = now()
    att_id, doc_id = new_id(), new_id()
    key = f"{org['id']}/{t:%Y/%m}/{att_id}.pdf"
    await svc.storage.put(key, pdf)
    import hashlib
    await svc.db.attachments.insert_one({
        "id": att_id, "org_id": org["id"], "owner_id": None, "kind": "file", "mime": "application/pdf",
        "size": len(pdf), "storage_path": key, "sha256": hashlib.sha256(pdf).hexdigest(),
        "duration_seconds": None, "name": f"monthly-service-report-{period}.pdf", "ticket_id": None,
        "document_id": doc_id, "created_at": t, "updated_at": t})
    doc = {"id": doc_id, "org_id": org["id"], "category": "reports", "kind": "monthly_report",
           "title": f"Monthly service report, {month_label(year, month)}", "period": period,
           "attachment_id": att_id, "min_role": "manager", "created_at": t, "updated_at": t}
    await svc.db.documents.insert_one(dict(doc))
    if tell:
        leads = await svc.db.users.find({"org_id": org["id"], "kind": "client", "status": "active",
                                         "role": {"$in": ["manager", "executive"]}},
                                        {"_id": 0, "id": 1}).to_list(length=None)
        await notify(svc, "report.ready", [u["id"] for u in leads], title="Your monthly report is ready",
                     body=doc["title"], link="/documents", push_body="Your monthly service report is ready.",
                     email={"subject": "Your monthly service report is ready", "heading": doc["title"],
                            "paragraphs": ["The report for last month is in Documents, under Reports."],
                            "button_label": "Open Documents"})
    return doc


async def monthly_job(svc: Services) -> int:
    """During the first days of a month, create last month's report for every active organization
    that had requests."""
    made = 0
    orgs = await svc.db.organizations.find({"status": "active"}, {"_id": 0}).to_list(length=None)
    for org in orgs:
        tz = org.get("time_zone") or "America/New_York"
        local = _local(now(), tz)
        if local.day > 5:
            continue
        prev = local.replace(day=1) - timedelta(days=1)
        start, end = month_range(prev.year, prev.month, tz)
        if not await svc.db.tickets.count_documents({"org_id": org["id"], "created_at": {"$gte": start, "$lt": end}}):
            continue
        period = f"{prev.year:04d}-{prev.month:02d}"
        if await svc.db.documents.find_one({"org_id": org["id"], "kind": "monthly_report", "period": period}):
            continue
        try:
            await store_report(svc, org, prev.year, prev.month)
            made += 1
        except ApiError:
            break  # PDF creation is not available on this server
    return made
