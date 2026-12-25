"""Staff console: publishing (notices, advisories, events, knowledge base, documents, service
catalog, lessons), records typed in by staff (devices, licenses, roadmap), the approvals
overview, reports, the audit log and settings."""
import csv
import io
from datetime import datetime, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from ..audit import audit
from ..deps import Ctx, StaffCtx, Svc, require
from ..errors import ApiError, not_found
from ..me.router import DEFAULT_APP_SETTINGS, app_settings
from ..models import ApprovalOut, Line, Page
from ..notifications.service import notify
from ..publishing import dispatch_due
from ..tickets import service as tickets
from ..util import aware, median, new_id, now, page, paginate, pub, to_db
from ..views import public_approval

router = APIRouter(prefix="/staff", tags=["Staff console"])
Publisher = Annotated[Ctx, Depends(require("staff.publish"))]
KbEditor = Annotated[Ctx, Depends(require("staff.kb"))]
OrgEditor = Annotated[Ctx, Depends(require("staff.users.manage"))]
Reporter = Annotated[Ctx, Depends(require("staff.reports"))]
Admin = Annotated[Ctx, Depends(require("staff.admin"))]
Auditor = Annotated[Ctx, Depends(require("staff.audit"))]


class AudienceIn(BaseModel):
    all: bool = False
    org_ids: list[str] = []
    location_ids: list[str] = []

    def clean(self) -> dict:
        if self.all or not (self.org_ids or self.location_ids):
            return {"all": True, "org_ids": [], "location_ids": []}
        return {"all": False, "org_ids": self.org_ids, "location_ids": self.location_ids}


class Publishable(BaseModel):
    audience: AudienceIn = AudienceIn(all=True)
    publish_at: datetime | None = None      # None means "now" when published
    published: bool = False                 # False keeps it as a draft


class NoticeIn(Publishable):
    title: Line = Field(min_length=3, max_length=160)
    body: str = Field(default="", max_length=4000)
    kind: Literal["maintenance", "outage", "general"] = "general"
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class AdvisoryIn(Publishable):
    title: Line = Field(min_length=3, max_length=160)
    summary: str = Field(default="", max_length=300)
    body: str = Field(default="", max_length=8000)
    severity: Literal["info", "important", "urgent"] = "info"


class EventIn(Publishable):
    title: Line = Field(min_length=3, max_length=160)
    kind: Literal["webinar", "event"] = "webinar"
    starts_at: datetime
    ends_at: datetime | None = None
    description: str = Field(default="", max_length=4000)
    location: str | None = Field(default=None, max_length=200)


class LessonIn(BaseModel):
    title: Line = Field(min_length=3, max_length=160)
    summary: str = Field(default="", max_length=300)
    minutes: int = Field(default=3, ge=1, le=60)
    steps: list[str] = Field(default=[], max_length=30)
    due_at: datetime | None = None
    audience: AudienceIn = AudienceIn(all=True)
    published: bool = False


class KbIn(BaseModel):
    org_id: str | None = None             # None means "for all clients"
    title: Line = Field(min_length=3, max_length=160)
    category: Line = Field(default="General", max_length=60)
    steps: list[str] = Field(default=[], max_length=30)
    body: str | None = Field(default=None, max_length=8000)
    keywords: list[str] = Field(default=[], max_length=20)
    published: bool = True


class FormField(BaseModel):
    key: str = Field(pattern=r"^[a-z0-9_]{1,40}$")
    label: Line = Field(min_length=1, max_length=80)
    type: Literal["text", "textarea", "date", "number", "select"] = "text"
    required: bool = False
    options: list[str] = []


class CatalogIn(BaseModel):
    title: Line = Field(min_length=3, max_length=120)
    description: str = Field(default="", max_length=600)
    form_fields: list[FormField] = Field(default=[], max_length=12)
    active: bool = True
    order: int = 0


class DocumentIn(BaseModel):
    org_id: str
    category: Literal["reports", "agreements", "policies"]
    title: Line = Field(min_length=3, max_length=160)
    period: str | None = Field(default=None, max_length=40)
    attachment_id: str
    min_role: Literal["employee", "manager", "executive"] | None = None


