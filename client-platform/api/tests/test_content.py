"""What clients read and ask for besides requests: notices, advisories, events, the knowledge
base, documents, the overview, new services, the security centre and the next-release features."""
from datetime import timedelta

import pytest

from app.dashboard import service as dashboard
from app.publishing import dispatch_due
from app.util import aware, iso, new_id, now

API = "/api/v1"


async def people(world, client):
    org = await world.org("Alpha Legal")
    other = await world.org("Beta Health")
    out = {"org": org, "other": other}
    for key, o, role in (("emp", org, "employee"), ("mgr", org, "manager"), ("exec", org, "executive"),
                         ("out", other, "employee")):
        u = await world.user(o, role)
        out[key], out["h_" + key] = u, await world.login(u)
        await world.push_token(u, out["h_" + key], client)
    for key, role in (("am", "account_manager"), ("tech", "technician"), ("admin", "administrator")):
        u = await world.staff(role)
        out[key], out["h_" + key] = u, await world.login(u)
    world.svc.mailer.outbox.clear()
    world.svc.pusher.sent.clear()
    return out


# ----------------------------------------------------------------------------- notices and advisories
async def test_notice_reaches_only_its_audience_by_push_and_inbox_not_email(world, client):
    p = await people(world, client)
    r = await client.post(f"{API}/staff/notices", headers=p["h_am"], json={
        "title": "Planned maintenance on Saturday", "body": "Email will be unavailable from 10 pm to 11 pm.",
        "kind": "maintenance", "published": True, "audience": {"org_ids": [p["org"]["id"]]}})
    assert r.status_code == 201
    nid = r.json()["id"]
    mine = (await client.get(f"{API}/notices", headers=p["h_emp"])).json()
    assert [n["title"] for n in mine] == ["Planned maintenance on Saturday"]
    assert "audience" not in mine[0] and "created_by" not in mine[0] and "notified_at" not in mine[0]
    assert (await client.get(f"{API}/notices/{nid}", headers=p["h_emp"])).status_code == 200
    assert (await client.get(f"{API}/notices", headers=p["h_out"])).json() == []
    assert (await client.get(f"{API}/notices/{nid}", headers=p["h_out"])).status_code == 404
    assert len(world.svc.pusher.sent) == 3 and world.svc.pusher.sent[0]["body"] == "There is a new notice for you."
    assert "maintenance" not in str(list(world.svc.pusher.sent)).lower()
    assert not world.svc.mailer.outbox                                         # notices do not send email
    inbox = (await client.get(f"{API}/notifications", headers=p["h_emp"])).json()["items"]
    assert inbox[0]["title"] == "Planned maintenance on Saturday" and inbox[0]["link"] == f"/news/notices/{nid}"
    assert (await client.get(f"{API}/notifications", headers=p["h_out"])).json()["items"] == []
    logged = await world.db.audit_log.find_one({"action": "notice.published"})
    assert logged["detail"]["recipients"] == 3 and logged["actor_id"] == p["am"]["id"]


async def test_draft_and_scheduled_content_stays_hidden_until_it_is_due(world, client):
    p = await people(world, client)
    draft = await client.post(f"{API}/staff/notices", headers=p["h_am"], json={"title": "Draft notice"})
    later = await client.post(f"{API}/staff/notices", headers=p["h_am"], json={
        "title": "Scheduled notice", "published": True, "publish_at": iso(now() + timedelta(hours=2))})
    assert draft.status_code == 201 and later.status_code == 201
    assert (await client.get(f"{API}/notices", headers=p["h_emp"])).json() == []
    assert not world.svc.pusher.sent
    # The time comes: the job that runs every minute announces it, once.
    await world.db.notices.update_one({"id": later.json()["id"]},
                                      {"$set": {"publish_at": now() - timedelta(seconds=5)}})
    assert await dispatch_due(world.svc) == 1
    assert await dispatch_due(world.svc) == 0
    assert [n["title"] for n in (await client.get(f"{API}/notices", headers=p["h_emp"])).json()] == ["Scheduled notice"]
    assert len(world.svc.pusher.sent) == 4                      # every client user, once
    # Editing an announced notice does not announce it again.
    edit = await client.put(f"{API}/staff/notices/{later.json()['id']}", headers=p["h_am"], json={
        "title": "Scheduled notice (updated)", "published": True})
    assert edit.status_code == 200 and len(world.svc.pusher.sent) == 4
    # Publishing the draft announces it.
    pub_ = await client.put(f"{API}/staff/notices/{draft.json()['id']}", headers=p["h_am"],
                            json={"title": "Draft notice", "published": True})
    assert pub_.status_code == 200 and len(world.svc.pusher.sent) == 8
    assert (await client.delete(f"{API}/staff/notices/{draft.json()['id']}", headers=p["h_am"])).status_code == 200
    assert (await client.delete(f"{API}/staff/notices/{draft.json()['id']}", headers=p["h_am"])).status_code == 404


async def test_urgent_advisory_emails_everyone_and_ignores_the_notification_switch(world, client):
    p = await people(world, client)
    off = await client.patch(f"{API}/me", headers=p["h_emp"], json={"notification_prefs": {"advisories": False}})
    assert off.json()["notification_prefs"]["advisories"] is False
    info = await client.post(f"{API}/staff/advisories", headers=p["h_am"], json={
        "title": "Fake invoice emails are going around", "summary": "Do not open the attachment.",
        "severity": "info", "published": True})
    assert info.status_code == 201
    assert len(world.svc.pusher.sent) == 3 and not world.svc.mailer.outbox      # switched off for one user; no email
    world.svc.pusher.sent.clear()
    urgent = await client.post(f"{API}/staff/advisories", headers=p["h_am"], json={
        "title": "Change your Microsoft 365 password today", "summary": "A sign-in page was copied.",
        "body": "Step 1...", "severity": "urgent", "published": True})
    assert len(world.svc.pusher.sent) == 4                                      # urgent reaches everyone
    assert {m["body"] for m in world.svc.pusher.sent} == {"Urgent security advisory. Please read it now."}
    assert all(m["priority"] == "high" for m in world.svc.pusher.sent)
    assert sorted(m["to"] for m in world.svc.mailer.outbox) == sorted(
        p[k]["email"] for k in ("emp", "mgr", "exec", "out"))
    assert {m["subject"] for m in world.svc.mailer.outbox} == {"Urgent security advisory"}

    # Reading is recorded; managers see how many people have read it.
    aid = urgent.json()["id"]
    listed = (await client.get(f"{API}/advisories", headers=p["h_emp"])).json()
    assert [a["read"] for a in listed] == [False, False] and listed[0]["id"] == aid
    assert listed[0]["read_count"] is None
    home = (await client.get(f"{API}/me/home", headers=p["h_emp"])).json()
    assert home["unread_advisories"] == 2 and home["advisory"]["id"] == aid
    assert (await client.get(f"{API}/advisories/{aid}", headers=p["h_emp"])).json()["read"] is True
    assert (await client.get(f"{API}/advisories/{aid}", headers=p["h_emp"])).json()["read"] is True
    assert await world.db.advisory_reads.count_documents({"advisory_id": aid}) == 1
    for_manager = (await client.get(f"{API}/advisories", headers=p["h_mgr"])).json()[0]
    assert for_manager["read_count"] == 1 and for_manager["audience_count"] == 3 and for_manager["read"] is False
    staff_list = (await client.get(f"{API}/staff/advisories", headers=p["h_am"])).json()["items"]
    assert {a["id"]: a["read_count"] for a in staff_list}[aid] == 1


