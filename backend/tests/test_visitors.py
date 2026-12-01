"""Tests for company-level visitor identification (visitors.py) and its hook in the page-view
endpoint. Runs against an in-memory database with a fake lookup service (no server, no network):

    cd backend && python -m pytest tests/test_visitors.py -n 0
"""
import asyncio
import uuid
from datetime import datetime, timedelta, timezone

import httpx
import pytest

mongomock_motor = pytest.importorskip("mongomock_motor")

from fastapi import FastAPI, Header, HTTPException       # noqa: E402
from fastapi.testclient import TestClient                # noqa: E402

import visitors                                          # noqa: E402
from analytics import PageViewInput, create_analytics_router   # noqa: E402

BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
LITE = {
    "8.8.8.8": {"ip": "8.8.8.8", "asn": "AS15169", "as_name": "Google LLC", "as_domain": "google.com",
                "country_code": "US", "country": "United States", "continent_code": "NA", "continent": "North America"},
    "71.190.10.10": {"ip": "71.190.10.10", "asn": "AS701", "as_name": "Verizon Business", "as_domain": "verizon.com",
                     "country_code": "US", "country": "United States"},
    "128.122.1.1": {"ip": "128.122.1.1", "asn": "AS12", "as_name": "New York University", "as_domain": "nyu.edu",
                    "country_code": "US", "country": "United States"},
    "170.2.50.50": {"ip": "170.2.50.50", "asn": "AS394089", "as_name": "Example Capital Partners LP", "as_domain": "examplecapital.com",
                    "country_code": "US", "country": "United States"},
}


def run(coro):
    return asyncio.run(coro)


def fresh_db():
    return mongomock_motor.AsyncMongoMockClient()["intrinsic_test"]


class FakeLookup:
    def __init__(self, fail=None):
        self.calls, self.fail = [], fail

    async def __call__(self, ip):
        self.calls.append(ip)
        if self.fail:
            raise self.fail
        return LITE.get(ip, {"ip": ip, "bogon": True})


def service(db=None, lookup=None, configured=True):
    return visitors.VisitorIdentification(db if db is not None else fresh_db(), lookup=lookup or FakeLookup(), configured=lambda: configured)


async def switch_on(svc, excluded=()):
    await svc.db.settings.update_one({"key": visitors.SETTINGS_KEY}, {"$set": {"enabled": True, "excluded_networks": list(excluded)}}, upsert=True)
    await svc.settings(fresh=True)


def hit(ip="170.2.50.50", visitor="v1", path="/", **extra):
    return {"ip": ip, "user_agent": BROWSER, "host": "intrinsicamerica.com", "visitor_id": visitor, "path": path, **extra}


class FakeRequest:
    def __init__(self, headers=None, peer="127.0.0.1"):
        self.headers = {k.lower(): v for k, v in (headers or {}).items()}
        self.client = type("Peer", (), {"host": peer})()


# ---------------------------------------------------------------- pure functions
class TestClientAddress:
    def test_real_ip_header_wins(self):
        assert visitors.client_ip(FakeRequest({"X-Real-IP": "8.8.8.8", "X-Forwarded-For": "1.1.1.1"})) == "8.8.8.8"

    def test_forwarded_for_uses_the_entry_the_proxy_added(self):
        # The left entry can be typed in by the client; the right-most public one came from the proxy.
        assert visitors.client_ip(FakeRequest({"X-Forwarded-For": "1.1.1.1, 8.8.8.8, 10.0.0.5"})) == "8.8.8.8"

    def test_private_addresses_do_not_count(self):
        assert visitors.client_ip(FakeRequest({"X-Forwarded-For": "10.0.0.5, 192.168.1.9"})) is None
        assert visitors.client_ip(FakeRequest()) is None

    def test_direct_connection_and_ports(self):
        assert visitors.client_ip(FakeRequest(peer="8.8.4.4")) == "8.8.4.4"
        assert visitors.client_ip(FakeRequest({"X-Real-IP": "8.8.8.8:51234"})) == "8.8.8.8"
        assert visitors.client_ip(FakeRequest({"X-Real-IP": "[2001:4860:4860::8888]:443"})) == "2001:4860:4860::8888"

    def test_named_header_is_the_only_one_trusted(self, monkeypatch):
        monkeypatch.setenv("VISITOR_IP_HEADER", "CF-Connecting-IP")
        assert visitors.client_ip(FakeRequest({"CF-Connecting-IP": "8.8.8.8", "X-Real-IP": "1.1.1.1"})) == "8.8.8.8"
        assert visitors.client_ip(FakeRequest({"X-Real-IP": "1.1.1.1"})) is None


