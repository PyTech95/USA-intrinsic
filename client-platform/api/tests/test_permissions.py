"""One test for every row of the permission table (section 7 of the build brief).

The table is written out here on purpose, separate from app/permissions.py, so a change to the
code that widens access makes a test fail.
"""
import pytest
import pytest_asyncio

from app.permissions import DEFAULT_FEATURES
from app.util import new_id, now

API = "/api/v1"
E, M, X = "employee", "manager", "executive"
T, A, AD, SA = "technician", "account_manager", "administrator", "super_administrator"
NEW_EMPLOYEE = {"name": "Jordan Lee", "department": "Finance", "start_date": "2027-01-04", "device_needed": "Laptop"}


@pytest_asyncio.fixture
async def setup(world, client):
    """One organization with the three client roles and all features on, plus the four staff roles."""
    w = world
    org = await w.org(features={**DEFAULT_FEATURES, **{k: True for k in DEFAULT_FEATURES}}, is_demo=True)
    users = {E: await w.user(org, E), M: await w.user(org, M), X: await w.user(org, X)}
    colleague = await w.user(org, E)
    staff = {T: await w.staff(T), A: await w.staff(A), AD: await w.staff(AD), SA: await w.staff(SA)}
    other_admin = await w.staff(AD)                                     # an administrator who is nobody's own account
    headers = {role: await w.login(u) for role, u in {**users, **staff}.items()}
    theirs = await w.ticket(client, await w.login(colleague))          # a request of another employee
    t = now()
    approval = {"id": new_id(), "org_id": org["id"], "type": "software", "title": "PDF editor", "summary": "",
                "payload": {}, "requested_by": colleague["id"], "approver_ids": [users[M]["id"], users[X]["id"]],
                "status": "waiting", "decided_by": None, "decided_at": None, "comment": None, "ticket_id": None,
                "created_at": t, "updated_at": t}
    await w.db.approvals.insert_one(dict(approval))
    await w.db.service_catalog.insert_one({"id": new_id(), "title": "Cloud migration", "description": "",
                                           "form_fields": [], "active": True, "order": 0, "created_at": t})
    await w.db.security_snapshots.insert_one({"id": new_id(), "org_id": org["id"], "at": t, "score": 92})
    return {"org": org, "users": users, "headers": headers, "theirs": theirs, "approval": approval,
            "colleague": colleague, "other_admin": other_admin}


# name, method, path (may use {ticket} {approval}), body, roles that are allowed
CLIENT_ROWS = [
    ("create a request", "POST", "/tickets", {"category": "email", "description": "Outlook will not open."},
     {E, M, X}),
    ("see own requests", "GET", "/tickets?mine=true", None, {E, M, X}),
    ("see all requests of the organization", "GET", "/tickets/{ticket}", None, {M, X}),
    ("notices", "GET", "/notices", None, {E, M, X}),
    ("advisories", "GET", "/advisories", None, {E, M, X}),
    ("articles", "GET", "/articles", None, {E, M, X}),
    ("events", "GET", "/events", None, {E, M, X}),
    ("knowledge base", "GET", "/kb", None, {E, M, X}),
    ("report a suspicious email", "POST", "/security-reports", {"sender": "x@bad.example", "subject": "Hi"},
     {E, M, X}),
    ("approve or decline", "POST", "/approvals/{approval}/decide", {"approve": True}, {M, X}),
    ("new employee request", "POST", "/onboarding/new-employee", NEW_EMPLOYEE, {M, X}),
    ("leaver request", "POST", "/onboarding/leaver", {"name": "Pat Doe", "last_day": "2027-01-29"}, {M, X}),
    ("manage users", "GET", "/users", None, {M, X}),
    ("overview dashboard", "GET", "/dashboard", None, {M, X}),
    ("monthly service report", "GET", "/dashboard/months", None, {M, X}),
    ("request a new service or a quote", "GET", "/catalog", None, {M, X}),
    ("documents: reports", "GET", "/documents?category=reports", None, {M, X}),
    ("documents: policies", "GET", "/documents?category=policies", None, {M, X}),
    ("documents: agreements", "GET", "/documents?category=agreements", None, {X}),
    ("invoices (next)", "GET", "/invoices", None, {X}),
    ("roadmap and budget (next)", "GET", "/roadmap", None, {X}),
    ("devices, warranties, licenses (next)", "GET", "/assets", None, {M, X}),
]