async def test_content_for_one_office_only(world, client):
    org = await world.org()
    main, second = org["locations"][0]["id"], org["locations"][1]["id"]
    here, there = await world.user(org, location_ids=[main]), await world.user(org, location_ids=[second])
    am = await world.staff("account_manager")
    r = await client.post(f"{API}/staff/notices", headers=await world.login(am), json={
        "title": "Internet work in the second office", "published": True, "audience": {"location_ids": [second]}})
    assert r.status_code == 201
    assert (await client.get(f"{API}/notices", headers=await world.login(here))).json() == []
    assert len((await client.get(f"{API}/notices", headers=await world.login(there))).json()) == 1


# ---------------------------------------------------------------------------------------- events
async def test_event_save_my_seat_and_calendar_file(world, client):
    p = await people(world, client)
    await world.db.organizations.update_one({"id": p["org"]["id"]}, {"$set": {"account_manager_id": p["am"]["id"]}})
    start = now() + timedelta(days=14)
    r = await client.post(f"{API}/staff/events", headers=p["h_am"], json={
        "title": "Webinar: Spot a fake email, live", "kind": "webinar", "starts_at": iso(start),
        "ends_at": iso(start + timedelta(minutes=45)), "description": "Bring questions; we answer live.",
        "location": "Online", "published": True})
    assert r.status_code == 201
    eid = r.json()["id"]
    past = await client.post(f"{API}/staff/events", headers=p["h_am"], json={
        "title": "Old webinar", "starts_at": iso(now() - timedelta(days=3)), "published": True})
    assert past.status_code == 201
    listed = (await client.get(f"{API}/events", headers=p["h_emp"])).json()
    assert [e["title"] for e in listed] == ["Webinar: Spot a fake email, live"] and listed[0]["registered"] is False
    world.svc.pusher.sent.clear()
    saved = await client.post(f"{API}/events/{eid}/register", headers=p["h_emp"])
    assert saved.status_code == 200 and saved.json()["registered"] is True
    await client.post(f"{API}/events/{eid}/register", headers=p["h_emp"])            # twice is the same as once
    assert await world.db.event_registrations.count_documents({"event_id": eid}) == 1
    assert [m["body"] for m in world.svc.pusher.sent] == ["Your seat is saved."]
    am_inbox = (await client.get(f"{API}/notifications", headers=p["h_am"])).json()["items"]
    assert am_inbox[0]["title"] == "New event registration" and "Alpha Legal" in am_inbox[0]["body"]
    counts = (await client.get(f"{API}/staff/events", headers=p["h_am"])).json()["items"]
    assert {e["id"]: e["registrations"] for e in counts}[eid] == 1
    ics = await client.get(f"{API}/events/{eid}/calendar.ics", headers=p["h_emp"])
    assert ics.status_code == 200 and ics.headers["content-type"].startswith("text/calendar")
    text = ics.text
    assert "BEGIN:VEVENT" in text and "SUMMARY:Webinar: Spot a fake email\\, live" in text
    assert f"DTSTART:{aware(start).strftime('%Y%m%dT%H%M%SZ')}" in text and "LOCATION:Online" in text
    assert "DESCRIPTION:Bring questions\\; we answer live." in text and text.endswith("END:VCALENDAR\r\n")
    assert (await client.delete(f"{API}/events/{eid}/register", headers=p["h_emp"])).status_code == 200
    assert (await client.get(f"{API}/events/{eid}", headers=p["h_emp"])).json()["registered"] is False


# -------------------------------------------------------------------------------- knowledge base
async def test_knowledge_base_search_private_articles_and_feedback(world, client):
    p = await people(world, client)
    arts = [
        {"title": "Set up the authenticator app", "category": "Sign-in", "keywords": ["mfa", "two-step"],
         "steps": ["Install Microsoft Authenticator.", "Scan the QR code."]},
        {"title": "Connect to the office Wi-Fi", "category": "Network", "steps": ["Choose the staff network."]},
        {"title": "Printer shows offline", "category": "Printing", "body": "Restart the printer and the computer."},
        {"title": "Alpha Legal: open the case system", "category": "Apps", "org_id": p["org"]["id"],
         "steps": ["Use the desktop shortcut."]},
        {"title": "Unpublished draft about printers", "category": "Printing", "published": False},
    ]
    ids = []
    for a in arts:
        r = await client.post(f"{API}/staff/kb", headers=p["h_tech"], json=a)
        assert r.status_code == 201, r.text
        ids.append(r.json()["id"])
    everything = (await client.get(f"{API}/kb", headers=p["h_emp"])).json()
    assert [a["title"] for a in everything] == ["Alpha Legal: open the case system", "Connect to the office Wi-Fi",
                                               "Printer shows offline", "Set up the authenticator app"]
    assert everything[0]["for_org"] is True and everything[1]["for_org"] is False
    assert len((await client.get(f"{API}/kb", headers=p["h_out"])).json()) == 3
    assert (await client.get(f"{API}/kb/{ids[3]}", headers=p["h_out"])).status_code == 404
    assert (await client.get(f"{API}/kb/{ids[4]}", headers=p["h_emp"])).status_code == 404
    found = (await client.get(f"{API}/kb", headers=p["h_emp"], params={"query": "how do I set up MFA?"})).json()
    assert found[0]["title"] == "Set up the authenticator app"
    found = (await client.get(f"{API}/kb", headers=p["h_emp"], params={"query": "printer offline"})).json()
    assert [a["title"] for a in found] == ["Printer shows offline"]
    assert (await client.get(f"{API}/kb", headers=p["h_emp"], params={"query": "zebra"})).json() == []
    by_cat = (await client.get(f"{API}/kb", headers=p["h_emp"], params={"category": "Network"})).json()
    assert [a["title"] for a in by_cat] == ["Connect to the office Wi-Fi"]
    cats = (await client.get(f"{API}/kb/categories", headers=p["h_emp"])).json()["items"]
    assert cats == ["Apps", "Network", "Printing", "Sign-in"]
    assert (await client.post(f"{API}/kb/{ids[0]}/feedback", headers=p["h_emp"], json={"helpful": True})
            ).status_code == 200
    assert (await client.post(f"{API}/kb/{ids[0]}/feedback", headers=p["h_emp"], json={"helpful": False})
            ).status_code == 200
    doc = await world.db.kb_articles.find_one({"id": ids[0]})
    assert doc["helpful_yes"] == 1 and doc["helpful_no"] == 1
    # "Still need help" hands the article over to a request.
    t = await world.ticket(client, p["h_emp"], about_article="Printer shows offline")
    assert t["details"] == {"about_article": "Printer shows offline"}