class AssetIn(BaseModel):
    label: Line = Field(min_length=1, max_length=80)
    kind: Literal["laptop", "desktop", "server", "network", "phone", "other"] = "laptop"
    os: str | None = Field(default=None, max_length=80)
    assigned_user_id: str | None = None
    location_id: str | None = None
    purchased_at: datetime | None = None
    warranty_end: datetime | None = None
    support_end: datetime | None = None
    note: str | None = Field(default=None, max_length=200)


class LicenseIn(BaseModel):
    name: Line = Field(min_length=1, max_length=120)
    seats: int | None = Field(default=None, ge=0)
    in_use: int | None = Field(default=None, ge=0)
    renews_at: datetime | None = None
    note: str | None = Field(default=None, max_length=200)


class RoadmapIn(BaseModel):
    quarter: str = Field(pattern=r"^20\d{2}-Q[1-4]$")
    title: Line = Field(min_length=3, max_length=160)
    description: str | None = Field(default=None, max_length=600)
    estimated_cost: float | None = Field(default=None, ge=0)
    status: Literal["planned", "approved", "done"] = "planned"
    order: int = 0


class SettingsPatch(BaseModel):
    support_phone: str | None = Field(default=None, max_length=40)
    support_phone_label: Line | None = Field(default=None, max_length=40)
    support_hours_label: str | None = Field(default=None, max_length=120)
    auto_close_days: int | None = Field(default=None, ge=1, le=60)
    security_reply_template: str | None = Field(default=None, max_length=2000)
    invitation_note: str | None = Field(default=None, max_length=500)
    security_tips: list[Annotated[str, Field(min_length=3, max_length=240)]] | None = Field(default=None, max_length=60)


def _doc(body: BaseModel) -> dict:
    data = body.model_dump()
    for key, value in list(data.items()):
        if isinstance(value, datetime):
            data[key] = to_db(value)
    if isinstance(body, (Publishable, LessonIn)):
        data["audience"] = body.audience.clean()
    if isinstance(body, Publishable):
        data["publish_at"] = data["publish_at"] or (now() if body.published else None)
    return data


def _crud(path: str, coll: str, model: type[BaseModel], dep, *, scheduled: bool = False, extra=None,
          sort=("created_at", -1)):
    """List, create, replace and delete for one kind of content in the staff console."""

    @router.get(path, name=f"list_{coll}")
    async def list_items(ctx: dep, svc: Svc):
        docs = await svc.db[coll].find({}, {"_id": 0}).sort([sort]).to_list(length=500)
        return {"items": [pub(d) for d in (await extra(svc, docs) if extra else docs)]}

    @router.post(path, status_code=201, name=f"create_{coll}")
    async def create_item(body: model, ctx: dep, svc: Svc):
        t = now()
        doc = {"id": new_id(), **_doc(body), "created_by": ctx.id, "created_at": t, "updated_at": t}
        if scheduled:
            doc["notified_at"] = None
        await svc.db[coll].insert_one(dict(doc))
        if scheduled:
            await dispatch_due(svc, ctx)
        return pub(doc)

    @router.put(path + "/{item_id}", name=f"update_{coll}")
    async def update_item(item_id: str, body: model, ctx: dep, svc: Svc):
        old = await svc.db[coll].find_one({"id": item_id}, {"_id": 0})
        if not old:
            raise not_found("That item")
        upd = {**_doc(body), "updated_at": now()}
        if scheduled and old.get("notified_at") and old.get("publish_at"):
            upd["publish_at"] = old["publish_at"]  # already announced: the publishing time stays
        await svc.db[coll].update_one({"id": item_id}, {"$set": upd})
        if scheduled:
            await dispatch_due(svc, ctx)
        return pub({**old, **upd})

    @router.delete(path + "/{item_id}", name=f"delete_{coll}")
    async def delete_item(item_id: str, ctx: dep, svc: Svc):
        result = await svc.db[coll].delete_one({"id": item_id})
        if result.deleted_count != 1:
            raise not_found("That item")
        return {"detail": "Deleted."}


