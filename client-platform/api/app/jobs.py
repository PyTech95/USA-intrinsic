"""Work that runs on a timer inside the API process: publishing scheduled items, closing resolved
requests, expiring identity checks, creating the monthly reports and deleting what is older
than the retention periods. One API process is the
launch set-up; set RUN_JOBS=false on every process but one if more are started."""
import asyncio
import logging
import time

from .dashboard.service import monthly_job
from .me.router import app_settings
from .publishing import dispatch_due
from .retention import purge
from .services import Services
from .tickets.service import auto_close
from .util import now

logger = logging.getLogger("client_platform")
_last_monthly: float | None = None      # None: the slow jobs run on the first pass after a start


async def run_once(svc: Services) -> dict:
    global _last_monthly
    settings = await app_settings(svc)
    result = {
        "announced": await dispatch_due(svc),
        "closed": await auto_close(svc, int(settings["auto_close_days"])),
        "expired": (await svc.db.verifications.update_many(
            {"status": "waiting", "expires_at": {"$lte": now()}},
            {"$set": {"status": "expired", "updated_at": now()}})).modified_count,
        "reports": 0,
        "synced": await svc.desk.fetch_changes(svc) if svc.desk else 0,
    }
    if _last_monthly is None or time.monotonic() - _last_monthly > 6 * 3600:
        _last_monthly = time.monotonic()
        result["reports"] = await monthly_job(svc)
        result["purged"] = sum((await purge(svc, settings["retention"])).values())
    return result


async def run_forever(svc: Services, interval: int = 60) -> None:
    while True:
        try:
            result = await run_once(svc)
            if any(result.values()):
                logger.info("jobs_ran", extra={"result": result})
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 - the timer must keep running
            logger.exception("jobs_failed")
        await asyncio.sleep(interval)