# ------------------------------------------------------------------------------------- documents
async def test_documents_by_role_with_audited_download(world, client):
    p = await people(world, client)
    hs, org_id = p["h_am"], p["org"]["id"]
    made = {}
    for category, title, min_role in (("reports", "Quarterly review Q3", None), ("policies", "Acceptable use", None),
                                      ("agreements", "Master services agreement", None),
                                      ("policies", "Incident response plan", "executive")):
        up = await client.post(f"{API}/files", headers=hs, params={"org_id": org_id},
                               files={"file": ("doc.pdf", b"%PDF-1.7\n" + title.encode(), "application/pdf")})
        assert up.status_code == 201
        r = await client.post(f"{API}/staff/documents", headers=hs, json={
            "org_id": org_id, "category": category, "title": title, "attachment_id": up.json()["id"],
            "min_role": min_role})
        assert r.status_code == 201, r.text
        made[title] = (r.json()["id"], up.json()["id"])
    # A photo is not a document, and a file of another organization cannot be used.
    pic = await client.post(f"{API}/files", headers=hs, params={"org_id": org_id},
                            files={"file": ("a.png", __import__("tests.conftest").conftest.png_bytes(), "image/png")})
    bad = await client.post(f"{API}/staff/documents", headers=hs, json={
        "org_id": org_id, "category": "reports", "title": "Not a PDF", "attachment_id": pic.json()["id"]})
    assert bad.status_code == 400 and bad.json()["code"] == "bad_attachment"
    wrong_org = await client.post(f"{API}/staff/documents", headers=hs, json={
        "org_id": p["other"]["id"], "category": "reports", "title": "Wrong organization",
        "attachment_id": pic.json()["id"]})
    assert wrong_org.status_code == 400

    assert (await client.get(f"{API}/documents", headers=p["h_emp"])).status_code == 403
    mgr = (await client.get(f"{API}/documents", headers=p["h_mgr"])).json()
    assert sorted(d["title"] for d in mgr) == ["Acceptable use", "Quarterly review Q3"]
    exe = (await client.get(f"{API}/documents", headers=p["h_exec"])).json()
    assert len(exe) == 4 and all(d["url"] == f"/api/v1/documents/{d['id']}/download" for d in exe)
    msa_id, msa_file = made["Master services agreement"]
    assert (await client.get(f"{API}/documents/{msa_id}/download", headers=p["h_mgr"])).status_code == 404
    assert (await client.get(f"{API}/documents/{made['Incident response plan'][0]}/download", headers=p["h_mgr"])
            ).status_code == 404
    # The direct file address does not work for documents: they only leave through the audited download.
    assert (await client.get(f"{API}/files/{msa_file}", headers=p["h_exec"])).status_code == 404
    got = await client.get(f"{API}/documents/{msa_id}/download", headers=p["h_exec"])
    assert got.status_code == 200 and got.content.startswith(b"%PDF-1.7")
    assert got.headers["content-disposition"] == "attachment; filename*=utf-8''Master%20services%20agreement.pdf"
    logged = await world.db.audit_log.find({"action": "document.downloaded"}).to_list(length=10)
    assert len(logged) == 1 and logged[0]["actor_id"] == p["exec"]["id"] and logged[0]["target"] == msa_id
    # Managers and executives were told about reports and policies; agreements go to executives only.
    told_mgr = [n["body"] for n in (await client.get(f"{API}/notifications", headers=p["h_mgr"])).json()["items"]]
    assert sorted(told_mgr) == ["Acceptable use", "Quarterly review Q3"]
    assert (p["exec"]["email"], "A new document was added") in [(m["to"], m["subject"])
                                                               for m in world.svc.mailer.outbox]
    removed = await client.delete(f"{API}/staff/documents/{msa_id}", headers=hs)
    assert removed.status_code == 200
    assert await world.db.attachments.find_one({"id": msa_file}) is None
    assert len((await client.get(f"{API}/documents", headers=p["h_exec"])).json()) == 3


# -------------------------------------------------------------------------------------- overview
async def make_history(world, org, requester, tech):
    """A month with known numbers: 4 requests, first replies after 4, 9, 30 minutes, ratings 5 and 4."""
    from app.util import month_range
    y, m = (now().year, now().month)
    start, _ = month_range(y, m, org["time_zone"])
    base = min(start + timedelta(hours=10), now() - timedelta(minutes=45))   # works on the 1st of a month too
    rows = [(0, 4, "closed", 5, "email"), (1, 9, "closed", 4, "email"), (2, 30, "resolved", None, "network"),
            (3, None, "received", None, "printer")]
    for i, reply, status, score, category in rows:
        created = base + timedelta(minutes=i)
        t = {"id": new_id(), "number": 5000 + i, "org_id": org["id"], "location_id": org["locations"][0]["id"],
             "requester_id": requester["id"], "category": category, "subject": f"History {i}", "description": "",
             "urgent": False, "priority": "normal", "status": status, "assignee_id": tech["id"] if reply else None,
             "attachment_ids": [], "source": "app", "created_at": created, "updated_at": created,
             "first_response_at": created + timedelta(minutes=reply) if reply else None,
             "resolved_at": created + timedelta(minutes=40) if status in ("closed", "resolved") else None,
             "closed_at": created + timedelta(minutes=41) if status == "closed" else None,
             "csat": {"score": score, "comment": None, "at": created + timedelta(minutes=42)} if score else None,
             "approval_id": None, "approval_status": None}
        await world.db.tickets.insert_one(t)
    return y, m


