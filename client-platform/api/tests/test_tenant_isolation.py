"""Tenant isolation (rule 5 of the build brief): a user can only ever read or change data of
their own organization. For every data endpoint that takes an id, a user of organization A
gets 404 for a record of organization B. List endpoints never contain another organization's data.
"""
import pytest_asyncio

from app.permissions import DEFAULT_FEATURES
from app.util import new_id, now
from tests.conftest import png_bytes

API = "/api/v1"
ALL_ON = {**DEFAULT_FEATURES, **{k: True for k in DEFAULT_FEATURES}}


@pytest_asyncio.fixture
async def two_orgs(world, client):
    """Organization A (the caller, an executive with every right) and organization B (the target)."""
    w = world
    a = await w.org("Alpha Legal", features=ALL_ON, is_demo=True)
    b = await w.org("Beta Health", features=ALL_ON, is_demo=True)
    a_exec = await w.user(a, "executive")
    b_exec = await w.user(b, "executive")
    b_emp = await w.user(b, "employee")
    ha, hb, hb_emp = await w.login(a_exec), await w.login(b_exec), await w.login(b_emp)
    upload = await client.post(f"{API}/files", files={"file": ("shot.png", png_bytes(), "image/png")}, headers=hb_emp)
    assert upload.status_code == 201, upload.text
    file_id = upload.json()["id"]
    ticket = await w.ticket(client, hb_emp, attachment_ids=[file_id])
    msg = await client.post(f"{API}/tickets/{ticket['id']}/messages", json={"text": "Any news?"}, headers=hb_emp)
    assert msg.status_code == 201
    t = now()
    aud_b = {"all": False, "org_ids": [b["id"]], "location_ids": []}
    base = {"published": True, "publish_at": t, "notified_at": t, "audience": aud_b, "created_at": t, "updated_at": t}
    ids = {k: new_id() for k in ("approval", "notice", "advisory", "event", "kb", "doc", "doc_att", "invoice",
                                 "inv_att", "lesson", "verification", "convo", "asset")}
    await w.db.approvals.insert_one({
        "id": ids["approval"], "org_id": b["id"], "type": "software", "title": "PDF editor", "summary": "",
        "payload": {}, "requested_by": b_emp["id"], "approver_ids": [b_exec["id"]], "status": "waiting",
        "decided_by": None, "decided_at": None, "comment": None, "ticket_id": None, "created_at": t, "updated_at": t})
    await w.db.notices.insert_one({"id": ids["notice"], "title": "Beta only notice", "body": "", "kind": "general",
                                   "starts_at": None, "ends_at": None, **base})
    await w.db.advisories.insert_one({"id": ids["advisory"], "title": "Beta only advisory", "summary": "",
                                      "body": "", "severity": "info", **base})
    await w.db.events.insert_one({"id": ids["event"], "title": "Beta only event", "kind": "webinar",
                                  "starts_at": t.replace(year=t.year + 1), "description": "", **base})
    await w.db.kb_articles.insert_one({"id": ids["kb"], "org_id": b["id"], "title": "Beta VPN set-up",
                                       "category": "Network", "steps": ["Step"], "keywords": [], "published": True})
    for att, parent in ((ids["doc_att"], ids["doc"]), (ids["inv_att"], ids["invoice"])):
        key = f"{b['id']}/{att}.pdf"
        await w.svc.storage.put(key, b"%PDF-1.4 secret")
        await w.db.attachments.insert_one({"id": att, "org_id": b["id"], "owner_id": None, "kind": "file",
                                           "mime": "application/pdf", "size": 15, "storage_path": key,
                                           "ticket_id": None, "document_id": parent, "created_at": t})
    await w.db.documents.insert_one({"id": ids["doc"], "org_id": b["id"], "category": "reports", "title": "Beta report",
                                     "attachment_id": ids["doc_att"], "min_role": None, "created_at": t})
    await w.db.invoices.insert_one({"id": ids["invoice"], "org_id": b["id"], "number": 77, "status": "due",
                                    "issued_at": t, "attachment_id": ids["inv_att"]})
    await w.db.lessons.insert_one({"id": ids["lesson"], "title": "Beta lesson", "published": True, "audience": aud_b,
                                   "due_at": t, "created_at": t})
    await w.db.verifications.insert_one({"id": ids["verification"], "user_id": b_emp["id"], "org_id": b["id"],
                                         "requested_by": new_id(), "status": "waiting",
                                         "expires_at": t.replace(year=t.year + 1), "created_at": t})
    await w.db.ai_conversations.insert_one({"id": ids["convo"], "org_id": b["id"], "user_id": b_emp["id"],
                                            "question": "vpn", "created_at": t})
    await w.db.assets.insert_one({"id": ids["asset"], "org_id": b["id"], "label": "BETA-LT-001",
                                  "assigned_user_id": b_emp["id"], "created_at": t})
    await w.db.security_snapshots.insert_one({"id": new_id(), "org_id": b["id"], "at": t, "score": 55})
    await w.db.roadmap_items.insert_one({"id": new_id(), "org_id": b["id"], "quarter": "2027-Q1",
                                         "title": "Beta roadmap item", "created_at": t})
    return {"a": a, "b": b, "ha": ha, "hb": hb, "hb_emp": hb_emp, "b_emp": b_emp, "b_exec": b_exec,
            "ticket": ticket, "file": file_id, "message": msg.json(), **ids}


