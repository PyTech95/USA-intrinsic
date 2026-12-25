"""Deleting what is older than the retention periods. Runs inside the jobs timer, a few times a day.

The periods are settings (section "How long data is kept" of the staff console): request
attachments and audit entries, 24 months each by default, waiting for the client's approval.
Documents of the vault are kept until staff remove them. One-time codes and ended sessions
are removed by the database itself (expiry indexes)."""
from datetime import timedelta

from .audit import audit
from .services import Services
from .util import now

UNUSED_UPLOAD_DAYS = 7       # a file that was uploaded but never attached to anything
BATCH = 500


def months_ago(months: int):
    return now() - timedelta(days=round(30.4375 * months))


async def purge(svc: Services, retention: dict) -> dict:
    """Remove old request attachments (the file and its record) and old audit entries."""
    old = {"document_id": None, "$or": [
        {"created_at": {"$lt": months_ago(int(retention["attachments_months"]))}},
        {"ticket_id": None, "created_at": {"$lt": now() - timedelta(days=UNUSED_UPLOAD_DAYS)}},
    ]}
    files = 0
    for att in await svc.db.attachments.find(old, {"_id": 0, "id": 1, "storage_path": 1}).to_list(length=BATCH):
        await svc.storage.delete(att["storage_path"])
        await svc.db.attachments.delete_one({"id": att["id"]})
        files += 1
    entries = (await svc.db.audit_log.delete_many(
        {"at": {"$lt": months_ago(int(retention["audit_months"]))}})).deleted_count
    if files or entries:
        await audit(svc, "retention.purged", detail={"files": files, "audit_entries": entries})
    return {"files": files, "audit_entries": entries}