async def test_overview_numbers_come_from_the_requests(world, client):
    p = await people(world, client)
    y, m = await make_history(world, p["org"], p["emp"], p["tech"])
    month = f"{y:04d}-{m:02d}"
    d = (await client.get(f"{API}/dashboard", headers=p["h_mgr"], params={"month": month})).json()
    assert d["resolved"] == 3 and d["median_first_reply_minutes"] == 9.0
    assert d["average_rating"] == 4.5 and d["ratings"] == 2 and d["open_now"] == 1
    assert sum(w["count"] for w in d["month_weeks"]) == 4 and len(d["weeks"]) == 8
    assert d["by_category"][0] == {"category": "email", "label": "Email", "count": 2}
    assert d["is_demo"] is False and d["month_label"].endswith(str(y))
    # A request that waits for the client's own approval is not "open" yet.
    await client.post(f"{API}/approvals/requests", headers=p["h_emp"], json={"type": "software", "title": "Visio"})
    again = (await client.get(f"{API}/dashboard", headers=p["h_mgr"], params={"month": month})).json()
    assert again["open_now"] == 1
    # Another organization sees its own (empty) numbers.
    other_mgr = await world.login(await world.user(p["other"], "manager"))
    empty = (await client.get(f"{API}/dashboard", headers=other_mgr, params={"month": month})).json()
    assert empty["resolved"] == 0 and empty["median_first_reply_minutes"] is None and empty["average_rating"] is None
    assert (await client.get(f"{API}/dashboard", headers=p["h_mgr"], params={"month": "2026-13"})).status_code == 400
    months = (await client.get(f"{API}/dashboard/months", headers=p["h_mgr"])).json()
    assert months["items"][0] == month and months["default"] in months["items"] + [months["default"]]


async def test_manager_of_one_office_sees_that_office_in_the_overview(world, client):
    org = await world.org()
    second = org["locations"][1]["id"]
    requester, tech = await world.user(org), await world.staff("technician")
    y, m = await make_history(world, org, requester, tech)
    await world.db.tickets.update_one({"number": 5003}, {"$set": {"location_id": second}})
    limited = await world.login(await world.user(org, "manager", scope="locations", location_ids=[second]))
    d = (await client.get(f"{API}/dashboard", headers=limited, params={"month": f"{y:04d}-{m:02d}"})).json()
    assert d["resolved"] == 0 and d["open_now"] == 1 and sum(w["count"] for w in d["month_weeks"]) == 1


async def test_monthly_report_pdf_uses_the_same_numbers(world, client):
    p = await people(world, client)
    y, m = await make_history(world, p["org"], p["emp"], p["tech"])
    data = await dashboard.compute(world.svc, p["org"], y, m)
    html = dashboard.report_html(p["org"], data)
    assert "Intrinsic Technology Group" in html and "Monthly service report" in html and "Alpha Legal" in html
    assert '<div class="num">3</div><div class="lab">requests resolved</div>' in html
    assert '<div class="num">9 min</div>' in html and '<div class="num">4.5 / 5</div>' in html
    assert "Sample data" not in html
    assert "Sample data" in dashboard.report_html({**p["org"], "is_demo": True}, {**data, "is_demo": True})
    r = await client.get(f"{API}/dashboard/report.pdf", headers=p["h_mgr"], params={"month": f"{y:04d}-{m:02d}"})
    assert r.status_code == 200 and r.content[:5] == b"%PDF-" and len(r.content) > 3000
    assert r.headers["content-type"] == "application/pdf"
    assert f'monthly-service-report-{y:04d}-{m:02d}.pdf' in r.headers["content-disposition"]
    assert (await client.get(f"{API}/dashboard/report.pdf", headers=p["h_emp"])).status_code == 403
    assert await world.db.audit_log.count_documents({"action": "document.downloaded"}) == 1


async def test_report_of_a_finished_month_is_kept_in_documents_and_announced_once(world, client):
    p = await people(world, client)
    prev = (now().replace(day=1) - timedelta(days=1))
    doc = await dashboard.store_report(world.svc, p["org"], prev.year, prev.month)
    again = await dashboard.store_report(world.svc, p["org"], prev.year, prev.month)
    assert doc["id"] == again["id"] and doc["title"].startswith("Monthly service report, ")
    assert await world.db.documents.count_documents({"kind": "monthly_report"}) == 1
    listed = (await client.get(f"{API}/documents?category=reports", headers=p["h_mgr"])).json()
    assert [d["id"] for d in listed] == [doc["id"]] and listed[0]["mime"] == "application/pdf"
    got = await client.get(listed[0]["url"], headers=p["h_mgr"])
    assert got.status_code == 200 and got.content[:5] == b"%PDF-"
    emails = [(m["to"], m["subject"]) for m in world.svc.mailer.outbox]
    assert (p["mgr"]["email"], "Your monthly service report is ready") in emails
    assert (p["exec"]["email"], "Your monthly service report is ready") in emails
    assert all(to != p["emp"]["email"] for to, _ in emails)
    assert [m["body"] for m in world.svc.pusher.sent] == ["Your monthly service report is ready."] * 2


# ---------------------------------------------------------------------------- new services, visits
async def test_service_request_goes_to_the_account_manager(world, client):
    p = await people(world, client)
    await world.db.organizations.update_one({"id": p["org"]["id"]}, {"$set": {"account_manager_id": p["am"]["id"]}})
    item = await client.post(f"{API}/staff/catalog", headers=p["h_am"], json={
        "title": "Move to Microsoft 365", "description": "Email and files in the cloud.", "order": 1,
        "form_fields": [{"key": "people", "label": "How many people?", "type": "number", "required": True},
                        {"key": "when", "label": "When do you want to start?"}]})
    assert item.status_code == 201
    hidden = await client.post(f"{API}/staff/catalog", headers=p["h_am"], json={"title": "Retired service",
                                                                                 "active": False})
    catalog = (await client.get(f"{API}/catalog", headers=p["h_mgr"])).json()
    assert [c["title"] for c in catalog] == ["Move to Microsoft 365"] and len(catalog[0]["form_fields"]) == 2
    r = await client.post(f"{API}/catalog/{item.json()['id']}/request", headers=p["h_mgr"], json={
        "answers": {"people": "25", "when": "In March", "unknown_field": "ignored"}, "notes": "We have two offices."})
    assert r.status_code == 201
    t = r.json()
    assert t["subject"] == "Move to Microsoft 365" and t["category"] == "service_request"
    assert t["description"] == "How many people?: 25\nWhen do you want to start?: In March\nNotes: We have two offices."
    assert t["status"] == "assigned" and t["assignee"]["id"] == p["am"]["id"]
    assert (await client.post(f"{API}/catalog/{hidden.json()['id']}/request", headers=p["h_mgr"], json={})
            ).status_code == 404
    call = await client.post(f"{API}/catalog/book-call", headers=p["h_exec"],
                             json={"preferred_times": "Tuesday or Thursday afternoon", "topic": "Next year's budget"})
    assert call.status_code == 201 and call.json()["subject"] == "Call with your account manager"
    assert "Topic: Next year's budget" in call.json()["description"]
    am_inbox = [n["title"] for n in (await client.get(f"{API}/notifications", headers=p["h_am"])).json()["items"]]
    assert am_inbox == ["New request", "New request"]
    assert (await client.get(f"{API}/notifications", headers=p["h_tech"])).json()["items"] == []


