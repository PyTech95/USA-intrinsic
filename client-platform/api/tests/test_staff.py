"""The staff console, the sample data, and the safety settings of the API itself."""
import csv
import io
from datetime import timedelta

import httpx
import pytest

from app import jobs
from app.auth import service as auth_service
from app.config import SAMPLE_EMAIL_DOMAIN, SAMPLE_ORG_SLUG
from app.db import ensure_indexes
from app.errors import ApiError
from app.main import create_app
from app.models import DeviceIn
from app.seed.demo import seed_demo
from app.util import iso, now
from tests.conftest import World, make_settings

API = "/api/v1"


async def desk(world):
    org = await world.org("Alpha Legal")
    user = await world.user(org, name="Chris Morgan", phone="212-555-0101")
    out = {"org": org, "user": user, "h": await world.login(user)}
    for key, role, name in (("tech", "technician", "Michael Rodriguez"), ("tech2", "technician", "Dana Whitfield"),
                            ("am", "account_manager", "Alex Park"), ("admin", "administrator", "Morgan Ellis")):
        out[key] = await world.staff(role, name=name)
        out["h_" + key] = await world.login(out[key])
    world.svc.mailer.outbox.clear()
    return out


# ------------------------------------------------------------------------------------- the queue
async def test_queue_filters_search_and_pages(world, client):
    d = await desk(world)
    made = []
    for i in range(7):
        made.append(await world.ticket(client, d["h"], category="email" if i % 2 else "printer", urgent=i in (2, 5),
                                       description=f"Problem number {i} with the scanner." if i == 3
                                       else f"Problem number {i}."))
    hs = d["h_tech"]
    first = (await client.get(f"{API}/staff/queue", headers=hs, params={"limit": 3})).json()
    assert [t["number"] for t in first["items"]] == [made[5]["number"], made[2]["number"], made[6]["number"]]
    assert first["next_cursor"]
    second = (await client.get(f"{API}/staff/queue", headers=hs,
                               params={"limit": 3, "cursor": first["next_cursor"]})).json()
    third = (await client.get(f"{API}/staff/queue", headers=hs,
                              params={"limit": 3, "cursor": second["next_cursor"]})).json()
    numbers = [t["number"] for page in (first, second, third) for t in page["items"]]
    assert len(numbers) == 7 and len(set(numbers)) == 7 and third["next_cursor"] is None
    assert numbers[2:] == sorted(numbers[2:], reverse=True)               # then newest first
    assert (await client.get(f"{API}/staff/queue?cursor=garbage", headers=hs)).status_code == 400

    by_number = (await client.get(f"{API}/staff/queue", headers=hs, params={"q": f"#{made[4]['number']}"})).json()
    assert [t["id"] for t in by_number["items"]] == [made[4]["id"]]
    by_text = (await client.get(f"{API}/staff/queue", headers=hs, params={"q": "SCANNER"})).json()
    assert [t["id"] for t in by_text["items"]] == [made[3]["id"]]
    assert len((await client.get(f"{API}/staff/queue?urgent=true", headers=hs)).json()["items"]) == 2
    assert len((await client.get(f"{API}/staff/queue?category=printer", headers=hs)).json()["items"]) == 4
    other_org = await world.org("Beta Health")
    theirs = await client.get(f"{API}/staff/queue", headers=hs, params={"org_id": other_org["id"]})
    assert theirs.json()["items"] == []

    await client.post(f"{API}/staff/tickets/{made[0]['id']}/assign-me", headers=hs)
    await client.patch(f"{API}/staff/tickets/{made[1]['id']}", headers=hs, json={"assignee_id": d["tech2"]["id"]})
    assert [t["id"] for t in (await client.get(f"{API}/staff/queue?assignee=me", headers=hs)).json()["items"]] \
        == [made[0]["id"]]
    assert len((await client.get(f"{API}/staff/queue?assignee=none", headers=hs)).json()["items"]) == 5
    theirs = (await client.get(f"{API}/staff/queue", headers=hs, params={"assignee": d["tech2"]["id"]})).json()["items"]
    assert [t["id"] for t in theirs] == [made[1]["id"]] and theirs[0]["assignee"]["name"] == "Dana Whitfield"
    await client.patch(f"{API}/staff/tickets/{made[0]['id']}", headers=hs, json={"status": "resolved"})
    assert len((await client.get(f"{API}/staff/queue", headers=hs)).json()["items"]) == 6
    assert len((await client.get(f"{API}/staff/queue?status=resolved", headers=hs)).json()["items"]) == 1
    assert len((await client.get(f"{API}/staff/queue?status=all", headers=hs)).json()["items"]) == 7
    counts = (await client.get(f"{API}/staff/queue/counts", headers=hs)).json()
    assert counts == {"open": 6, "urgent": 2, "unassigned": 5, "mine": 0, "security": 0, "waiting_approval": 0}
    team = (await client.get(f"{API}/staff/team", headers=hs)).json()["items"]
    assert [m["name"] for m in team] == ["Alex Park", "Dana Whitfield", "Michael Rodriguez", "Morgan Ellis"]


