"""Shapes of what the API sends and receives. The TypeScript types of the portal and the mobile
app are generated from these (make gen-api-types)."""
import re
from datetime import datetime
from typing import Annotated, Any, Generic, Literal, TypeVar

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

T = TypeVar("T")

_EMAIL = re.compile(r"^[^@\s]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}\.)+[A-Za-z0-9-]{2,63}$")


def _email(value: str) -> str:
    value = (value or "").strip().lower()
    if len(value) > 254 or not _EMAIL.match(value):
        raise ValueError("not a valid email address")
    return value


def _clean(value: str) -> str:
    return " ".join((value or "").split())


Email = Annotated[str, AfterValidator(_email)]
Line = Annotated[str, AfterValidator(_clean)]

ClientRole = Literal["employee", "manager", "executive"]
StaffRole = Literal["technician", "account_manager", "administrator", "super_administrator"]
TicketStatus = Literal["received", "assigned", "in_progress", "waiting_on_client", "resolved", "closed", "cancelled"]
HelpCategory = Literal["email", "computer", "network", "access", "printer", "other"]
Category = Literal["email", "computer", "network", "access", "printer", "other", "security", "service_request",
                   "onboarding", "offboarding", "visit"]

CATEGORY_LABELS = {
    "email": "Email", "computer": "Computer", "network": "Network", "access": "Access", "printer": "Printer",
    "other": "Other", "security": "Security", "service_request": "New service", "onboarding": "New employee",
    "offboarding": "Leaver", "visit": "On-site visit",
}
STATUS_LABELS = {
    "received": "Received", "assigned": "Assigned", "in_progress": "In progress",
    "waiting_on_client": "Waiting for you", "resolved": "Resolved", "closed": "Closed", "cancelled": "Cancelled",
}
OPEN_STATUSES = ("received", "assigned", "in_progress", "waiting_on_client")
ROLE_LABELS = {"employee": "Employee", "manager": "Manager", "executive": "Executive",
               "technician": "Service Desk", "account_manager": "Account manager", "administrator": "Administrator",
               "super_administrator": "Super administrator"}


class Out(BaseModel):
    model_config = ConfigDict(extra="ignore")


class Page(Out, Generic[T]):
    items: list[T]
    next_cursor: str | None = None


class Message(Out):
    detail: str


# ----------------------------------------------------------------------------------- sign-in
class DeviceIn(BaseModel):
    id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    platform: Literal["ios", "android", "web", "windows", "macos"]
    model: str = Field(default="", max_length=80)
    os_version: str = Field(default="", max_length=40)
    app_version: str = Field(default="", max_length=40)
    name: str = Field(default="", max_length=80)


class EmailIn(BaseModel):
    email: Email


class CodeVerifyIn(BaseModel):
    email: Email
    code: str = Field(min_length=4, max_length=64)
    device: DeviceIn


class ChallengeIn(BaseModel):
    challenge_token: str


class TotpIn(BaseModel):
    challenge_token: str
    code: str = Field(min_length=4, max_length=64)
    device: DeviceIn


class RefreshIn(BaseModel):
    refresh_token: str | None = None


class MicrosoftIn(BaseModel):
    id_token: str
    nonce: str
    device: DeviceIn


class Location(Out):
    id: str
    name: str
    address: str | None = None
    phone: str | None = None


class UserOut(Out):
    id: str
    name: str
    email: str
    phone: str | None = None
    job_title: str | None = None
    kind: Literal["client", "staff"]
    role: str
    role_label: str
    scope: Literal["org", "locations"] = "org"
    location_ids: list[str] = []
    status: Literal["invited", "active", "disabled"]
    org_id: str | None = None
    org_name: str | None = None
    second_factor: bool = False
    last_login_at: datetime | None = None
    deletion_requested: bool = False


class OrgOut(Out):
    id: str
    name: str
    time_zone: str
    locations: list[Location] = []
    features: dict[str, bool] = {}
    is_demo: bool = False
    require_second_factor: bool = True


class SupportInfo(Out):
    phone: str | None = None
    phone_label: str = "Call us"
    hours_label: str | None = None


class SignInOut(Out):
    status: Literal["signed_in", "totp_setup", "totp_required"]
    challenge_token: str | None = None
    user: UserOut | None = None
    access_token: str | None = None      # mobile only; the web portal gets HttpOnly cookies
    refresh_token: str | None = None     # mobile only
    expires_in: int | None = None
    csrf_token: str | None = None        # web only


class TotpSetupOut(Out):
    secret: str
    otpauth_uri: str


class SessionOut(Out):
    id: str
    device: dict
    created_at: datetime
    last_seen_at: datetime | None = None
    current: bool = False


class MeOut(Out):
    user: UserOut
    org: OrgOut | None = None
    support: SupportInfo
    caps: list[str]
    notification_prefs: dict[str, bool]
    unread_notifications: int = 0
    approvals_waiting: int = 0
    company_name: str
    demo_mode: bool = False


# ----------------------------------------------------------------------------------- requests
class Ref(Out):
    id: str
    name: str