class TestClassification:
    @pytest.mark.parametrize("name,domain,expected", [
        ("Example Capital Partners LP", "examplecapital.com", "organization"),
        ("Memorial Sloan Kettering Cancer Center", "mskcc.org", "organization"),
        ("Verizon Business", "verizon.com", "isp"),
        ("Charter Communications Inc", "charter.com", "isp"),
        ("AT&T Enterprises, LLC", "att.com", "isp"),
        ("Bharti Airtel Ltd.", "airtel.com", "isp"),
        ("Google LLC", "google.com", "hosting"),
        ("Amazon.com, Inc.", "amazon.com", "hosting"),
        ("Cloudflare, Inc.", "cloudflare.com", "hosting"),
        ("DigitalOcean, LLC", "digitalocean.com", "hosting"),
        ("New York University", "nyu.edu", "education"),
        ("City of New York", "nyc.gov", "government"),
        ("", "", "unknown"),
    ])
    def test_network_type_from_the_name(self, name, domain, expected):
        assert visitors.classify(name, domain) == expected

    def test_provider_type_overrides_the_estimate(self):
        assert visitors.classify("Fiber Holdings", "x.com", "business") == "organization"
        assert visitors.classify("Example Capital", "x.com", "isp") == "isp"

    def test_lite_answer(self):
        info = visitors.normalize(LITE["170.2.50.50"])
        assert info == {"org_name": "Example Capital Partners LP", "org_domain": "examplecapital.com", "asn": "AS394089",
                        "network_type": "organization", "country": "United States", "country_code": "US", "region": "", "city": ""}

    def test_nested_answer_from_a_paid_plan(self):
        info = visitors.normalize({"ip": "x", "geo": {"city": "New York", "region": "New York", "country": "United States", "country_code": "US"},
                                   "as": {"asn": "AS394089", "name": "Example Capital Partners LP", "domain": "examplecapital.com", "type": "business"}})
        assert (info["org_name"], info["network_type"], info["city"], info["country_code"]) == ("Example Capital Partners LP", "organization", "New York", "US")

    def test_unroutable_answer(self):
        assert visitors.normalize({"ip": "10.0.0.1", "bogon": True}) is None


class TestSource:
    @pytest.mark.parametrize("referrer,utm,expected", [
        ("", "", ("direct", "")),
        ("intrinsicamerica.com", "", ("direct", "")),
        ("www.google.com", "", ("search", "google.com")),
        ("google.co.in", "", ("search", "google.co.in")),
        ("bing.com", "", ("search", "bing.com")),
        ("gemini.google.com", "", ("ai", "gemini.google.com")),
        ("chatgpt.com", "", ("ai", "chatgpt.com")),
        ("www.perplexity.ai", "", ("ai", "perplexity.ai")),
        ("copilot.microsoft.com", "", ("ai", "copilot.microsoft.com")),
        ("", "chatgpt.com", ("ai", "chatgpt.com")),
        ("www.linkedin.com", "", ("social", "linkedin.com")),
        ("clutch.co", "", ("referral", "clutch.co")),
        ("www.google.com", "newsletter", ("campaign", "newsletter")),
    ])
    def test_source(self, referrer, utm, expected):
        assert visitors.classify_source(referrer, utm, "intrinsicamerica.com") == expected


class TestExclusions:
    def test_addresses_and_ranges(self):
        nets = visitors.parse_networks(["8.8.8.8", " 71.190.0.0/16 ", "8.8.8.8", ""])
        assert nets == ["8.8.8.8/32", "71.190.0.0/16"]
        assert visitors.is_excluded("71.190.10.10", nets) and visitors.is_excluded("8.8.8.8", nets)
        assert not visitors.is_excluded("170.2.50.50", nets)
        assert not visitors.is_excluded("2001:4860:4860::8888", nets)

    def test_invalid_entry_is_refused(self):
        with pytest.raises(ValueError):
            visitors.parse_networks(["office wifi"])