async def test_staff_work_on_a_request(world, client):
    d = await desk(world)
    hs = d["h_tech"]
    t = await world.ticket(client, d["h"])
    full = (await client.get(f"{API}/tickets/{t['id']}", headers=hs)).json()
    assert full["requester_email"] == d["user"]["email"] and full["requester_phone"] == "212-555-0101"
    assert full["org_name"] == "Alpha Legal" and full["external"]["sync_status"] == "not_needed"
    r = await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs,
                           json={"urgent": True, "priority": "high", "category": "network"})
    assert r.json()["urgent"] is True and r.json()["priority"] == "high" and r.json()["category_label"] == "Network"
    r = await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs, json={"assignee_id": d["tech2"]["id"]})
    assert r.json()["status"] == "assigned" and r.json()["assignee"]["id"] == d["tech2"]["id"]
    bad = await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs, json={"assignee_id": d["user"]["id"]})
    assert bad.status_code == 400 and bad.json()["code"] == "bad_assignee"
    r = await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs, json={"unassign": True})
    assert r.json()["assignee"] is None
    note_only = await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs, json={"note": "Parts ordered"})
    assert note_only.status_code == 200
    seen = (await client.get(f"{API}/tickets/{t['id']}", headers=d["h"])).json()
    assert seen["events"][-1]["text"] == "Parts ordered"
    assert (await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs, json={"status": "nonsense"})
            ).status_code == 422
    assert (await client.patch(f"{API}/staff/tickets/missing", headers=hs, json={"urgent": False})).status_code == 404


async def test_staff_enter_a_request_for_a_client_after_a_phone_call(world, client):
    d = await desk(world)
    r = await client.post(f"{API}/staff/tickets", headers=d["h_tech"], json={
        "org_id": d["org"]["id"], "requester_id": d["user"]["id"], "category": "access",
        "subject": "Locked out of the payroll system", "description": "Called in at 9:10. Account is locked."})
    assert r.status_code == 201
    t = r.json()
    assert t["source"] == "staff" and t["subject"] == "Locked out of the payroll system"
    assert t["requester"]["name"] == "Chris Morgan"
    mine = (await client.get(f"{API}/tickets", headers=d["h"])).json()["items"]
    assert [m["id"] for m in mine] == [t["id"]]                        # the client sees it as their own request
    wrong = await client.post(f"{API}/staff/tickets", headers=d["h_tech"], json={
        "org_id": d["org"]["id"], "requester_id": d["tech2"]["id"], "description": "Not a client user."})
    assert wrong.status_code == 400 and wrong.json()["code"] == "bad_requester"


async def test_combine_duplicate_requests(world, client):
    d = await desk(world)
    hs = d["h_tech"]
    main = await world.ticket(client, d["h"], description="The printer is offline.")
    dup = await world.ticket(client, d["h"], description="Printer still offline!")
    await client.post(f"{API}/tickets/{dup['id']}/messages", headers=d["h"], json={"text": "Second message"})
    other = await world.org("Beta Health")
    foreign = await world.ticket(client, await world.login(await world.user(other)))
    assert (await client.post(f"{API}/staff/tickets/{dup['id']}/merge", headers=hs, json={"into_id": foreign["id"]})
            ).json()["code"] == "bad_merge"
    assert (await client.post(f"{API}/staff/tickets/{dup['id']}/merge", headers=hs, json={"into_id": dup["id"]})
            ).status_code == 400
    merged = await client.post(f"{API}/staff/tickets/{dup['id']}/merge", headers=hs, json={"into_id": main["id"]})
    assert merged.status_code == 200 and merged.json()["id"] == main["id"]
    msgs = (await client.get(f"{API}/tickets/{main['id']}/messages", headers=d["h"])).json()
    assert [m["text"] for m in msgs] == ["Second message"]
    old = (await client.get(f"{API}/tickets/{dup['id']}", headers=d["h"])).json()
    assert old["status"] == "cancelled" and old["merged_into"] == main["number"]
    assert old["timeline"][-1]["detail"] == f"Combined with request #{main['number']}"
    again = await client.post(f"{API}/staff/tickets/{dup['id']}/merge", headers=hs, json={"into_id": main["id"]})
    assert again.status_code == 409
    assert await world.db.audit_log.count_documents({"action": "ticket.merged"}) == 1