async def _advisory_counts(svc, docs: list[dict]) -> list[dict]:
    counts: dict = {}
    reads = await svc.db.advisory_reads.find({"advisory_id": {"$in": [d["id"] for d in docs]}},
                                             {"_id": 0, "advisory_id": 1}).to_list(length=None) if docs else []
    for r in reads:
        counts[r["advisory_id"]] = counts.get(r["advisory_id"], 0) + 1
    return [{**d, "read_count": counts.get(d["id"], 0)} for d in docs]


async def _event_counts(svc, docs: list[dict]) -> list[dict]:
    counts: dict = {}
    regs = await svc.db.event_registrations.find({"event_id": {"$in": [d["id"] for d in docs]}},
                                                 {"_id": 0, "event_id": 1}).to_list(length=None) if docs else []
    for r in regs:
        counts[r["event_id"]] = counts.get(r["event_id"], 0) + 1
    return [{**d, "registrations": counts.get(d["id"], 0)} for d in docs]


_crud("/notices", "notices", NoticeIn, Publisher, scheduled=True)
_crud("/advisories", "advisories", AdvisoryIn, Publisher, scheduled=True, extra=_advisory_counts)
_crud("/events", "events", EventIn, Publisher, scheduled=True, extra=_event_counts, sort=("starts_at", -1))
_crud("/kb", "kb_articles", KbIn, KbEditor, sort=("title", 1))
_crud("/catalog", "service_catalog", CatalogIn, Publisher, sort=("order", 1))
_crud("/lessons", "lessons", LessonIn, Publisher)


# ------------------------------------------------------------------------------- documents
@router.get("/documents")
async def list_documents(ctx: Publisher, svc: Svc, org_id: str | None = None):
    q = {"org_id": org_id} if org_id else {}
    docs = await svc.db.documents.find(q, {"_id": 0}).sort([("created_at", -1)]).to_list(length=500)
    orgs = await tickets.orgs_map(svc, [d["org_id"] for d in docs])
    return {"items": [pub({**d, "org_name": (orgs.get(d["org_id"]) or {}).get("name"),
                           "url": f"/api/v1/files/{d['attachment_id']}"}) for d in docs]}


@router.post("/documents", status_code=201)
async def add_document(body: DocumentIn, ctx: Publisher, svc: Svc):
    """Add an uploaded PDF to an organization's vault and tell its managers and executives."""
    att = await svc.db.attachments.find_one({"id": body.attachment_id, "org_id": body.org_id, "ticket_id": None,
                                             "document_id": None}, {"_id": 0})
    if not att or att["mime"] != "application/pdf":
        raise ApiError(400, "Please upload the document as a PDF for this organization first.", "bad_attachment")
    t = now()
    doc = {"id": new_id(), **body.model_dump(), "kind": "uploaded", "created_by": ctx.id, "created_at": t,
           "updated_at": t}
    await svc.db.documents.insert_one(dict(doc))
    await svc.db.attachments.update_one({"id": att["id"]}, {"$set": {"document_id": doc["id"]}})
    roles = ["executive"] if body.category == "agreements" or body.min_role == "executive" \
        else ["manager", "executive"]
    people = await svc.db.users.find({"org_id": body.org_id, "kind": "client", "status": "active",
                                      "role": {"$in": roles}}, {"_id": 0, "id": 1}).to_list(length=None)
    await notify(svc, "document.added", [p["id"] for p in people], title="A new document was added",
                 body=body.title, link="/documents", push_body="A new document was added for you.",
                 email={"subject": "A new document was added", "heading": "A new document is in your vault",
                        "paragraphs": [body.title, "Open Documents to read or download it."],
                        "button_label": "Open Documents"})
    return pub(doc)


