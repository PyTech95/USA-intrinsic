"""MonitoringProvider and AssetProvider.

The rule (build brief, features 13, 14 and 19): a security score or backup status is never
calculated or shown for a real organization without a connected provider. The `demo` provider
serves stored sample data and only for an organization marked as the sample organization.
The asset list also accepts entries typed in by staff, which are real staff records.
"""
from datetime import timedelta
from typing import Protocol

from ..util import now, pub


class MonitoringProvider(Protocol):
    async def security_status(self, svc, org: dict) -> dict | None: ...


class NoMonitoring:
    async def security_status(self, svc, org: dict) -> dict | None:
        return None


class DemoMonitoring:
    async def security_status(self, svc, org: dict) -> dict | None:
        if not org.get("is_demo"):
            return None
        docs = await svc.db.security_snapshots.find({"org_id": org["id"]}, {"_id": 0}) \
            .sort([("at", -1)]).limit(1).to_list(length=1)
        return pub(docs[0]) if docs else None


def monitoring_for(org: dict):
    name = (org.get("integrations") or {}).get("monitoring") or ("demo" if org.get("is_demo") else "none")
    return DemoMonitoring() if name == "demo" else NoMonitoring()


def asset_health(asset: dict) -> tuple[str, str]:
    """Healthy, Replace soon or Act now, with a plain reason, from dates on the record."""
    t = now()
    support_end = asset.get("support_end")
    warranty_end = asset.get("warranty_end")
    purchased = asset.get("purchased_at")
    if support_end and support_end <= t + timedelta(days=60):
        when = f"{support_end:%b} {support_end.day}, {support_end:%Y}"
        return "act_now", f"Support ends {when}" if support_end > t else f"Support ended {when}"
    if purchased and purchased <= t - timedelta(days=5 * 365):
        years = int((t - purchased).days // 365)
        return "replace_soon", f"{years} years old"
    if warranty_end and warranty_end <= t:
        return "replace_soon", "Warranty has ended"
    if warranty_end:
        return "healthy", f"Warranty to {warranty_end:%B %Y}"
    return "healthy", asset.get("note") or "No action needed"


HEALTH_LABELS = {"healthy": "Healthy", "replace_soon": "Replace soon", "act_now": "Act now"}


def public_asset(asset: dict, users: dict) -> dict:
    health, reason = asset_health(asset)
    owner = users.get(asset.get("assigned_user_id")) or {}
    return pub({"id": asset["id"], "label": asset["label"], "kind": asset.get("kind") or "device",
                "os": asset.get("os"), "assigned_to": owner.get("name"), "location_id": asset.get("location_id"),
                "warranty_end": asset.get("warranty_end"), "support_end": asset.get("support_end"),
                "purchased_at": asset.get("purchased_at"), "health": health,
                "health_label": HEALTH_LABELS[health], "reason": reason, "note": asset.get("note")})


def public_license(lic: dict) -> dict:
    return pub({"id": lic["id"], "name": lic["name"], "seats": lic.get("seats"), "in_use": lic.get("in_use"),
                "renews_at": lic.get("renews_at"), "note": lic.get("note")})