# ------------------------------------------------------------------------ organizations and users
async def test_administrator_sets_up_an_organization(world, client):
    d = await desk(world)
    ha = d["h_admin"]
    r = await client.post(f"{API}/staff/orgs", headers=ha, json={
        "name": "Hudson Dental Group", "time_zone": "America/New_York",
        "locations": [{"name": "Midtown"}, {"name": "Hoboken", "address": "1 River St", "phone": "201-555-0100"}],
        "allowed_email_domains": ["@HudsonDental.test ", "hudsondental.test"], "entra_tenant_ids": [" ABC-123 "],
        "account_manager_id": d["am"]["id"]})
    assert r.status_code == 201
    org = r.json()
    assert org["slug"] == "hudson-dental-group" and org["status"] == "active" and len(org["locations"]) == 2
    assert org["allowed_email_domains"] == ["hudsondental.test"] and org["entra_tenant_ids"] == ["abc-123"]
    assert org["require_second_factor"] is True and org["features"]["assets"] is False
    twin = await client.post(f"{API}/staff/orgs", headers=ha, json={"name": "Hudson Dental Group"})
    assert twin.json()["slug"] == "hudson-dental-group-2"
    assert (await client.post(f"{API}/staff/orgs", headers=ha, json={"name": "Bad zone", "time_zone": "Mars/Phobos"})
            ).json()["code"] == "bad_time_zone"

    invite = await client.post(f"{API}/staff/users", headers=d["h_am"], json={
        "kind": "client", "org_id": org["id"], "email": "lee@hudsondental.test", "name": "Dr. Lee",
        "role": "executive"})
    assert invite.status_code == 201 and invite.json()["org_name"] == "Hudson Dental Group"
    assert world.svc.mailer.outbox[-1]["to"] == "lee@hudsondental.test"
    no_org = await client.post(f"{API}/staff/users", headers=d["h_am"], json={
        "kind": "client", "email": "x@hudsondental.test", "name": "No Org", "role": "employee"})
    assert no_org.status_code == 400 and no_org.json()["code"] == "org_required"
    listed = (await client.get(f"{API}/staff/orgs", headers=d["h_tech"])).json()["items"]
    assert {o["slug"]: o["users"] for o in listed}["hudson-dental-group"] == 1
    found = (await client.get(f"{API}/staff/users", headers=d["h_tech"], params={"q": "dr. lee"})).json()
    assert [u["email"] for u in found] == ["lee@hudsondental.test"]

    # Renaming an office keeps its id; an account manager can edit, only an administrator can disable.
    loc = org["locations"][0]
    upd = await client.patch(f"{API}/staff/orgs/{org['id']}", headers=d["h_am"], json={
        "locations": [{"id": loc["id"], "name": "Midtown East"}], "approver_ids": [invite.json()["id"]]})
    assert upd.status_code == 200 and upd.json()["locations"] == [
        {"id": loc["id"], "name": "Midtown East", "address": None, "phone": None}]
    assert (await client.get(f"{API}/staff/orgs/{org['id']}", headers=d["h_tech"])).json()["approver_ids"] == [
        invite.json()["id"]]
    assert (await client.patch(f"{API}/staff/orgs/{org['id']}", headers=d["h_am"], json={"status": "disabled"})
            ).status_code == 403
    member = await world.db.users.find_one({"email": "lee@hudsondental.test"}, {"_id": 0})
    session = await world.login(member)
    assert (await client.get(f"{API}/me", headers=session)).status_code == 200
    off = await client.patch(f"{API}/staff/orgs/{org['id']}", headers=ha, json={"status": "disabled"})
    assert off.status_code == 200 and off.json()["status"] == "disabled"
    assert (await client.get(f"{API}/me", headers=session)).status_code == 401       # everyone is signed out
    await client.post(f"{API}/auth/email-code/request", json={"email": "lee@hudsondental.test"})
    assert world.svc.mailer.outbox[-1]["subject"] != "Your sign-in code"             # and cannot sign in again
    actions = [a["action"] for a in await world.db.audit_log.find({"org_id": org["id"]}).to_list(50)]
    assert actions.count("org.created") == 1 and actions.count("org.updated") == 2 and "user.invited" in actions