async def test_book_a_visit(world, client):
    p = await people(world, client)
    r = await client.post(f"{API}/visits", headers=p["h_emp"], json={
        "preferred_date": "2027-02-11", "time_window": "Morning, 9 AM to 12 PM", "notes": "Conference room screen"})
    assert r.status_code == 201 and r.json()["category"] == "visit"
    assert r.json()["subject"] == "On-site visit on Feb 11, 2027" and r.json()["category_label"] == "On-site visit"
    await world.db.organizations.update_one({"id": p["org"]["id"]}, {"$set": {"features.book_visit": False}})
    off = await client.post(f"{API}/visits", headers=p["h_emp"], json={"preferred_date": "2027-02-11",
                                                                       "time_window": "Morning"})
    assert off.status_code == 404


# ------------------------------------------------------------------------------- security centre
async def test_report_a_suspicious_email(world, client):
    p = await people(world, client)
    r = await client.post(f"{API}/security-reports", headers=p["h_emp"], json={
        "sender": "billing@micros0ft-support.example", "subject": "Your mailbox is full", "clicked_link": True})
    assert r.status_code == 201
    body = r.json()
    assert body["message"] == "Good catch. Do not reply or open attachments. We will tell you what we find."
    assert body["urgent"] is False and body["call_now"] is False and body["call_message"] is None
    t = body["ticket"]
    assert t["category"] == "security" and t["subject"] == "Suspicious email: Your mailbox is full"
    assert "Clicked a link: Yes" in t["description"] and "Entered a password: No" in t["description"]
    staff_inbox = (await client.get(f"{API}/notifications", headers=p["h_tech"])).json()["items"]
    assert staff_inbox[0]["title"] == "Suspicious email reported"
    assert (p["tech"]["email"], f"Suspicious email reported: #{t['number']}") in [
        (m["to"], m["subject"]) for m in world.svc.mailer.outbox]            # security reports always email staff
    assert (await client.get(f"{API}/staff/queue/counts", headers=p["h_tech"])).json()["security"] == 1
    worst = (await client.post(f"{API}/security-reports", headers=p["h_emp"], json={
        "subject": "Reset your password", "clicked_link": True, "entered_password": True})).json()
    assert worst["urgent"] is True and worst["call_now"] is True and worst["ticket"]["urgent"] is True
    assert worst["call_message"].startswith("You entered your password. Please call the service desk now")
    queue = (await client.get(f"{API}/staff/queue?category=security", headers=p["h_tech"])).json()["items"]
    assert [q["urgent"] for q in queue] == [True, False]


async def test_caller_identity_check(world, client):
    p = await people(world, client)
    t = await world.ticket(client, p["h_emp"])
    # The identity check is an optional feature: off until an administrator switches it on.
    off_first = await client.post(f"{API}/staff/users/{p['emp']['id']}/verify-identity", headers=p["h_tech"])
    assert off_first.status_code == 409 and off_first.json()["code"] == "feature_off"
    on = await client.patch(f"{API}/staff/orgs/{p['org']['id']}/features", headers=p["h_admin"],
                            json={"caller_verification": True})
    assert on.status_code == 200
    world.svc.pusher.sent.clear()
    started = await client.post(f"{API}/staff/users/{p['emp']['id']}/verify-identity", headers=p["h_tech"],
                                params={"ticket_id": t["id"]})
    assert started.status_code == 200 and started.json()["status"] == "waiting"
    vid = started.json()["id"]
    assert world.svc.pusher.sent[-1]["body"] == "The service desk asks you to confirm it is you. Open the app."
    assert world.svc.pusher.sent[-1]["priority"] == "high"
    home = (await client.get(f"{API}/me/home", headers=p["h_emp"])).json()
    assert [v["id"] for v in home["verifications"]] == [vid]
    assert home["verifications"][0]["ticket_number"] == t["number"]
    # Nobody else can answer for this person.
    for headers in (p["h_mgr"], p["h_out"]):
        assert (await client.post(f"{API}/verifications/{vid}/answer", headers=headers, json={"confirm": True})
                ).status_code == 409
    yes = await client.post(f"{API}/verifications/{vid}/answer", headers=p["h_emp"], json={"confirm": True})
    assert yes.status_code == 200 and yes.json()["status"] == "confirmed"
    seen = (await client.get(f"{API}/staff/verifications/{vid}", headers=p["h_tech"])).json()
    assert seen["status"] == "confirmed" and seen["responded_at"] and seen["device"] == "Test phone"
    assert (await client.post(f"{API}/verifications/{vid}/answer", headers=p["h_emp"], json={"confirm": False})
            ).status_code == 409                                             # one answer only
    # "This is not me", and a check that ran out of time.
    second = (await client.post(f"{API}/staff/users/{p['emp']['id']}/verify-identity", headers=p["h_tech"])).json()
    no = await client.post(f"{API}/verifications/{second['id']}/answer", headers=p["h_emp"], json={"confirm": False})
    assert no.json()["status"] == "denied"
    third = (await client.post(f"{API}/staff/users/{p['emp']['id']}/verify-identity", headers=p["h_tech"])).json()
    await world.db.verifications.update_one({"id": third["id"]},
                                            {"$set": {"expires_at": now() - timedelta(seconds=1)}})
    expired = await client.get(f"{API}/staff/verifications/{third['id']}", headers=p["h_tech"])
    assert expired.json()["status"] == "expired"
    assert (await client.post(f"{API}/verifications/{third['id']}/answer", headers=p["h_emp"], json={"confirm": True})
            ).status_code == 409
    assert (await client.get(f"{API}/verifications", headers=p["h_emp"])).json()["items"] == []
    actions = [a["action"] for a in await world.db.audit_log.find({"action": {"$regex": "^identity"}}).to_list(20)]
    assert actions.count("identity.check_requested") == 3 and actions.count("identity.check_answered") == 2
    # Staff cannot check a staff member, and the feature can be switched off per organization.
    assert (await client.post(f"{API}/staff/users/{p['am']['id']}/verify-identity", headers=p["h_tech"])
            ).status_code == 404
    await world.db.organizations.update_one({"id": p["org"]["id"]}, {"$set": {"features.caller_verification": False}})
    off = await client.post(f"{API}/staff/users/{p['emp']['id']}/verify-identity", headers=p["h_tech"])
    assert off.status_code == 409 and off.json()["code"] == "feature_off"


