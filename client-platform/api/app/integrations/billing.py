"""BillingProvider: invoices and statements. No online payment.

`demo` serves stored sample invoices and only for the sample organization. A connector for the
client's billing system (open decision 8) implements the same two methods.
"""
from typing import Protocol

from ..util import pub


class BillingProvider(Protocol):
    async def invoices(self, svc, org: dict) -> list[dict] | None: ...
    async def invoice(self, svc, org: dict, invoice_id: str) -> dict | None: ...


class NoBilling:
    async def invoices(self, svc, org: dict) -> list[dict] | None:
        return None

    async def invoice(self, svc, org: dict, invoice_id: str) -> dict | None:
        return None


class DemoBilling:
    async def invoices(self, svc, org: dict) -> list[dict] | None:
        if not org.get("is_demo"):
            return None
        docs = await svc.db.invoices.find({"org_id": org["id"]}, {"_id": 0}).sort([("issued_at", -1)]) \
            .to_list(length=100)
        return [public_invoice(d) for d in docs]

    async def invoice(self, svc, org: dict, invoice_id: str) -> dict | None:
        if not org.get("is_demo"):
            return None
        return await svc.db.invoices.find_one({"id": invoice_id, "org_id": org["id"]}, {"_id": 0})


def public_invoice(doc: dict) -> dict:
    return pub({"id": doc["id"], "number": doc["number"], "period": doc.get("period"), "status": doc["status"],
                "status_label": "Paid" if doc["status"] == "paid" else "Due", "issued_at": doc.get("issued_at"),
                "due_at": doc.get("due_at"), "paid_at": doc.get("paid_at"),
                "has_file": bool(doc.get("attachment_id")),
                "url": f"/api/v1/invoices/{doc['id']}/download"})


def billing_for(org: dict):
    name = (org.get("integrations") or {}).get("billing") or ("demo" if org.get("is_demo") else "none")
    return DemoBilling() if name == "demo" else NoBilling()