async def test_staff_accounts_are_managed_by_an_administrator_only(world, client):
    d = await desk(world)
    ha = d["h_admin"]
    for headers in (d["h_tech"], d["h_am"]):
        r = await client.post(f"{API}/staff/users", headers=headers, json={
            "kind": "staff", "email": "new.tech@example.test", "name": "New Tech", "role": "technician"})
        assert r.status_code == 403
        assert (await client.patch(f"{API}/staff/users/{d['tech2']['id']}", headers=headers, json={"name": "X Y"})
                ).status_code == 403
        assert (await client.post(f"{API}/staff/users/{d['tech2']['id']}/disable", headers=headers)).status_code == 403
    made = await client.post(f"{API}/staff/users", headers=ha, json={
        "kind": "staff", "email": "new.tech@example.test", "name": "New Tech", "role": "technician"})
    assert made.status_code == 201 and made.json()["kind"] == "staff" and made.json()["org_id"] is None
    assert "/staff" in world.svc.mailer.outbox[-1]["text"]
    assert (await client.post(f"{API}/staff/users", headers=ha, json={
        "kind": "staff", "email": "boss@example.test", "name": "Wrong Role", "role": "executive"})).status_code == 400
    staff = (await client.get(f"{API}/staff/users?kind=staff", headers=ha)).json()
    assert len(staff) == 5
    h2 = d["h_tech2"]
    up = await client.patch(f"{API}/staff/users/{d['tech2']['id']}", headers=ha, json={"role": "account_manager"})
    assert up.status_code == 200 and up.json()["role"] == "account_manager"
    assert (await client.get(f"{API}/me", headers=h2)).status_code == 401            # must sign in again
    assert (await client.patch(f"{API}/staff/users/{d['admin']['id']}", headers=ha, json={"role": "technician"})
            ).json()["code"] == "own_role"
    own = await client.post(f"{API}/staff/users/{d['admin']['id']}/disable", headers=ha)
    assert own.json()["code"] == "own_account"
    out = await client.post(f"{API}/staff/users/{d['user']['id']}/sign-out-everywhere", headers=d["h_am"])
    assert out.status_code == 200 and (await client.get(f"{API}/me", headers=d["h"])).status_code == 401
    assert (await client.post(f"{API}/staff/users/{d['user']['id']}/reset-second-factor", headers=d["h_am"])
            ).status_code == 200


# ----------------------------------------------------------------------- reports, audit, settings
async def test_reports_and_csv_export(world, client):
    d = await desk(world)
    hs = d["h_tech"]
    for i in range(3):
        t = await world.ticket(client, d["h"])
        await client.post(f"{API}/staff/tickets/{t['id']}/assign-me", headers=hs)
        if i < 2:
            await client.patch(f"{API}/staff/tickets/{t['id']}", headers=hs, json={"status": "resolved"})
            await client.post(f"{API}/tickets/{t['id']}/confirm", headers=d["h"], json={"works": True})
            await client.post(f"{API}/tickets/{t['id']}/rating", headers=d["h"], json={"score": 5 - i})
    rows = (await client.get(f"{API}/staff/reports", headers=d["h_am"])).json()["items"]
    assert len(rows) == 1
    row = rows[0]
    assert row["organization"] == "Alpha Legal" and row["created"] == 3 and row["resolved"] == 2
    assert row["average_rating"] == 4.5 and row["ratings"] == 2 and row["median_first_reply_minutes"] is not None
    out = await client.get(f"{API}/staff/reports/export.csv", headers=d["h_am"])
    assert out.status_code == 200 and out.headers["content-type"].startswith("text/csv")
    table = list(csv.reader(io.StringIO(out.text)))
    assert table[0][:4] == ["Organization", "Month", "Requests created", "Requests resolved"]
    assert table[1][0] == "Alpha Legal" and table[1][2:4] == ["3", "2"] and table[1][5] == "4.5"
    assert await world.db.audit_log.count_documents({"action": "data.export"}) == 1