@router.delete("/documents/{document_id}")
async def delete_document(document_id: str, ctx: Publisher, svc: Svc):
    doc = await svc.db.documents.find_one({"id": document_id}, {"_id": 0})
    if not doc:
        raise not_found("That document")
    await svc.db.documents.delete_one({"id": document_id})
    att = await svc.db.attachments.find_one({"id": doc.get("attachment_id")}, {"_id": 0})
    if att:
        await svc.storage.delete(att["storage_path"])
        await svc.db.attachments.delete_one({"id": att["id"]})
    return {"detail": "Deleted."}


# ------------------------------------------------------------- records typed in by staff
def _records(path: str, coll: str, model: type[BaseModel], sort: tuple):
    @router.get("/orgs/{org_id}/" + path, name=f"list_{coll}")
    async def list_records(org_id: str, ctx: OrgEditor, svc: Svc):
        docs = await svc.db[coll].find({"org_id": org_id}, {"_id": 0}).sort([sort]).to_list(length=2000)
        return {"items": [pub(d) for d in docs]}

    @router.post("/orgs/{org_id}/" + path, status_code=201, name=f"create_{coll}")
    async def create_record(org_id: str, body: model, ctx: OrgEditor, svc: Svc):
        if not await svc.db.organizations.find_one({"id": org_id}, {"_id": 0, "id": 1}):
            raise not_found("That organization")
        t = now()
        doc = {"id": new_id(), "org_id": org_id, **_doc(body), "source": "staff", "created_at": t, "updated_at": t}
        await svc.db[coll].insert_one(dict(doc))
        return pub(doc)

    @router.put("/orgs/{org_id}/" + path + "/{item_id}", name=f"update_{coll}")
    async def update_record(org_id: str, item_id: str, body: model, ctx: OrgEditor, svc: Svc):
        result = await svc.db[coll].update_one({"id": item_id, "org_id": org_id},
                                               {"$set": {**_doc(body), "updated_at": now()}})
        if result.matched_count != 1:
            raise not_found("That item")
        return pub(await svc.db[coll].find_one({"id": item_id}, {"_id": 0}))

    @router.delete("/orgs/{org_id}/" + path + "/{item_id}", name=f"delete_{coll}")
    async def delete_record(org_id: str, item_id: str, ctx: OrgEditor, svc: Svc):
        result = await svc.db[coll].delete_one({"id": item_id, "org_id": org_id})
        if result.deleted_count != 1:
            raise not_found("That item")
        return {"detail": "Deleted."}


_records("assets", "assets", AssetIn, ("label", 1))
_records("licenses", "licenses", LicenseIn, ("name", 1))
_records("roadmap", "roadmap_items", RoadmapIn, ("quarter", 1))


# ------------------------------------------------------------------------------- overview pages
@router.get("/approvals", response_model=Page[ApprovalOut])
async def approvals_overview(ctx: StaffCtx, svc: Svc, status: str = "waiting", org_id: str | None = None,
                             limit: int = 50, cursor: str | None = None):
    """Read only: staff see approvals but never decide for a client."""
    q: dict = {}
    if status != "all":
        q["status"] = status
    if org_id:
        q["org_id"] = org_id
    docs, nxt = await paginate(svc.db.approvals, q, limit=limit, cursor=cursor)
    people = await tickets.users_map(svc, [a["requested_by"] for a in docs] + [a.get("decided_by") for a in docs])
    ids = [a["ticket_id"] for a in docs if a.get("ticket_id")]
    numbers = {}
    if ids:
        found = await svc.db.tickets.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "number": 1}).to_list(length=None)
        numbers = {d["id"]: d["number"] for d in found}
    return page([public_approval(a, viewer=ctx, users=people, ticket_number=numbers.get(a.get("ticket_id")))
                 for a in docs], nxt)