# ------------------------------------------------------------------------------------------ home
async def test_home_brings_together_what_needs_attention(world, client):
    p = await people(world, client)
    mine = await world.ticket(client, p["h_mgr"])
    asked = (await client.post(f"{API}/approvals/requests", headers=p["h_emp"],
                               json={"type": "hardware", "title": "Docking station"})).json()
    await client.post(f"{API}/staff/notices", headers=p["h_am"], json={
        "title": "Old notice", "published": True, "ends_at": iso(now() - timedelta(hours=1))})
    await client.post(f"{API}/staff/notices", headers=p["h_am"], json={"title": "Current notice", "published": True})
    home = (await client.get(f"{API}/me/home", headers=p["h_mgr"])).json()
    # "My requests" are the manager's own; what waits for a yes or no is listed once, as an approval with its number.
    assert [t["id"] for t in home["open_requests"]] == [mine["id"]] and home["open_count"] == 1
    assert [a["title"] for a in home["approvals_waiting"]] == ["Docking station"]
    assert home["approvals_waiting"][0]["ticket_id"] == asked["id"]
    assert home["approvals_waiting"][0]["ticket_number"] == asked["number"]
    assert home["approvals_waiting"][0]["can_decide"] is True
    assert home["notice"]["title"] == "Current notice" and home["advisory"] is None and home["security"] is None
    me = (await client.get(f"{API}/me", headers=p["h_mgr"])).json()
    assert me["approvals_waiting"] == 1 and me["company_name"] == "Intrinsic Technology Group"
    assert me["org"]["name"] == "Alpha Legal" and "approval.decide" in me["caps"] and me["demo_mode"] is False
    emp_home = (await client.get(f"{API}/me/home", headers=p["h_emp"])).json()
    assert emp_home["approvals_waiting"] == [] and [t["id"] for t in emp_home["open_requests"]] == [asked["id"]]
    arts = (await client.get(f"{API}/articles", headers=p["h_emp"])).json()
    assert arts["items"][0]["title"] == "Managed IT vs. Co-Managed IT"
    assert all(a["title"] != "Draft article" for a in arts["items"])
    assert arts["items"][0]["url"].startswith("https://intrinsicamerica.com/blog/")
    assert (await client.get(f"{API}/org", headers=p["h_emp"])).json()["locations"][0]["name"] == "Main office"


# ------------------------------------------------------------------------ next-release features
NEXT = ["/security-status", "/assets", "/invoices", "/lessons", "/lessons/progress", "/roadmap"]


@pytest.mark.parametrize("path", NEXT)
async def test_next_release_features_are_hidden_until_switched_on(world, client, path):
    org = await world.org()
    h = await world.login(await world.user(org, "executive"))
    assert (await client.get(API + path, headers=h)).status_code == 404
    assert (await client.post(f"{API}/assistant/ask", headers=h, json={"question": "How do I print?"})
            ).status_code == 404
    me = (await client.get(f"{API}/me", headers=h)).json()
    assert all(me["org"]["features"][f] is False for f in
               ("security_score", "backup_status", "lessons", "assets", "roadmap", "invoices", "assistant"))


async def test_next_release_features_when_switched_on(world, client):
    p = await people(world, client)
    org_id = p["org"]["id"]
    on = await client.patch(f"{API}/staff/orgs/{org_id}/features", headers=p["h_admin"], json={
        "assets": True, "roadmap": True, "lessons": True, "assistant": True, "invoices": True,
        "security_score": True})
    assert on.status_code == 200 and on.json()["features"]["assets"] is True
    assert (await client.patch(f"{API}/staff/orgs/{org_id}/features", headers=p["h_admin"], json={"nope": True})
            ).status_code == 400
    logged = await world.db.audit_log.find_one({"action": "feature.changed"})
    assert logged["detail"]["assets"] is True and logged["org_id"] == org_id

    # Devices and licenses typed in by staff.
    soon = iso(now() + timedelta(days=60))
    for label, extra in (("LT-0001", {"warranty_end": iso(now() + timedelta(days=700)),
                                      "assigned_user_id": p["emp"]["id"]}),
                         ("LT-0002", {"warranty_end": iso(now() - timedelta(days=10))}),
                         ("SRV-01", {"kind": "server", "support_end": iso(now() + timedelta(days=30))})):
        r = await client.post(f"{API}/staff/orgs/{org_id}/assets", headers=p["h_am"],
                              json={"label": label, "os": "Windows 11", **extra})
        assert r.status_code == 201, r.text
    lic = await client.post(f"{API}/staff/orgs/{org_id}/licenses", headers=p["h_am"], json={
        "name": "Microsoft 365 Business Premium", "seats": 25, "in_use": 23, "renews_at": soon})
    assert lic.status_code == 201
    assets = (await client.get(f"{API}/assets", headers=p["h_mgr"])).json()
    assert assets["total"] == 3 and assets["counts"] == {"healthy": 1, "replace_soon": 1, "act_now": 1}
    assert assets["items"][0]["label"] == "LT-0001" and assets["items"][0]["assigned_to"] == p["emp"]["name"]
    assert [(i["health_label"], i["reason"]) for i in assets["items"][1:]] == [
        ("Replace soon", "Warranty has ended"), ("Act now", assets["items"][2]["reason"])]
    assert assets["items"][2]["reason"].startswith("Support ends ")
    assert assets["licenses"][0]["name"] == "Microsoft 365 Business Premium" and assets["is_demo"] is False
    found = (await client.get(f"{API}/assets?q=srv", headers=p["h_mgr"])).json()["items"]
    assert [i["label"] for i in found] == ["SRV-01"]
    assert (await client.get(f"{API}/assets", headers=p["h_emp"])).status_code == 403
    assert [d["label"] for d in (await client.get(f"{API}/tickets/devices", headers=p["h_emp"])).json()["items"]] \
        == ["LT-0001"]

    # Roadmap and budget, for executives.
    for quarter, title, cost in (("2027-Q1", "Replace the firewall", 4200.0), ("2027-Q1", "New laptops", 9800.0),
                                 ("2027-Q2", "Move the file server", 6500.0)):
        r = await client.post(f"{API}/staff/orgs/{org_id}/roadmap", headers=p["h_am"],
                              json={"quarter": quarter, "title": title, "estimated_cost": cost})
        assert r.status_code == 201
    road = (await client.get(f"{API}/roadmap", headers=p["h_exec"])).json()
    assert [(q["quarter"], q["total"]) for q in road["quarters"]] == [("2027-Q1", 14000.0), ("2027-Q2", 6500.0)]
    assert (await client.get(f"{API}/roadmap", headers=p["h_mgr"])).status_code == 403
    bad = await client.post(f"{API}/staff/orgs/{org_id}/roadmap", headers=p["h_am"],
                            json={"quarter": "Q1 2027", "title": "Wrong format"})
    assert bad.status_code == 422

    # Lessons.
    lesson = await client.post(f"{API}/staff/lessons", headers=p["h_am"], json={
        "title": "Spot a fake sign-in page", "minutes": 3, "steps": ["Look at the address."], "published": True})
    assert lesson.status_code == 201
    lid = lesson.json()["id"]
    mine = (await client.get(f"{API}/lessons", headers=p["h_emp"])).json()
    assert mine["due"] == 1 and mine["items"][0]["completed_at"] is None
    assert (await client.post(f"{API}/lessons/{lid}/complete", headers=p["h_emp"])).status_code == 200
    assert (await client.get(f"{API}/lessons", headers=p["h_emp"])).json()["due"] == 0
    progress = (await client.get(f"{API}/lessons/progress", headers=p["h_mgr"])).json()["items"]
    assert progress == [{"id": lid, "title": "Spot a fake sign-in page", "due_at": None, "completed": 1, "people": 3}]
    assert (await client.get(f"{API}/lessons/progress", headers=p["h_emp"])).status_code == 403

    # Instant answers: search of the knowledge base, never a made-up answer.
    await client.post(f"{API}/staff/kb", headers=p["h_tech"], json={
        "title": "Connect to the VPN", "category": "Network", "keywords": ["vpn", "remote"],
        "steps": ["Open the VPN app.", "Sign in with your work account."]})
    a = (await client.post(f"{API}/assistant/ask", headers=p["h_emp"], json={"question": "How do I connect to the VPN?"}
                           )).json()
    assert a["answer"]["title"] == "Connect to the VPN" and a["answer"]["steps"][0] == "Open the VPN app."
    assert (await client.post(f"{API}/assistant/{a['conversation_id']}/feedback", headers=p["h_emp"],
                              json={"solved": True})).status_code == 200
    none = (await client.post(f"{API}/assistant/ask", headers=p["h_emp"], json={"question": "What is the weather?"})
            ).json()
    assert none["answer"] is None and none["related"] == []

    # Invoices and the security score need a connected provider. Without one there is nothing
    # to show, so the page stays hidden instead of showing made-up numbers.
    assert (await client.get(f"{API}/invoices", headers=p["h_exec"])).status_code == 404
    assert (await client.get(f"{API}/security-status", headers=p["h_exec"])).status_code == 404
    assert (await client.get(f"{API}/me/home", headers=p["h_exec"])).json()["security"] is None