async def test_audit_log_can_be_read_but_never_changed(world, client):
    d = await desk(world)
    ha = d["h_admin"]
    await client.patch(f"{API}/staff/settings", headers=ha, json={"auto_close_days": 7})
    t = await world.ticket(client, d["h"])
    await client.post(f"{API}/staff/tickets/{t['id']}/assign-me", headers=d["h_tech"])
    await client.patch(f"{API}/staff/tickets/{t['id']}", headers=d["h_tech"], json={"status": "in_progress"})
    log = (await client.get(f"{API}/staff/audit?limit=3", headers=ha)).json()
    assert len(log["items"]) == 3 and log["next_cursor"]
    assert log["items"][0]["action"] == "ticket.status_changed" and log["items"][0]["actor"] == "Michael Rodriguez"
    assert log["items"][0]["organization"] == "Alpha Legal" and log["items"][0]["detail"]["to"] == "in_progress"
    more = (await client.get(f"{API}/staff/audit", headers=ha,
                             params={"limit": 3, "cursor": log["next_cursor"]})).json()
    assert not {e["id"] for e in more["items"]} & {e["id"] for e in log["items"]}
    only = (await client.get(f"{API}/staff/audit?action=settings.changed", headers=ha)).json()["items"]
    assert len(only) == 1 and only[0]["detail"] == {"fields": ["auto_close_days"]}
    assert "ip_hash" not in only[0]
    entry = log["items"][0]["id"]
    for method in ("PUT", "PATCH", "DELETE", "POST"):
        r = await client.request(method, f"{API}/staff/audit/{entry}", headers=ha, json={})
        assert r.status_code in (404, 405)
        r = await client.request(method, f"{API}/staff/audit", headers=ha, json={})
        assert r.status_code == 405
    routes = [(m, p) for p, ops in client._transport.app.openapi()["paths"].items() for m in ops if "audit" in p]
    assert routes == [("get", "/api/v1/staff/audit")]


async def test_settings_reach_the_apps(world, client):
    d = await desk(world)
    me = (await client.get(f"{API}/me", headers=d["h"])).json()
    assert me["support"] == {"phone": None, "phone_label": "Call us", "hours_label": None}
    r = await client.patch(f"{API}/staff/settings", headers=d["h_admin"], json={
        "support_phone": "212-555-0199", "support_phone_label": "Call the service desk",
        "support_hours_label": "Monday to Friday, 8 AM to 6 PM", "auto_close_days": 3})
    assert r.status_code == 200 and r.json()["auto_close_days"] == 3
    me = (await client.get(f"{API}/me", headers=d["h"])).json()
    assert me["support"] == {"phone": "212-555-0199", "phone_label": "Call the service desk",
                             "hours_label": "Monday to Friday, 8 AM to 6 PM"}
    assert (await client.get(f"{API}/staff/settings", headers=d["h_tech"])).json()["support_phone"] == "212-555-0199"
    assert (await client.patch(f"{API}/staff/settings", headers=d["h_admin"], json={"auto_close_days": 0})
            ).status_code == 422


async def test_timer_jobs(world, client):
    d = await desk(world)
    t = await world.ticket(client, d["h"])
    await client.patch(f"{API}/staff/tickets/{t['id']}", headers=d["h_tech"], json={"status": "resolved"})
    await world.db.tickets.update_one({"id": t["id"]}, {"$set": {"resolved_at": now() - timedelta(days=6)}})
    await client.post(f"{API}/staff/notices", headers=d["h_am"], json={
        "title": "Scheduled for later", "published": True, "publish_at": iso(now() + timedelta(hours=1))})
    await world.db.notices.update_many({}, {"$set": {"publish_at": now() - timedelta(seconds=1)}})
    await world.db.verifications.insert_one({"id": "v1", "user_id": d["user"]["id"], "org_id": d["org"]["id"],
                                             "requested_by": d["tech"]["id"], "status": "waiting",
                                             "expires_at": now() - timedelta(minutes=1), "created_at": now()})
    jobs._last_monthly = None
    result = await jobs.run_once(world.svc)
    assert result["announced"] == 1 and result["closed"] == 1 and result["expired"] == 1 and result["synced"] == 0
    assert (await client.get(f"{API}/tickets/{t['id']}", headers=d["h"])).json()["status"] == "closed"
    again = await jobs.run_once(world.svc)
    assert again["announced"] == 0 and again["closed"] == 0 and again["expired"] == 0


# ------------------------------------------------------------------------------- sample data
@pytest.fixture
async def demo():
    app = create_app(make_settings(demo_mode=True, demo_fixed_code="246810"))
    app.state.svc.inline_tasks = True
    await ensure_indexes(app.state.svc.db, True)
    await seed_demo(app.state.svc)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        yield World(app), c


async def demo_login(world, email) -> dict:
    user = await world.db.users.find_one({"email": email}, {"_id": 0})
    return await world.login(user)