async def test_records_of_another_organization_answer_404(two_orgs, client):
    o, h = two_orgs, two_orgs["ha"]
    tid = o["ticket"]["id"]
    calls = [
        ("GET", f"/tickets/{tid}", None),
        ("GET", f"/tickets/{tid}/messages", None),
        ("POST", f"/tickets/{tid}/messages", {"text": "Let me in"}),
        ("POST", f"/tickets/{tid}/read", None),
        ("POST", f"/tickets/{tid}/confirm", {"works": True}),
        ("POST", f"/tickets/{tid}/rating", {"score": 5}),
        ("POST", f"/tickets/{tid}/cancel", None),
        ("GET", f"/files/{o['file']}", None),
        ("GET", f"/approvals/{o['approval']}", None),
        ("POST", f"/approvals/{o['approval']}/decide", {"approve": True}),
        ("GET", f"/notices/{o['notice']}", None),
        ("GET", f"/advisories/{o['advisory']}", None),
        ("GET", f"/events/{o['event']}", None),
        ("POST", f"/events/{o['event']}/register", None),
        ("GET", f"/events/{o['event']}/calendar.ics", None),
        ("GET", f"/kb/{o['kb']}", None),
        ("POST", f"/kb/{o['kb']}/feedback", {"helpful": True}),
        ("GET", f"/documents/{o['doc']}/download", None),
        ("GET", f"/files/{o['doc_att']}", None),
        ("GET", f"/invoices/{o['invoice']}/download", None),
        ("POST", f"/lessons/{o['lesson']}/complete", None),
        ("PATCH", f"/users/{o['b_emp']['id']}", {"name": "Taken Over"}),
        ("POST", f"/users/{o['b_emp']['id']}/disable", None),
        ("POST", f"/users/{o['b_emp']['id']}/reset-second-factor", None),
        ("DELETE", f"/users/{o['b_emp']['id']}", None),
        ("POST", f"/assistant/{o['convo']}/feedback", {"solved": True}),
        ("DELETE", "/auth/sessions/" + new_id(), None),
    ]
    for method, path, body in calls:
        r = await client.request(method, API + path, json=body, headers=h)
        assert r.status_code == 404, f"{method} {path} -> {r.status_code} {r.text[:120]}"
    # Answering another person's identity check is refused as "expired", and nothing changes.
    r = await client.post(f"{API}/verifications/{o['verification']}/answer", json={"confirm": True}, headers=h)
    assert r.status_code == 409
    # Nothing was changed by any of the calls above.
    assert (await client.get(f"{API}/tickets/{tid}", headers=o["hb_emp"])).json()["status"] == "received"
    assert len((await client.get(f"{API}/tickets/{tid}/messages", headers=o["hb_emp"])).json()) == 1
    assert (await client.get(f"{API}/approvals/{o['approval']}", headers=o["hb"])).json()["status"] == "waiting"


async def test_lists_never_contain_another_organization(two_orgs, client):
    h = two_orgs["ha"]
    for path, key in (("/tickets?status=all", "items"), ("/approvals?status=all", "items"), ("/notices", None),
                      ("/advisories", None), ("/events", None), ("/kb", None), ("/documents", None),
                      ("/users", None), ("/notifications", "items"), ("/tickets/devices", "items")):
        r = await client.get(API + path, headers=h)
        assert r.status_code == 200, path
        data = r.json()[key] if key else r.json()
        if path == "/users":
            assert len(data) == 1  # only the caller's own organization
        else:
            assert data == [], f"{path} leaked {data}"
    assert (await client.get(f"{API}/assets", headers=h)).json()["items"] == []
    assert (await client.get(f"{API}/roadmap", headers=h)).json()["quarters"] == []
    assert (await client.get(f"{API}/invoices", headers=h)).json()["items"] == []
    assert (await client.get(f"{API}/lessons", headers=h)).json()["items"] == []
    assert (await client.get(f"{API}/security-status", headers=h)).status_code == 404  # A has no data of its own
    home = (await client.get(f"{API}/me/home", headers=h)).json()
    assert home["open_requests"] == [] and home["notice"] is None and home["advisory"] is None
    search = (await client.get(f"{API}/kb?query=vpn", headers=h)).json()
    assert search == []
    answer = (await client.post(f"{API}/assistant/ask", json={"question": "How do I set up the VPN?"},
                                headers=h)).json()
    assert answer["answer"] is None