# ---------------------------------------------------------------------------------- manager's users
async def test_manager_adds_changes_and_removes_users(world, client):
    org = await world.org(allowed_email_domains=["alphalegal.test"])
    manager, executive = await world.user(org, "manager"), await world.user(org, "executive")
    hm, hx = await world.login(manager), await world.login(executive)
    world.svc.mailer.outbox.clear()
    bad_domain = await client.post(f"{API}/users", headers=hm, json={"email": "new@gmail.test", "name": "New Person"})
    assert bad_domain.status_code == 400 and bad_domain.json()["code"] == "email_domain_not_allowed"
    r = await client.post(f"{API}/users", headers=hm, json={"email": "Jordan.Lee@AlphaLegal.test", "name": "Jordan Lee",
                                                            "job_title": "Paralegal"})
    assert r.status_code == 201
    new = r.json()
    assert new["email"] == "jordan.lee@alphalegal.test" and new["status"] == "invited" and new["role"] == "employee"
    invitation = world.svc.mailer.outbox[-1]
    assert invitation["to"] == "jordan.lee@alphalegal.test"
    assert invitation["subject"] == "Your Intrinsic Technology Group client app account"
    assert "password" in invitation["text"] and "/sign-in" in invitation["text"]
    dup = await client.post(f"{API}/users", headers=hm, json={"email": "jordan.lee@alphalegal.test", "name": "Again"})
    assert dup.status_code == 409 and dup.json()["code"] == "email_in_use"
    assert (await client.post(f"{API}/users/{new['id']}/resend-invitation", headers=hm)).status_code == 200
    # A manager cannot create or change an executive; an executive can.
    no = await client.post(f"{API}/users", headers=hm, json={"email": "ceo@alphalegal.test", "name": "The Boss",
                                                             "role": "executive"})
    assert no.status_code == 403
    renamed = await client.patch(f"{API}/users/{executive['id']}", headers=hm, json={"name": "Renamed"})
    assert renamed.status_code == 403
    promoted = await client.patch(f"{API}/users/{new['id']}", headers=hx, json={"role": "manager"})
    assert promoted.status_code == 200 and promoted.json()["role"] == "manager"
    assert await world.db.audit_log.count_documents({"action": "user.role_changed"}) == 1
    # Nobody removes themselves or the last executive.
    assert (await client.patch(f"{API}/users/{executive['id']}", headers=hx, json={"role": "manager"})
            ).json()["code"] == "own_role"
    assert (await client.delete(f"{API}/users/{manager['id']}", headers=hm)).json()["code"] == "own_account"
    second_exec = await world.user(org, "executive")
    assert (await client.delete(f"{API}/users/{second_exec['id']}", headers=hx)).status_code == 200
    am = await world.login(await world.staff("account_manager"))
    last = await client.post(f"{API}/staff/users/{executive['id']}/disable", headers=am)
    assert last.status_code == 400 and last.json()["code"] == "last_executive"
    assert (await client.delete(f"{API}/staff/users/{executive['id']}", headers=am)).json()["code"] == "last_executive"
    assert (await client.patch(f"{API}/staff/users/{executive['id']}", headers=am, json={"role": "manager"})
            ).json()["code"] == "last_executive"
    # Disable signs the person out at once; enable brings them back.
    target = await world.user(org)
    ht = await world.login(target)
    assert (await client.get(f"{API}/me", headers=ht)).status_code == 200
    off = await client.post(f"{API}/users/{target['id']}/disable", headers=hm)
    assert off.json()["status"] == "disabled"
    assert (await client.get(f"{API}/me", headers=ht)).status_code == 401
    assert (await client.post(f"{API}/users/{target['id']}/enable", headers=hm)).json()["status"] == "active"
    # Removing keeps old requests readable but erases the person.
    hto = await world.login(target)
    t = await world.ticket(client, hto)
    assert (await client.delete(f"{API}/users/{target['id']}", headers=hm)).status_code == 200
    gone = await world.db.users.find_one({"id": target["id"]})
    assert gone["name"] == "Former user" and gone["email"].endswith("@removed.invalid") and gone["deleted_at"]
    assert (await client.get(f"{API}/tickets/{t['id']}", headers=hm)).json()["requester"]["name"] == "Former user"
    assert target["id"] not in [u["id"] for u in (await client.get(f"{API}/users", headers=hm)).json()]
    assert (await client.get(f"{API}/users/{target['id']}", headers=hm)).status_code in (404, 405)