async def test_sample_data_matches_the_brief(demo):
    world, client = demo
    org = await world.db.organizations.find_one({"slug": SAMPLE_ORG_SLUG}, {"_id": 0})
    assert org["name"] == "Sample Client LLC" and org["is_demo"] is True
    assert await world.db.organizations.count_documents({}) == 1
    emails = [u["email"] for u in await world.db.users.find({}, {"_id": 0}).to_list(100)]
    assert all(e.endswith(".example") for e in emails)            # reserved test domain: no real mailbox exists
    manager = await demo_login(world, f"sarah.patel@{SAMPLE_EMAIL_DOMAIN}")
    d = (await client.get(f"{API}/dashboard", headers=manager)).json()
    assert d["resolved"] == 46 and d["median_first_reply_minutes"] == 9.0
    assert d["average_rating"] == 4.8 and d["open_now"] == 2 and d["is_demo"] is True
    assert all(w["count"] > 0 for w in d["weeks"])
    home = (await client.get(f"{API}/me/home", headers=manager)).json()
    assert len(home["approvals_waiting"]) >= 1 and home["notice"] and home["advisory"]
    assert home["security"]["score"] is not None
    numbers = [t["number"] for t in (await client.get(f"{API}/tickets?status=all&limit=100", headers=manager)
                                     ).json()["items"]]
    assert 24817 in numbers
    assert sorted(a["title"] for a in (await client.get(f"{API}/kb", headers=manager)).json()) == [
        "Connect to office Wi-Fi", "Reset my password", "Set up work email on a new phone"]
    assert len((await client.get(f"{API}/events", headers=manager)).json()) >= 1
    assert len((await client.get(f"{API}/documents", headers=manager)).json()) >= 2
    status = (await client.get(f"{API}/security-status", headers=manager)).json()
    assert status["is_demo"] is True and 0 <= status["score"] <= 100
    assets = (await client.get(f"{API}/assets", headers=manager)).json()
    assert assets["is_demo"] is True and assets["total"] == 58
    assert {"NYC-LT-014", "NYC-LT-009", "FS-01"} <= {a["label"] for a in assets["items"]}
    assert ("Microsoft 365", 50, 48) in [(x["name"], x["seats"], x["in_use"]) for x in assets["licenses"]]
    assert (status["score"], status["mfa_users"], status["total_users"]) == (92, 48, 50)
    assert status["devices_up_to_date_percent"] == 96 and status["last_backup_test_passed"] is True
    executive = await demo_login(world, f"david.kim@{SAMPLE_EMAIL_DOMAIN}")
    assert (await client.get(f"{API}/invoices", headers=executive)).json()["is_demo"] is True
    assert len((await client.get(f"{API}/roadmap", headers=executive)).json()["quarters"]) >= 2
    me = (await client.get(f"{API}/me", headers=manager)).json()
    assert me["demo_mode"] is True and me["org"]["is_demo"] is True
    # Seeding again gives the same picture instead of doubling it.
    await seed_demo(world.svc)
    assert await world.db.organizations.count_documents({}) == 1
    again = (await client.get(f"{API}/dashboard", headers=await demo_login(
        world, f"sarah.patel@{SAMPLE_EMAIL_DOMAIN}"))).json()
    assert (again["resolved"], again["average_rating"], again["open_now"]) == (46, 4.8, 2)


async def test_sample_data_stays_inside_the_sample_organization(demo):
    """The sample providers answer for the sample organization only."""
    world, client = demo
    real = await world.org("A Real Client", features={k: True for k in (
        "security_score", "backup_status", "lessons", "assets", "roadmap", "invoices", "assistant")})
    boss = await world.login(await world.user(real, "executive"))
    assert (await client.get(f"{API}/security-status", headers=boss)).status_code == 404
    assert (await client.get(f"{API}/invoices", headers=boss)).status_code == 404
    assert (await client.get(f"{API}/assets", headers=boss)).json()["items"] == []
    assert (await client.get(f"{API}/me/home", headers=boss)).json()["security"] is None
    assert (await client.get(f"{API}/dashboard", headers=boss)).json()["is_demo"] is False