async def _report_rows(svc, months: int) -> list[dict]:
    months = max(1, min(months, 24))
    orgs = await svc.db.organizations.find({}, {"_id": 0}).sort([("name", 1)]).to_list(length=None)
    since = now() - timedelta(days=31 * months + 31)
    docs = await svc.db.tickets.find(
        {"$or": [{"created_at": {"$gte": since}}, {"resolved_at": {"$gte": since}}]},
        {"_id": 0, "org_id": 1, "created_at": 1, "resolved_at": 1, "first_response_at": 1, "csat": 1, "status": 1}
    ).to_list(length=None)
    rows = []
    for org in orgs:
        zone = ZoneInfo(org.get("time_zone") or "America/New_York")
        mine = [d for d in docs if d["org_id"] == org["id"]]
        local = aware(now()).astimezone(zone)
        y, m = local.year, local.month
        for _ in range(months):
            def in_month(dt, y=y, m=m, zone=zone):
                if not dt:
                    return False
                loc = aware(dt).astimezone(zone)
                return loc.year == y and loc.month == m
            created = [d for d in mine if in_month(d["created_at"])]
            replies = [(d["first_response_at"] - d["created_at"]).total_seconds() / 60
                       for d in created if d.get("first_response_at")]
            scores = [d["csat"]["score"] for d in mine if d.get("csat") and in_month(d["csat"].get("at"))]
            med = median(replies)
            if created or scores:
                rows.append({
                    "org_id": org["id"], "organization": org["name"], "month": f"{y:04d}-{m:02d}",
                    "created": len(created),
                    "resolved": sum(1 for d in mine if d["status"] in ("resolved", "closed")
                                    and in_month(d.get("resolved_at"))),
                    "median_first_reply_minutes": round(med, 1) if med is not None else None,
                    "average_rating": round(sum(scores) / len(scores), 1) if scores else None,
                    "ratings": len(scores)})
            y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    return rows


@router.get("/reports")
async def reports(ctx: Reporter, svc: Svc, months: int = 6):
    """Volumes, first reply time and ratings by organization and month."""
    return {"items": await _report_rows(svc, months)}


@router.get("/reports/export.csv")
async def reports_csv(ctx: Reporter, svc: Svc, months: int = 6):
    rows = await _report_rows(svc, months)
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Organization", "Month", "Requests created", "Requests resolved",
                     "Median first reply (minutes)", "Average rating", "Ratings"])
    for r in rows:
        writer.writerow([r["organization"], r["month"], r["created"], r["resolved"],
                         r["median_first_reply_minutes"] if r["median_first_reply_minutes"] is not None else "",
                         r["average_rating"] if r["average_rating"] is not None else "", r["ratings"]])
    await audit(svc, "data.export", actor=ctx, org_id=None, target="reports.csv", detail={"months": months})
    return Response(out.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="service-report.csv"'})


@router.get("/audit")
async def audit_log(ctx: Auditor, svc: Svc, action: str | None = None, org_id: str | None = None,
                    limit: int = 50, cursor: str | None = None):
    """The audit log. It can be read here; nothing can change or delete an entry."""
    q: dict = {}
    if action:
        q["action"] = action
    if org_id:
        q["org_id"] = org_id
    docs, nxt = await paginate(svc.db.audit_log, q, limit=limit, cursor=cursor, field="at")
    people = await tickets.users_map(svc, [d.get("actor_id") for d in docs])
    orgs = await tickets.orgs_map(svc, [d.get("org_id") for d in docs])
    items = [pub({"id": d["id"], "at": d["at"], "action": d["action"], "actor_kind": d.get("actor_kind"),
                  "actor": (people.get(d.get("actor_id")) or {}).get("name"),
                  "organization": (orgs.get(d.get("org_id")) or {}).get("name"), "target": d.get("target"),
                  "detail": d.get("detail") or {}}) for d in docs]
    return page(items, nxt)


@router.patch("/settings")
async def update_settings(body: SettingsPatch, ctx: Admin, svc: Svc):
    data = {k: v for k, v in body.model_dump(exclude_unset=True).items() if k in DEFAULT_APP_SETTINGS}
    if data:
        await svc.db.settings.update_one({"key": "app"}, {"$set": {"key": "app", **data}}, upsert=True)
        await audit(svc, "settings.changed", actor=ctx, org_id=None, detail={"fields": sorted(data)})
    return await app_settings(svc)