async def test_values_sent_by_the_client_cannot_point_at_another_organization(two_orgs, client):
    o, h = two_orgs, two_orgs["ha"]
    b_location = o["b"]["locations"][0]["id"]
    # Another organization's office, device, uploaded file, or users cannot be used in a request.
    r = await client.post(f"{API}/tickets", headers=h, json={"category": "email", "description": "Test request.",
                                                             "location_id": b_location})
    assert r.status_code == 400 and r.json()["code"] == "bad_location"
    r = await client.post(f"{API}/tickets", headers=h, json={"category": "email", "description": "Test request.",
                                                             "device_asset_id": o["asset"]})
    assert r.status_code == 400 and r.json()["code"] == "bad_device"
    r = await client.post(f"{API}/tickets", headers=h, json={"category": "email", "description": "Test request.",
                                                             "attachment_ids": [o["file"]]})
    assert r.status_code == 400 and r.json()["code"] == "bad_attachment"
    r = await client.post(f"{API}/users", headers=h, json={"email": "x@example.test", "name": "Mx Test",
                                                           "role": "employee", "location_ids": [b_location]})
    assert r.status_code == 400 and r.json()["code"] == "bad_location"
    # An extra org_id in the body or the query is ignored: the organization comes from the session.
    r = await client.post(f"{API}/tickets", headers=h, json={"category": "email", "description": "Test request.",
                                                             "org_id": o["b"]["id"]})
    assert r.status_code == 201 and r.json()["org_id"] == o["a"]["id"]
    up = await client.post(f"{API}/files?org_id={o['b']['id']}", headers=h,
                           files={"file": ("a.png", png_bytes(), "image/png")})
    assert up.status_code == 201
    stored = await o_db(two_orgs, client, up.json()["id"])
    assert stored["org_id"] == o["a"]["id"]


async def o_db(o, client, attachment_id):
    from tests.conftest import World  # noqa: F401
    return await client._transport.app.state.svc.db.attachments.find_one({"id": attachment_id})


async def test_same_organization_but_another_employee_is_also_closed(world, client):
    org = await world.org()
    one, two = await world.user(org), await world.user(org)
    h1, h2 = await world.login(one), await world.login(two)
    up = await client.post(f"{API}/files", files={"file": ("a.png", png_bytes(), "image/png")}, headers=h1)
    ticket = await world.ticket(client, h1, attachment_ids=[up.json()["id"]])
    for method, path, body in (("GET", f"/tickets/{ticket['id']}", None),
                               ("GET", f"/tickets/{ticket['id']}/messages", None),
                               ("POST", f"/tickets/{ticket['id']}/messages", {"text": "hi"}),
                               ("GET", f"/files/{up.json()['id']}", None)):
        r = await client.request(method, API + path, json=body, headers=h2)
        assert r.status_code == 404, f"{method} {path} -> {r.status_code}"
    assert (await client.get(f"{API}/tickets?status=all", headers=h2)).json()["items"] == []
    assert (await client.get(f"{API}/files/{up.json()['id']}", headers=h1)).status_code == 200


async def test_live_connection_only_carries_signals_for_requests_the_user_may_see(app, world):
    """Live updates: a client hears about its own organization only, and never about internal notes."""
    from starlette.testclient import TestClient
    a, b = await world.org("Alpha"), await world.org("Beta")
    ua, ub = await world.user(a), await world.user(b)
    tech = await world.staff("technician")
    ha, hb, hs = await world.login(ua), await world.login(ub), await world.login(tech)
    with TestClient(app) as sync:
        ticket = sync.post(f"{API}/tickets", headers=hb,
                           json={"category": "email", "description": "Outlook is closed."}).json()
        with sync.websocket_connect(f"{API}/chat/ws") as ws_a, sync.websocket_connect(f"{API}/chat/ws") as ws_b:
            for ws, h in ((ws_a, ha), (ws_b, hb)):
                ws.send_json({"type": "auth", "token": h["Authorization"].split()[1]})
                assert ws.receive_json() == {"type": "ready"}
            assert sync.post(f"{API}/staff/tickets/{ticket['id']}/notes", headers=hs,
                             json={"text": "Internal: user forgot the password again"}).status_code == 200
            assert sync.post(f"{API}/tickets/{ticket['id']}/messages", headers=hs,
                             json={"text": "We are looking into it."}).status_code == 201
            got = [ws_b.receive_json(), ws_b.receive_json()]
            kinds = {g["type"] for g in got}
            assert kinds == {"notification.new", "message.new"}       # no "ticket.note" for a client
            assert all("Internal" not in str(g) for g in got)
            ws_a.send_json({"type": "ping"})
            assert ws_a.receive_json() == {"type": "pong"}             # nothing else arrived for organization A
        with sync.websocket_connect(f"{API}/chat/ws") as anonymous:
            anonymous.send_json({"type": "auth", "token": "not-a-token"})
            import pytest
            from starlette.websockets import WebSocketDisconnect
            with pytest.raises(WebSocketDisconnect):
                anonymous.receive_json()