# --------------------------------------------------------------------------- the API's own safety
async def test_security_headers_and_error_shape(client, world):
    r = await client.get(f"{API}/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"
    assert r.headers["x-content-type-options"] == "nosniff" and r.headers["x-frame-options"] == "DENY"
    assert r.headers["referrer-policy"] == "no-referrer" and r.headers["cache-control"] == "no-store"
    assert r.headers["x-request-id"] and "strict-transport-security" not in r.headers       # local run
    echoed = await client.get(f"{API}/health", headers={"X-Request-ID": "abc-123"})
    assert echoed.headers["x-request-id"] == "abc-123"
    assert (await client.get(f"{API}/health/ready")).json()["status"] == "ready"
    assert (await client.get("/health")).status_code == 200
    missing = await client.get(f"{API}/no-such-page")
    assert missing.status_code == 404 and set(missing.json()) == {"detail", "code"}
    wrong = await client.put(f"{API}/health")
    assert wrong.status_code == 405 and set(wrong.json()) == {"detail", "code"}
    bad = await client.post(f"{API}/auth/email-code/request", json={"email": "not-an-email"})
    assert bad.status_code == 422 and {"detail", "code"} <= set(bad.json()) and isinstance(bad.json()["detail"], str)
    assert (await client.post(f"{API}/auth/email-code/request", content=b"{broken")).status_code == 422


async def test_cors_allows_only_the_listed_origin(client):
    ok = await client.options(f"{API}/me", headers={"Origin": "http://localhost:5173",
                                                    "Access-Control-Request-Method": "GET"})
    assert ok.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert ok.headers["access-control-allow-credentials"] == "true"
    other = await client.options(f"{API}/me", headers={"Origin": "https://evil.example",
                                                       "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in other.headers
    plain = await client.get(f"{API}/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in plain.headers


async def test_api_documentation_is_closed_in_production_except_for_an_administrator():
    settings = make_settings(env="production", mongo_url="mongodb://127.0.0.1:1/unused",
                             cors_origins="https://portal.example.test", portal_url="https://portal.example.test")
    from mongomock_motor import AsyncMongoMockClient
    app = create_app(settings, db=AsyncMongoMockClient()["prod_like"])
    app.state.svc.inline_tasks = True
    world = World(app)
    admin, tech = await world.staff("administrator"), await world.staff("technician")
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="https://api.example.test") as c:
        assert (await c.get(f"{API}/openapi.json")).status_code == 404
        assert (await c.get(f"{API}/docs")).status_code == 404
        assert (await c.get("/docs")).status_code == 404 and (await c.get("/openapi.json")).status_code == 404
        assert (await c.get(f"{API}/openapi.json", headers=await world.login(tech))).status_code == 404
        doc = await c.get(f"{API}/openapi.json", headers=await world.login(admin))
        assert doc.status_code == 200
        assert doc.json()["info"]["title"] == "Intrinsic Technology Group client platform API"
        r = await c.get(f"{API}/health")
        assert r.headers["strict-transport-security"].startswith("max-age=31536000")
    # In a local run the documentation is open, so the apps can generate their types from it.
    local = create_app(make_settings())
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=local), base_url="http://test") as c:
        assert (await c.get(f"{API}/openapi.json")).status_code == 200
        assert (await c.get(f"{API}/docs")).status_code == 200


async def test_a_disabled_account_cannot_get_a_session_by_any_path(world, client):
    org = await world.org(require_second_factor=True)
    user = await world.user(org, status="invited")
    await client.post(f"{API}/auth/email-code/request", json={"email": user["email"]})
    import re
    code = re.search(r"Your code is (\d{6})", world.svc.mailer.outbox[-1]["text"]).group(1)
    device = {"id": "device-0001", "platform": "ios"}
    step = await client.post(f"{API}/auth/email-code/verify", json={"email": user["email"], "code": code,
                                                                    "device": device})
    challenge = step.json()["challenge_token"]
    await world.db.users.update_one({"id": user["id"]}, {"$set": {"status": "disabled"}})   # disabled half-way
    assert (await client.post(f"{API}/auth/totp/setup", json={"challenge_token": challenge})).status_code == 401
    with pytest.raises(ApiError) as refused:
        from fastapi import Response
        await auth_service.sign_in(world.svc, user, DeviceIn(id="device-0002", platform="ios"), None, "email",
                                   Response())
    assert refused.value.status == 401
    assert (await world.db.users.find_one({"id": user["id"]}))["status"] == "disabled"
    assert await world.db.sessions.count_documents({"user_id": user["id"]}) == 0


async def test_the_weekly_security_tip_comes_from_the_settings(world, client):
    d = await desk(world)
    first = (await client.get(f"{API}/security-tip", headers=d["h"])).json()["tip"]
    assert first and "." in first                                   # a built-in tip until staff write their own
    tips = {"security_tips": ["Only one tip here."]}
    r = await client.patch(f"{API}/staff/settings", headers=d["h_admin"], json=tips)
    assert r.status_code == 200 and r.json()["security_tips"] == tips["security_tips"]
    assert (await client.get(f"{API}/security-tip", headers=d["h"])).json() == {"tip": "Only one tip here."}
    await client.patch(f"{API}/staff/settings", headers=d["h_admin"], json={"security_tips": []})
    assert (await client.get(f"{API}/security-tip", headers=d["h"])).json() == {"tip": None}
    assert (await client.patch(f"{API}/staff/settings", headers=d["h_admin"], json={"security_tips": ["x"]})
            ).status_code == 422
    assert (await client.get(f"{API}/security-tip", headers=d["h_tech"])).status_code == 403     # a client screen
    assert (await client.get(f"{API}/security-tip")).status_code == 401


async def test_the_first_administrator_is_created_from_the_command_line(world, client):
    from app.manage import create_admin
    made = await create_admin(world.svc, " First.Admin@Example.test ", "First Admin")
    assert made["created"] and made["user"]["email"] == "first.admin@example.test"
    user = made["user"]
    assert (user["kind"], user["role"], user["status"]) == ("staff", "administrator", "invited")
    again = await create_admin(world.svc, "first.admin@example.test", "First Admin")
    assert again["created"] is False
    assert await world.db.users.count_documents({"email": "first.admin@example.test"}) == 1
    # The new administrator signs in like everyone else: an email code, then setting up the authenticator app.
    await client.post(f"{API}/auth/email-code/request", json={"email": "first.admin@example.test"})
    code = world.svc.mailer.outbox[-1]["text"].split("Your code is ")[1][:6]
    r = await client.post(f"{API}/auth/email-code/verify", json={
        "email": "first.admin@example.test", "code": code, "device": {"id": "admin-laptop-1", "platform": "web"}})
    assert r.json()["status"] == "totp_setup"                        # staff always need the second step
    # A client's address is never turned into an administrator, and nonsense is refused.
    employee = await world.user(await world.org())
    for email, name in ((employee["email"], "Someone Else"), ("not-an-address", "Someone Else"),
                        ("new.person@example.test", "X")):
        try:
            await create_admin(world.svc, email, name)
            raise AssertionError("should have been refused")
        except ValueError:
            pass
    assert (await world.db.users.find_one({"email": employee["email"]}))["kind"] == "client"


async def test_the_sample_data_loader_never_empties_a_server_that_is_not_a_demo(world):
    from app.seed.demo import seed_demo
    real = await world.org("Real Client Inc")
    await world.user(real)
    settings = world.svc.settings
    before = (settings.env, settings.demo_mode)
    try:
        for env, demo in (("staging", False), ("production", False)):
            settings.env, settings.demo_mode = env, demo
            try:
                await seed_demo(world.svc)                              # a reset would delete everything
                raise AssertionError("should have been refused")
            except RuntimeError:
                pass
            assert await world.db.organizations.count_documents({"id": real["id"]}) == 1
        # Adding the sample organization next to real data is allowed, and deletes nothing.
        settings.env, settings.demo_mode = "staging", False
        # The real client already has requests far past the sample numbers.
        from app.tickets.service import next_number
        await world.db.counters.update_one({"name": "ticket"}, {"$set": {"value": 40_000}}, upsert=True)
        taken = await next_number(world.svc)
        await world.db.tickets.insert_one({"id": "real-ticket", "number": taken, "org_id": real["id"]})
        made = await seed_demo(world.svc, reset=False)
        assert made["organization"] == "Sample Client LLC"
        assert await world.db.organizations.count_documents({}) == 2
        assert await world.db.users.count_documents({"org_id": real["id"]}) == 1
        numbers = [d["number"] async for d in world.db.tickets.find({}, {"_id": 0, "number": 1})]
        assert len(numbers) == len(set(numbers)) and min(n for n in numbers if n != taken) > taken
        assert await next_number(world.svc) == max(numbers) + 1          # the next real request gets a fresh number
        assert (await seed_demo(world.svc, reset=False))["skipped"] is True
    finally:
        settings.env, settings.demo_mode = before


def test_the_admin_command_refuses_a_database_that_keeps_nothing(monkeypatch, capsys):
    import sys

    from app import manage
    from app.config import get_settings
    monkeypatch.setenv("ENV", "local")
    monkeypatch.setenv("MONGO_URL", "memory://")
    monkeypatch.setattr(sys, "argv", ["manage", "create-admin", "--email", "first.admin@example.test",
                                      "--name", "First Admin"])
    get_settings.cache_clear()
    try:
        assert manage.main() == 2
        assert "keeps nothing" in capsys.readouterr().out
    finally:
        get_settings.cache_clear()
