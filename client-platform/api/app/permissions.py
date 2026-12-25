"""Who may do what. This table is the single source for every server-side check
(section 7 of the build brief). The apps hide what a role cannot use; hiding is never the control."""

CLIENT_ROLES = ("employee", "manager", "executive")
STAFF_ROLES = ("technician", "account_manager", "administrator", "super_administrator")
# The two senior staff roles. Only a super administrator may give, change or take them away.
SENIOR_STAFF_ROLES = ("administrator", "super_administrator")
ROLE_RANK = {"employee": 1, "manager": 2, "executive": 3}

_ALL_CLIENT = set(CLIENT_ROLES)
_LEADS = {"manager", "executive"}
_ALL_STAFF = set(STAFF_ROLES)
_ADMINS = set(SENIOR_STAFF_ROLES)
_AM_ADMIN = {"account_manager"} | _ADMINS

CLIENT_CAPS: dict[str, set[str]] = {
    "ticket.create": _ALL_CLIENT,            # create a request, add photo, video, voice note
    "ticket.own": _ALL_CLIENT,               # see, chat on and rate own requests
    "ticket.org": _LEADS,                    # see all requests of the organization (or own offices)
    "content.view": _ALL_CLIENT,             # notices, advisories, articles, events, knowledge base
    "security.report": _ALL_CLIENT,          # report a suspicious email
    "approval.decide": _LEADS,               # approve or decline
    "onboarding.request": _LEADS,            # new employee and leaver requests
    "users.manage": _LEADS,                  # add, remove and change users
    "dashboard.view": _LEADS,                # overview and monthly service report
    "catalog.request": _LEADS,               # request a new service or a quote
    "documents.reports": _LEADS,
    "documents.policies": _LEADS,
    "documents.agreements": {"executive"},
    "invoices.view": {"executive"},          # next release
    "roadmap.view": {"executive"},           # next release
    "assets.view": _LEADS,                   # next release
    "lessons.progress": _LEADS,              # next release
    "advisory.read_counts": _LEADS,
}

STAFF_CAPS: dict[str, set[str]] = {
    "staff.tickets": _ALL_STAFF,             # work requests and chat, internal notes
    "staff.kb": _ALL_STAFF,                  # knowledge base articles
    "staff.publish": _AM_ADMIN,              # notices, advisories, events, documents, catalog
    "staff.orgs.read": _ALL_STAFF,           # see organizations and their users
    "staff.users.manage": _AM_ADMIN,         # manage the users of client organizations
    "staff.reports": _AM_ADMIN,
    "staff.admin": _ADMINS,                  # create organizations, feature switches, staff users, settings
    "staff.audit": _ADMINS,
    # Administrator and super administrator accounts, and the sign-in email of any user.
    "staff.accounts": {"super_administrator"},
}

DOCUMENT_CATEGORY_CAP = {
    "reports": "documents.reports",
    "policies": "documents.policies",
    "agreements": "documents.agreements",
    "invoices": "invoices.view",
}

# The seven next-release features and the optional ones, one switch each per organization.
NEXT_FEATURES = ("security_score", "backup_status", "lessons", "assets", "roadmap", "invoices", "assistant")
OPTIONAL_FEATURES = ("caller_verification", "call_me_back", "book_visit")
DEFAULT_FEATURES = {**{f: False for f in NEXT_FEATURES}, "caller_verification": False,
                    "call_me_back": True, "book_visit": True}


def can(kind: str, role: str, cap: str) -> bool:
    table = STAFF_CAPS if kind == "staff" else CLIENT_CAPS
    return role in table.get(cap, set())


def caps_for(kind: str, role: str) -> list[str]:
    table = STAFF_CAPS if kind == "staff" else CLIENT_CAPS
    return sorted(c for c, roles in table.items() if role in roles)