class TestPageViewInput:
    def test_only_a_host_name_and_a_short_tag_are_kept(self):
        ids = {"event_id": str(uuid.uuid4()), "visitor_id": str(uuid.uuid4()), "path": "/"}
        assert PageViewInput(**ids, referrer="WWW.Google.com", utm_source="chatgpt.com").referrer == "www.google.com"
        assert PageViewInput(**ids, referrer="https://www.google.com/search?q=secret").referrer == ""
        assert PageViewInput(**ids, utm_source="<script>").utm_source == ""
        assert PageViewInput(**ids).referrer == "" and PageViewInput(**ids, referrer=None).referrer == ""


# ---------------------------------------------------------------- recording
class TestSetup:
    def test_records_expire_on_their_own(self):
        async def go():
            svc = service()
            await svc.initialize()
            await svc.initialize()                                           # safe to run on every start
            indexes = await svc.db.company_visits.index_information()
            assert any(spec.get("expireAfterSeconds") == 0 and spec["key"] == [("expires_at", 1)] for spec in indexes.values())
        run(go())

    def test_retention_can_be_changed(self, monkeypatch):
        monkeypatch.setenv("VISITOR_RETENTION_DAYS", "30")
        assert visitors.retention_days() == 30
        monkeypatch.setenv("VISITOR_RETENTION_DAYS", "forever")
        assert visitors.retention_days() == 90


class TestRecording:
    def test_off_by_default_nothing_is_looked_up_or_stored(self):
        async def go():
            lookup = FakeLookup()
            svc = service(lookup=lookup)
            assert await svc.record(hit()) == "off"
            assert lookup.calls == [] and await svc.db.company_visits.count_documents({}) == 0
        run(go())

    def test_switched_on_without_a_token_stays_off(self):
        async def go():
            lookup = FakeLookup()
            svc = service(lookup=lookup, configured=False)
            await switch_on(svc)
            assert await svc.record(hit()) == "off" and lookup.calls == []
        run(go())

    def test_a_visit_is_stored_without_the_address(self):
        async def go():
            lookup = FakeLookup()
            svc = service(lookup=lookup)
            await switch_on(svc)
            assert await svc.record(hit(path="/services/managed-it", referrer="www.google.com")) == "started"
            assert await svc.record(hit(path="/contact")) == "continued"
            docs = await svc.db.company_visits.find({}).to_list(10)
            assert len(docs) == 1 and lookup.calls == ["170.2.50.50"]        # one lookup per visit
            doc = docs[0]
            assert doc["org_name"] == "Example Capital Partners LP" and doc["org_key"] == "examplecapital.com"
            assert doc["network_type"] == "organization" and doc["country_code"] == "US"
            assert (doc["source"], doc["source_detail"]) == ("search", "google.com")
            assert doc["entry_path"] == "/services/managed-it" and doc["page_count"] == 2
            assert [page["path"] for page in doc["pages"]] == ["/services/managed-it", "/contact"]
            assert "170.2.50.50" not in repr(doc) and "ip" not in doc
            assert "Mozilla" not in repr(doc)
            kept = doc["expires_at"] - doc["started_at"]
            assert kept == timedelta(days=90)
        run(go())

    def test_a_new_visit_after_a_pause_reuses_the_answer_from_memory(self):
        async def go():
            lookup = FakeLookup()
            svc = service(lookup=lookup)
            await switch_on(svc)
            await svc.record(hit())
            old = datetime.now(timezone.utc) - timedelta(minutes=45)
            await svc.db.company_visits.update_many({}, {"$set": {"last_seen_at": old}})
            assert await svc.record(hit(path="/about")) == "started"
            assert await svc.db.company_visits.count_documents({}) == 2 and lookup.calls == ["170.2.50.50"]
            assert all("170.2.50.50" not in key for key in svc._cache)       # memory holds a salted hash only
        run(go())

    def test_what_is_skipped(self):
        async def go():
            lookup = FakeLookup()
            svc = service(lookup=lookup)
            await switch_on(svc, excluded=["71.190.0.0/16"])
            assert await svc.record(hit(user_agent="Mozilla/5.0 (compatible; Googlebot/2.1)")) == "automated"
            assert await svc.record(hit(user_agent="Mozilla/5.0 HeadlessChrome/131.0")) == "automated"
            assert await svc.record(hit(user_agent="")) == "automated"
            assert await svc.record(hit(ip=None)) == "no-public-address"
            assert await svc.record(hit(ip="71.190.10.10")) == "excluded"
            assert await svc.record(hit(ip="9.9.9.9")) == "unroutable"          # the provider says it is not routable
            assert await svc.db.company_visits.count_documents({}) == 0 and lookup.calls == ["9.9.9.9"]
        run(go())

    def test_the_page_list_is_capped_but_the_count_is_not(self):
        async def go():
            svc = service()
            await switch_on(svc)
            for number in range(visitors.MAX_PAGES + 5):
                await svc.record(hit(path=f"/page-{number}"))
            doc = await svc.db.company_visits.find_one({})
            assert doc["page_count"] == visitors.MAX_PAGES + 5 and len(doc["pages"]) == visitors.MAX_PAGES
        run(go())

    def test_a_failed_lookup_keeps_the_visit_and_reports_no_address(self, caplog):
        async def go():
            request = httpx.Request("GET", "https://api.ipinfo.io/lite/170.2.50.50")
            error = httpx.HTTPStatusError("401 for https://api.ipinfo.io/lite/170.2.50.50", request=request, response=httpx.Response(401, request=request))
            svc = service(lookup=FakeLookup(fail=error))
            await switch_on(svc)
            assert await svc.record(hit()) == "started"
            doc = await svc.db.company_visits.find_one({})
            assert doc["network_type"] == "unknown" and doc["org_key"] == "unknown"
            assert "token" in svc.last_error and "170.2.50.50" not in svc.last_error
        with caplog.at_level("WARNING"):
            run(go())
        assert "170.2.50.50" not in caplog.text

    def test_an_unexpected_error_never_escapes(self):
        async def go():
            svc = service()
            await switch_on(svc)
            assert await svc.record({"ip": "not-an-address", "user_agent": BROWSER, "visitor_id": "v", "path": "/",
                                     "host": "", "referrer": "", "utm_source": ""}) == "error"
        run(go())