class AttachmentOut(Out):
    id: str
    kind: Literal["image", "video", "audio", "file"]
    mime: str
    size: int
    name: str | None = None
    duration_seconds: float | None = None
    url: str


class DeviceInfo(Out):
    label: str
    os: str | None = None
    source: Literal["on_file", "typed"] = "typed"


class AssigneeOut(Out):
    id: str
    name: str
    initials: str
    role_label: str = "Service Desk"


class CsatOut(Out):
    score: int
    comment: str | None = None
    at: datetime


class TimelineStep(Out):
    key: str
    label: str
    at: datetime | None = None
    detail: str | None = None
    state: Literal["done", "current", "todo"]


class TicketOut(Out):
    id: str
    number: int
    org_id: str
    org_name: str | None = None
    location_id: str | None = None
    location_name: str | None = None
    requester: Ref
    category: str
    category_label: str
    subject: str
    description: str
    urgent: bool = False
    status: str
    status_label: str
    assignee: AssigneeOut | None = None
    device: DeviceInfo | None = None
    attachments: list[AttachmentOut] = []
    source: str = "app"
    created_at: datetime
    updated_at: datetime
    first_response_at: datetime | None = None
    resolved_at: datetime | None = None
    closed_at: datetime | None = None
    csat: CsatOut | None = None
    approval: dict | None = None
    callback: dict | None = None
    unread: int = 0
    last_message_at: datetime | None = None
    merged_into: int | None = None
    can_confirm: bool = False
    can_rate: bool = False
    can_cancel: bool = False
    # Staff console only
    priority: str | None = None
    requester_email: str | None = None
    requester_phone: str | None = None
    external: dict | None = None


class TicketEventOut(Out):
    id: str
    type: str
    text: str | None = None
    created_at: datetime
    actor: Ref | None = None
    visibility: Literal["client", "staff"] = "client"
    data: dict = {}


class TicketDetailOut(TicketOut):
    timeline: list[TimelineStep] = []
    events: list[TicketEventOut] = []
    details: dict | None = None


class MessageOut(Out):
    id: str
    ticket_id: str
    sender: dict
    text: str
    attachments: list[AttachmentOut] = []
    created_at: datetime
    mine: bool = False
    seen: bool = False


class ApprovalOut(Out):
    id: str
    type: str
    type_label: str
    title: str
    summary: str
    payload: dict = {}
    requested_by: Ref
    status: Literal["waiting", "approved", "declined"]
    decided_by: Ref | None = None
    decided_at: datetime | None = None
    comment: str | None = None
    ticket_id: str | None = None
    ticket_number: int | None = None
    created_at: datetime
    can_decide: bool = False


class NoticeOut(Out):
    id: str
    title: str
    body: str
    kind: Literal["maintenance", "outage", "general"]
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    publish_at: datetime | None = None
    published: bool = True


class AdvisoryOut(Out):
    id: str
    title: str
    summary: str
    body: str
    severity: Literal["info", "important", "urgent"]
    publish_at: datetime | None = None
    published: bool = True
    read: bool = False
    read_count: int | None = None
    audience_count: int | None = None


class KbArticleOut(Out):
    id: str
    title: str
    category: str
    steps: list[str] = []
    body: str | None = None
    keywords: list[str] = []
    for_org: bool = False
    published: bool = True
    helpful_yes: int | None = None
    helpful_no: int | None = None
    org_id: str | None = None


class DocumentOut(Out):
    id: str
    category: str
    title: str
    period: str | None = None
    created_at: datetime
    size: int | None = None
    mime: str | None = None
    min_role: str | None = None
    org_id: str | None = None
    url: str


class EventOut(Out):
    id: str
    title: str
    kind: Literal["webinar", "event"]
    starts_at: datetime
    ends_at: datetime | None = None
    description: str
    location: str | None = None
    registered: bool = False
    registrations: int | None = None
    published: bool = True
    publish_at: datetime | None = None


class CatalogItemOut(Out):
    id: str
    title: str
    description: str
    form_fields: list[dict] = []
    active: bool = True
    order: int = 0


class NotificationOut(Out):
    id: str
    type: str
    title: str
    body: str
    link: str
    read_at: datetime | None = None
    created_at: datetime


class WeekCount(Out):
    label: str
    start: datetime
    count: int


class DashboardOut(Out):
    year: int
    month: int
    month_label: str
    resolved: int
    median_first_reply_minutes: float | None = None
    average_rating: float | None = None
    ratings: int = 0
    open_now: int
    weeks: list[WeekCount] = []
    month_weeks: list[WeekCount] = []
    by_category: list[dict] = []
    is_demo: bool = False


class HomeOut(Out):
    open_requests: list[TicketOut] = []
    open_count: int = 0
    approvals_waiting: list[ApprovalOut] = []
    notice: NoticeOut | None = None
    advisory: AdvisoryOut | None = None
    security: dict | None = None
    unread_advisories: int = 0
    verifications: list[dict] = []


class AnyOut(Out):
    """For the few endpoints whose answer is a free-form object."""
    model_config = ConfigDict(extra="allow")
    data: Any = None