async def test_lost_phone_reset_and_own_profile(world, client):
    import pyotp
    org = await world.org()
    manager = await world.user(org, "manager")
    user = await world.user(org, totp={"enabled": True, "secret_encrypted": world.svc.crypto.encrypt(
        pyotp.random_base32()), "last_counter": 0})
    hm, hu = await world.login(manager), await world.login(user)
    assert (await client.get(f"{API}/me", headers=hu)).json()["user"]["second_factor"] is True
    assert (await client.post(f"{API}/users/{user['id']}/reset-second-factor", headers=hm)).status_code == 200
    assert (await client.get(f"{API}/me", headers=hu)).status_code == 401          # signed out everywhere
    assert (await world.db.users.find_one({"id": user["id"]}))["totp"] == {"enabled": False}
    # Own profile: name, phone and the notification switches. The role cannot be changed here.
    h = await world.login(user)
    r = await client.patch(f"{API}/me", headers=h, json={"name": "  Alex   Rivera ", "phone": "212-555-0188",
                                                         "role": "executive",
                                                         "notification_prefs": {"events": False, "made_up": True}})
    body = r.json()
    assert body["user"]["name"] == "Alex Rivera" and body["user"]["role"] == "employee"
    assert body["notification_prefs"]["events"] is False and "made_up" not in body["notification_prefs"]
    # Push token: saved per device, removed at sign-out.
    token = await world.push_token(user, h, client)
    assert (await world.db.push_tokens.find_one({"expo_token": token}))["user_id"] == user["id"]
    assert (await client.post(f"{API}/me/push-token", headers=h, json={"token": "not-a-token", "platform": "ios"})
            ).status_code == 422
    assert (await client.post(f"{API}/auth/sign-out", headers=h)).status_code == 200
    assert await world.db.push_tokens.count_documents({}) == 0
    assert (await client.get(f"{API}/me", headers=h)).status_code == 401


async def test_account_deletion_can_be_started_in_the_app_and_is_carried_out_by_staff(world, client):
    org = await world.org()
    user, admin = await world.user(org, name="Riley Stone"), await world.staff("administrator")
    h, ha = await world.login(user), await world.login(admin)
    t = await world.ticket(client, h)
    # Things that belong to the person alone: a notification, a question, a lesson they finished.
    await world.db.notifications.insert_one({"id": "n-riley", "user_id": user["id"], "type": "ticket.updated",
                                             "title": "Update", "body": "", "link": "/", "read_at": None,
                                             "created_at": now()})
    await world.db.ai_conversations.insert_one({"id": "q-riley", "org_id": org["id"], "user_id": user["id"],
                                                "question": "How do I reset my password?", "created_at": now()})
    await world.db.lesson_progress.insert_one({"lesson_id": "l1", "user_id": user["id"], "completed_at": now()})
    world.svc.mailer.outbox.clear()
    r = await client.post(f"{API}/me/deletion-request", headers=h)
    assert r.status_code == 200 and "Intrinsic Technology Group will delete your account" in r.json()["detail"]
    assert (await client.post(f"{API}/me/deletion-request", headers=h)).status_code == 409
    assert (await client.get(f"{API}/me", headers=h)).json()["user"]["deletion_requested"] is True
    waiting = (await client.get(f"{API}/staff/users?deletion=true", headers=ha)).json()
    assert [u["id"] for u in waiting] == [user["id"]]
    assert (await client.get(f"{API}/notifications", headers=ha)).json()["items"][0]["title"] == \
        "Account deletion requested"
    done = await client.delete(f"{API}/staff/users/{user['id']}?reason=deletion_request", headers=ha)
    assert done.status_code == 200
    assert (await client.get(f"{API}/me", headers=h)).status_code == 401
    assert world.svc.mailer.outbox[-1]["to"] == user["email"]
    assert world.svc.mailer.outbox[-1]["subject"] == "Your account was deleted"
    stored = await world.db.users.find_one({"id": user["id"]})
    assert stored["name"] == "Former user" and "riley" not in stored["email"]
    assert (await world.db.deletion_requests.find_one({"user_id": user["id"]}))["status"] == "done"
    assert await world.db.audit_log.count_documents({"action": "account.deleted"}) == 1
    for name in ("notifications", "ai_conversations", "lesson_progress", "push_tokens"):
        assert await world.db[name].count_documents({"user_id": user["id"]}) == 0, name
    assert (await client.get(f"{API}/tickets/{t['id']}", headers=ha)).json()["requester"]["name"] == "Former user"


async def test_office_switcher_narrows_requests_and_overview(world, client):
    org = await world.org()
    main, second = org["locations"][0]["id"], org["locations"][1]["id"]
    whole = await world.login(await world.user(org, "manager"))
    limited = await world.login(await world.user(org, "manager", scope="locations", location_ids=[main]))
    here = await world.ticket(client, await world.login(await world.user(org, location_ids=[main])))
    there = await world.ticket(client, await world.login(await world.user(org, location_ids=[second])))
    both = (await client.get(f"{API}/tickets", headers=whole)).json()["items"]
    assert {t["id"] for t in both} == {here["id"], there["id"]}
    one = (await client.get(f"{API}/tickets", headers=whole, params={"location_id": second})).json()["items"]
    assert [t["id"] for t in one] == [there["id"]]
    # The switcher can only narrow: a manager of one office never sees another office through it.
    assert (await client.get(f"{API}/tickets", headers=limited, params={"location_id": second})).json()["items"] == []
    d = (await client.get(f"{API}/dashboard", headers=whole, params={"location_id": second})).json()
    assert d["open_now"] == 1
    assert (await client.get(f"{API}/dashboard", headers=whole)).json()["open_now"] == 2
    assert (await client.get(f"{API}/dashboard", headers=limited, params={"location_id": second})).status_code == 403
    assert (await client.get(f"{API}/dashboard", headers=limited, params={"location_id": main})).json()["open_now"] == 1