# ---------------------------------------------------------------- admin API and the page-view hook
def make_app(db=None, lookup=None, configured=True):
    svc = service(db, lookup, configured)

    async def admin(authorization: str = Header(None)):
        if authorization != "Bearer test":
            raise HTTPException(status_code=401, detail="Not authenticated")
        return {"id": "1", "email": "admin@example.com"}

    app = FastAPI()
    app.include_router(create_analytics_router(svc.db, admin, svc))
    app.include_router(svc.create_router(admin))
    return svc, TestClient(app)


AUTH = {"Authorization": "Bearer test"}


def view(client, ip, visitor=None, path="/", headers=None, **extra):
    body = {"event_id": str(uuid.uuid4()), "visitor_id": visitor or str(uuid.uuid4()), "path": path, **extra}
    return client.post("/api/analytics/pageview", json=body, headers={"User-Agent": BROWSER, "X-Forwarded-For": ip, **(headers or {})})


class TestAdminApi:
    def test_everything_needs_an_administrator(self):
        _, client = make_app()
        for method, url in [("get", "/api/visitors/status"), ("get", "/api/visitors/companies"), ("get", "/api/visitors/visits"),
                            ("put", "/api/visitors/settings"), ("post", "/api/visitors/exclude-current"), ("delete", "/api/visitors/data")]:
            response = getattr(client, method)(url, **({"json": {}} if method == "put" else {}))
            assert response.status_code == 401, url

    def test_switching_on_needs_a_token_and_the_privacy_confirmation(self):
        _, client = make_app(configured=False)
        status = client.get("/api/visitors/status", headers=AUTH).json()
        assert status["enabled"] is False and status["configured"] is False and status["retention_days"] == 90
        assert client.put("/api/visitors/settings", json={"enabled": True, "privacy_notice_live": True}, headers=AUTH).status_code == 409

        _, client = make_app()
        assert client.put("/api/visitors/settings", json={"enabled": True}, headers=AUTH).status_code == 422
        status = client.put("/api/visitors/settings", json={"enabled": True, "privacy_notice_live": True}, headers=AUTH).json()
        assert status["enabled"] is True and status["enabled_by"] == "admin@example.com" and status["enabled_at"]
        assert client.put("/api/visitors/settings", json={"enabled": False}, headers=AUTH).json()["enabled"] is False

    def test_page_views_become_company_rows(self):
        svc, client = make_app()
        assert view(client, "170.2.50.50").json() == {"tracked": True}
        assert run(svc.db.company_visits.count_documents({})) == 0                # still switched off
        client.put("/api/visitors/settings", json={"enabled": True, "privacy_notice_live": True}, headers=AUTH)

        fund = str(uuid.uuid4())
        view(client, "170.2.50.50", fund, "/services/cybersecurity", referrer="chatgpt.com")
        view(client, "170.2.50.50", fund, "/contact")
        view(client, "170.2.50.50", path="/")                                     # a second person at the same firm
        view(client, "71.190.10.10", path="/")                                    # home or small-office line
        view(client, "8.8.8.8", path="/")                                         # cloud network
        view(client, "128.122.1.1", path="/careers")
        view(client, "170.2.50.50", headers={"DNT": "1"})                         # asked not to be tracked
        view(client, "170.2.50.50", headers={"Sec-GPC": "1"})

        likely = client.get("/api/visitors/companies?days=30", headers=AUTH).json()
        assert likely["summary"] == {"visits": 5, "named_visits": 3, "named_organizations": 2, "isp_visits": 1, "hosting_visits": 1, "unknown_visits": 0}
        assert {row["name"] for row in likely["companies"]} == {"Example Capital Partners LP", "New York University"}
        row = next(row for row in likely["companies"] if row["key"] == "examplecapital.com")
        assert (row["visits"], row["visitors"], row["page_views"]) == (2, 2, 3)
        assert row["countries"] == ["United States"] and row["sources"] == {"ai": 1, "direct": 1}
        assert {"path": "/services/cybersecurity", "views": 1} in row["top_pages"]

        everything = client.get("/api/visitors/companies?days=30&show=all", headers=AUTH).json()
        assert len(everything["companies"]) == 4

        visits = client.get("/api/visitors/visits?days=30&key=examplecapital.com", headers=AUTH).json()
        assert len(visits) == 2 and all("visitor_id" not in visit for visit in visits)
        first = next(visit for visit in visits if visit["page_count"] == 2)
        assert (first["source"], first["source_detail"], first["entry_path"]) == ("ai", "chatgpt.com", "/services/cybersecurity")
        assert [page["path"] for page in first["pages"]] == ["/services/cybersecurity", "/contact"]
        assert "170.2.50.50" not in client.get("/api/visitors/visits?days=30", headers=AUTH).text

        assert client.get("/api/visitors/companies?days=14", headers=AUTH).status_code == 422
        assert client.get("/api/visitors/companies?show=people", headers=AUTH).status_code == 422

    def test_own_network_can_be_excluded_and_data_deleted(self):
        svc, client = make_app()
        client.put("/api/visitors/settings", json={"enabled": True, "privacy_notice_live": True}, headers=AUTH)
        assert client.put("/api/visitors/settings", json={"excluded_networks": ["office wifi"]}, headers=AUTH).status_code == 422

        office = {**AUTH, "X-Real-IP": "170.2.50.50"}
        status = client.get("/api/visitors/status", headers=office).json()
        assert status["server_sees_public_address"] is True and status["your_network_excluded"] is False
        assert client.get("/api/visitors/status", headers=AUTH).json()["server_sees_public_address"] is False
        assert client.post("/api/visitors/exclude-current", headers=AUTH).status_code == 409

        added = client.post("/api/visitors/exclude-current", headers=office).json()
        assert added["added"] == "170.2.50.50/32" and added["your_network_excluded"] is True
        view(client, "170.2.50.50")
        view(client, "128.122.1.1")
        assert run(svc.db.company_visits.count_documents({})) == 1

        kept = client.put("/api/visitors/settings", json={"excluded_networks": ["170.2.50.50", "71.190.0.0/16"]}, headers=AUTH).json()
        assert kept["excluded_networks"] == ["170.2.50.50/32", "71.190.0.0/16"] and kept["enabled"] is True
        assert client.delete("/api/visitors/data", headers=AUTH).json() == {"deleted": 1}
        assert client.get("/api/visitors/status", headers=AUTH).json()["stored_visits"] == 0