@pytest.mark.parametrize("name,method,path,body,allowed", CLIENT_ROWS, ids=[r[0] for r in CLIENT_ROWS])
@pytest.mark.parametrize("role", [E, M, X])
async def test_client_permission_table(setup, client, role, name, method, path, body, allowed):
    path = path.format(ticket=setup["theirs"]["id"], approval=setup["approval"]["id"])
    r = await client.request(method, API + path, json=body, headers=setup["headers"][role])
    if role in allowed:
        assert r.status_code in (200, 201), f"{role} should be allowed to {name}: {r.status_code} {r.text}"
    else:
        assert r.status_code in (403, 404), f"{role} must not {name}: {r.status_code}"
        if name != "see all requests of the organization":
            assert r.status_code == 403


STAFF_ROWS = [
    ("work requests", "GET", "/staff/queue", None, {T, A, AD, SA}),
    ("internal notes", "POST", "/staff/tickets/{ticket}/notes", {"text": "Checked the device."}, {T, A, AD, SA}),
    ("chat on a request", "POST", "/tickets/{ticket}/messages", {"text": "We are on it."}, {T, A, AD, SA}),
    ("knowledge base articles", "POST", "/staff/kb", {"title": "Reset my password", "steps": ["Open the page."]},
     {T, A, AD, SA}),
    ("notices", "POST", "/staff/notices", {"title": "Planned maintenance", "published": False}, {A, AD, SA}),
    ("advisories", "POST", "/staff/advisories", {"title": "Fake sign-in emails", "published": False}, {A, AD, SA}),
    ("events", "POST", "/staff/events", {"title": "Webinar one", "starts_at": "2027-02-01T17:00:00Z"}, {A, AD, SA}),
    ("service catalog", "POST", "/staff/catalog", {"title": "Office move"}, {A, AD, SA}),
    ("documents", "GET", "/staff/documents", None, {A, AD, SA}),
    ("see organizations", "GET", "/staff/orgs", None, {T, A, AD, SA}),
    ("see client users", "GET", "/staff/users?kind=client", None, {T, A, AD, SA}),
    ("change an organization's users", "POST", "/staff/users",
     {"kind": "client", "org_id": "{org}", "email": "new.person@example.test", "name": "New Person",
      "role": "employee"}, {A, AD, SA}),
    ("create organizations", "POST", "/staff/orgs", {"name": "Brand New Client"}, {AD, SA}),
    ("set feature switches", "PATCH", "/staff/orgs/{org}/features", {"assets": True}, {AD, SA}),
    ("staff users", "GET", "/staff/users?kind=staff", None, {AD, SA}),
    ("settings", "PATCH", "/staff/settings", {"auto_close_days": 7}, {AD, SA}),
    ("reports", "GET", "/staff/reports", None, {A, AD, SA}),
    ("audit log", "GET", "/staff/audit", None, {AD, SA}),
    ("service desk accounts", "POST", "/staff/users",
     {"kind": "staff", "email": "new.desk@example.test", "name": "New Desk", "role": "technician"}, {AD, SA}),
    ("administrator accounts", "POST", "/staff/users",
     {"kind": "staff", "email": "new.admin@example.test", "name": "New Admin", "role": "administrator"}, {SA}),
    ("change an administrator's account", "PATCH", "/staff/users/{administrator}", {"name": "Renamed Admin"}, {SA}),
    ("the sign-in address of a user", "PATCH", "/staff/users/{employee}", {"email": "moved.person@example.test"},
     {SA}),
]


