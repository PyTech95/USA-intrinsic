"""Overview for managers and executives, and the monthly service report as a PDF."""
import re
from typing import Annotated

from fastapi import APIRouter, Depends, Response

from ..audit import audit
from ..deps import Ctx, Svc, limit, org_of, require
from ..errors import ApiError, forbidden
from ..models import DashboardOut
from ..util import aware, default_month, month_range, now
from . import service

router = APIRouter(prefix="/dashboard", tags=["Overview"])


def _month(value: str | None, tz: str) -> tuple[int, int]:
    if not value:
        return default_month(tz)
    m = re.fullmatch(r"(\d{4})-(\d{2})", value)
    if not m or not 1 <= int(m.group(2)) <= 12 or not 2020 <= int(m.group(1)) <= 2100:
        raise ApiError(400, "Please choose a month.", "bad_month")
    return int(m.group(1)), int(m.group(2))


def _locations(ctx: Ctx, location_id: str | None = None) -> list[str] | None:
    """The offices the numbers cover: all of them, the manager's own, or the one office chosen
    in the office switcher (never one outside the manager's own)."""
    own = None if ctx.scope == "org" else ctx.location_ids
    if not location_id:
        return own
    if own is not None and location_id not in own:
        raise forbidden()
    return [location_id]


@router.get("", response_model=DashboardOut)
async def overview(svc: Svc, ctx: Annotated[Ctx, Depends(require("dashboard.view"))], month: str | None = None,
                   location_id: str | None = None):
    """Requests resolved, median time to first reply, average rating, open now, requests per week."""
    org = await org_of(ctx, svc)
    year, mon = _month(month, org["time_zone"] if "time_zone" in org else "America/New_York")
    return await service.compute(svc, org, year, mon, _locations(ctx, location_id))


@router.get("/report.pdf")
async def monthly_report(svc: Svc, ctx: Annotated[Ctx, Depends(require("dashboard.view"))],
                         month: str | None = None):
    """The branded monthly service report, from the same numbers as the overview. The report of
    a finished month is also kept in Documents."""
    await limit(svc, "report:" + ctx.id, 20, 3600)
    org = await org_of(ctx, svc)
    tz = org.get("time_zone") or "America/New_York"
    year, mon = _month(month, tz)
    pdf = await service.report_pdf(svc, org, year, mon, _locations(ctx))
    _, end = month_range(year, mon, tz)
    if end <= now() and ctx.scope == "org":
        await service.store_report(svc, org, year, mon, tell=False)
    await audit(svc, "document.downloaded", actor=ctx, target=f"monthly-report-{year:04d}-{mon:02d}",
                detail={"title": "Monthly service report", "category": "reports"})
    name = f"monthly-service-report-{year:04d}-{mon:02d}.pdf"
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{name}"',
                             "Cache-Control": "private, no-store"})


@router.get("/months")
async def months(svc: Svc, ctx: Annotated[Ctx, Depends(require("dashboard.view"))]):
    """The months that have requests, newest first, for the month picker."""
    org = await org_of(ctx, svc)
    first = await svc.db.tickets.find({"org_id": org["id"]}, {"_id": 0, "created_at": 1}) \
        .sort([("created_at", 1)]).limit(1).to_list(length=1)
    out = []
    cur = aware(now())
    start = aware(first[0]["created_at"]) if first else cur
    y, m = cur.year, cur.month
    while (y, m) >= (start.year, start.month) and len(out) < 24:
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    dy, dm = default_month(org.get("time_zone") or "America/New_York")
    return {"items": out, "default": f"{dy:04d}-{dm:02d}"}