@pytest.mark.parametrize("name,method,path,body,allowed", STAFF_ROWS, ids=[r[0] for r in STAFF_ROWS])
@pytest.mark.parametrize("role", [T, A, AD, SA])
async def test_staff_permission_table(setup, client, role, name, method, path, body, allowed):
    fill = {"ticket": setup["theirs"]["id"], "org": setup["org"]["id"], "employee": setup["users"][E]["id"],
            "administrator": setup["other_admin"]["id"]}
    path = path.format(**fill)
    if body:
        body = {k: (v.format(**fill) if isinstance(v, str) and "{" in v else v) for k, v in body.items()}
    r = await client.request(method, API + path, json=body, headers=setup["headers"][role])
    if role in allowed:
        assert r.status_code in (200, 201), f"{role} should be allowed: {name}: {r.status_code} {r.text}"
    else:
        assert r.status_code == 403, f"{role} must not: {name}: {r.status_code}"


@pytest.mark.parametrize("role", [E, M, X])
async def test_client_users_never_reach_the_staff_console(setup, client, role):
    h = setup["headers"][role]
    for method, path in (("GET", "/staff/queue"), ("GET", "/staff/orgs"), ("GET", "/staff/users"),
                         ("GET", "/staff/audit"), ("GET", "/staff/settings"), ("GET", "/staff/team"),
                         ("GET", "/staff/approvals"), ("GET", "/staff/reports"), ("GET", "/staff/notices"),
                         ("POST", f"/staff/tickets/{setup['theirs']['id']}/assign-me")):
        r = await client.request(method, API + path, headers=h)
        assert r.status_code == 403, f"{role} {method} {path} -> {r.status_code}"


@pytest.mark.parametrize("role", [T, A, AD, SA])
async def test_staff_do_not_act_as_clients(setup, client, role):
    h = setup["headers"][role]
    for method, path, body in (("GET", "/tickets", None), ("GET", "/me/home", None), ("GET", "/documents", None),
                               ("POST", "/tickets", {"category": "email", "description": "Hello there."}),
                               ("POST", f"/approvals/{setup['approval']['id']}/decide", {"approve": True})):
        r = await client.request(method, API + path, json=body, headers=h)
        assert r.status_code == 403, f"{role} {method} {path} -> {r.status_code}"


async def test_everything_needs_a_sign_in(client, setup):
    for method, path in (("GET", "/me"), ("GET", "/tickets"), ("GET", "/notices"), ("GET", "/staff/queue"),
                         ("GET", "/kb"), ("GET", "/documents"), ("GET", "/notifications"),
                         ("GET", f"/tickets/{setup['theirs']['id']}"), ("POST", "/files")):
        r = await client.request(method, API + path)
        assert r.status_code == 401 and r.json()["code"] == "not_signed_in", f"{method} {path} -> {r.status_code}"


async def test_manager_limited_to_offices_sees_only_those(world, client):
    org = await world.org()
    main, second = org["locations"][0]["id"], org["locations"][1]["id"]
    limited = await world.user(org, M, scope="locations", location_ids=[main])
    here = await world.user(org, E, location_ids=[main])
    there = await world.user(org, E, location_ids=[second])
    t_here = await world.ticket(client, await world.login(here))
    t_there = await world.ticket(client, await world.login(there))
    h = await world.login(limited)
    listed = (await client.get(f"{API}/tickets?status=all", headers=h)).json()["items"]
    assert [t["id"] for t in listed] == [t_here["id"]]
    assert (await client.get(f"{API}/tickets/{t_there['id']}", headers=h)).status_code == 404
    whole = await world.login(await world.user(org, M))
    assert len((await client.get(f"{API}/tickets?status=all", headers=whole)).json()["items"]) == 2
