"""End-to-end check of the phone app in its browser preview, against a local demo API.

The same journeys as the Maestro flows (sign-in, a new request with a photo, chat, an approval,
a suspicious-email report), plus the resolved / rating steps and a request written offline.
It drives the real app code (through react-native-web) and the real API with sample data.

    API (demo mode)   : http://127.0.0.1:8100      DEMO_MODE=true DEMO_FIXED_CODE=<code>
    app preview       : node scripts/preview-app.mjs <web export> 8090 http://127.0.0.1:8100
    run               : DEMO_CODE=<code> python3 scripts/app_e2e.py

The demo code comes from the environment and is never written into the repository.
"""
import json
import os
import struct
import sys
import time
import urllib.request
import zlib

from playwright.sync_api import expect, sync_playwright

APP = os.environ.get("APP_URL", "http://127.0.0.1:8090")
API = os.environ.get("API_URL", "http://127.0.0.1:8100") + "/api/v1"
CODE = os.environ.get("DEMO_CODE", "")
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
SHOTS = os.environ.get("SHOTS", "")
# The technician of the demo. A demo set up for named people (DEMO_STAFF_ACCOUNTS) has other staff:
# name the technician in the environment.
TECHNICIAN = os.environ.get("TECHNICIAN_EMAIL", "michael.r@staff.sampleclient.example")
TECHNICIAN_NAME = os.environ.get("TECHNICIAN_NAME", "Michael R.")
ARGS = ["--no-sandbox", "--no-proxy-server", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-first-run",
        "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]


def call(path, body=None, token=None, method=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None, method=method or ("POST" if body is not None else "GET"),
                                 headers={"Content-Type": "application/json", **({"Authorization": "Bearer " + token} if token else {})})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read() or b"null")


def api_token(email):
    """Sign in through the API the way a phone does (used for the service-desk side of the story)."""
    device = {"id": "e2e-" + email.split("@")[0].replace(".", "-") + "-check", "platform": "android", "name": "End-to-end check"}
    call("/auth/email-code/request", {"email": email})
    r = call("/auth/email-code/verify", {"email": email, "code": CODE, "device": device})
    if r["status"] != "signed_in":
        r = call("/auth/totp/verify", {"challenge_token": r["challenge_token"], "code": CODE, "device": device})
    return r["access_token"]


def png(path):
    """A small valid picture to attach (64 x 64, one colour)."""
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    raw = b"".join(b"\x00" + b"\x08\x4c\x98" * 64 for _ in range(64))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 64, 64, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
    return path


class App:
    def __init__(self, browser, name):
        self.name = name
        self.ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, has_touch=True, is_mobile=True)
        self.page = self.ctx.new_page()
        self.errors = []
        self.page.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)
        self.page.on("pageerror", lambda e: self.errors.append("PAGEERROR " + str(e)))

    def id(self, test_id):
        return self.page.locator(f'[data-testid="{test_id}"]:visible').first

    def text(self, text, exact=False):
        return self.page.get_by_text(text, exact=exact).locator("visible=true").first

    def see(self, text, timeout=15000):
        expect(self.text(text)).to_be_visible(timeout=timeout)

    def go(self, path):
        """Move inside the app without reloading the page (a reload would sign the preview out)."""
        self.page.evaluate("(p) => { history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }", path)
        self.page.wait_for_timeout(900)

    def shot(self, name):
        if SHOTS:
            self.page.wait_for_timeout(500)
            self.page.screenshot(path=os.path.join(SHOTS, f"{name}.png"))

    def sign_in(self, email):
        p = self.page
        p.goto(APP + "/")
        self.id("start-email").wait_for(timeout=30000)
        self.see("Support, security and reports for your business")
        self.id("start-email").click()
        self.id("email").fill(email)
        self.id("send-code").click()
        self.id("code").fill(CODE)
        self.id("verify-code").click()
        p.wait_for_timeout(1200)
        if self.id("verify-totp").count():
            self.id("code").fill(CODE)
            self.id("verify-totp").click()
        self.id("get-help").wait_for(timeout=20000)


def main():
    if not CODE:
        sys.exit("Set DEMO_CODE to the demo code of the local API (the value of DEMO_FIXED_CODE).")
    steps = []

    def step(name):
        steps.append(name)
        print(f"ok  {len(steps):>2}. {name}", flush=True)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        staff = api_token(TECHNICIAN)

        # ------------------------------------------------------------------ employee
        emp = App(browser, "employee")
        emp.sign_in("r.gomez@sampleclient.example")
        emp.see("Sample Client LLC")
        for tab in ("Home", "Requests", "Security", "News", "More"):
            expect(emp.page.get_by_role("tab", name=tab).first).to_be_visible()
        emp.shot("01-home")
        step("sign-in with an email code and the second step; Home with the five tabs")

        # new request with a photo
        emp.id("get-help").click()
        emp.id("category-printer").click()
        emp.id("description").fill("The front desk printer shows a paper jam. It started after lunch.")
        emp.see("Please do not include patient or customer personal information.")
        with emp.page.expect_file_chooser() as chooser:
            emp.page.get_by_role("button", name="Add: Library").click()
        chooser.value.set_files(png("/tmp/e2e-screen.png"))
        emp.page.wait_for_timeout(800)
        emp.shot("02-new-request")
        emp.id("send-request").click()
        emp.see("Progress")
        emp.see("The front desk printer shows a paper jam")
        emp.see("Received")
        ticket_id = emp.page.url.rstrip("/").split("/")[-1]
        detail = call(f"/tickets/{ticket_id}", token=staff)
        assert detail["category"] == "printer" and len(detail["attachments"]) == 1 and detail["attachments"][0]["kind"] == "image", detail
        emp.shot("03-request")
        emp.go("/requests")
        emp.see("The front desk printer shows a paper jam")
        step("a new request with a photo is sent and appears in the list at once")

        # the service desk takes it; the app follows without a refresh
        call(f"/staff/tickets/{ticket_id}/assign-me", {}, token=staff)
        emp.go(f"/requests/{ticket_id}")
        emp.see(TECHNICIAN_NAME, timeout=20000)
        emp.see("Assigned")
        step("live tracking: the request shows the technician after it is assigned")

        # chat both ways
        emp.id("open-chat").click()
        emp.id("chat-input").fill("It also beeps three times when I open the tray.")
        emp.id("chat-send").click()
        emp.see("It also beeps three times when I open the tray.")
        call(f"/tickets/{ticket_id}/messages", {"text": "Thank you. Please pull the tray out fully and remove the sheet at the back."}, token=staff)
        call(f"/staff/tickets/{ticket_id}/notes", {"text": "Internal: same jam as last month, order a roller."}, token=staff)
        emp.see("Please pull the tray out fully", timeout=20000)
        assert emp.page.get_by_text("order a roller").count() == 0, "an internal note reached the client"
        emp.shot("04-chat")
        step("chat in both directions; the internal note is not shown to the client")

        # resolved -> "It works now" -> rating
        call(f"/staff/tickets/{ticket_id}", {"status": "resolved"}, token=staff, method="PATCH")
        emp.id("quick-it-works").wait_for(timeout=20000)
        emp.shot("05-quick-replies")
        emp.id("quick-it-works").click()
        emp.see("How did we do?")
        emp.page.get_by_role("radio", name="5 of 5: Excellent").click()
        emp.page.get_by_role("button", name="Send rating").click()
        emp.see("Thank you for your rating.")
        after = call(f"/tickets/{ticket_id}", token=staff)
        assert after["status"] == "closed" and after["csat"]["score"] == 5, after
        step("quick reply 'It works now' closes the request; the rating is saved")

        # suspicious email
        emp.go("/")
        emp.id("quick-phishing").click()
        emp.id("report-sender").fill("billing@invoice-check.example")
        emp.id("report-subject").fill("Your invoice is overdue")
        emp.page.get_by_role("switch", name="Did you enter your password?").click()
        emp.see("We treat this as urgent. After you send this, please call the service desk.")
        emp.id("send-report").click()
        emp.see("Good catch")
        emp.see("Do not reply or open attachments. We will tell you what we find.")
        emp.shot("06-good-catch")
        emp.id("follow-report").click()
        emp.see("Urgent")
        report_id = emp.page.url.rstrip("/").split("/")[-1]
        report = call(f"/tickets/{report_id}", token=staff)
        assert report["category"] == "security" and report["urgent"] is True, report
        step("suspicious-email report: 'Good catch', urgent because the password was entered")

        # a request written without a connection
        emp.go("/")
        emp.ctx.set_offline(True)
        emp.page.wait_for_timeout(800)
        emp.id("get-help").click()
        emp.see("You are offline. Write your request now.")
        emp.id("description").fill("Cannot scan to email from the copier on floor 2.")
        emp.id("send-request").click()
        emp.see("Will send when you are back online")
        emp.shot("07-offline")
        emp.ctx.set_offline(False)
        emp.see("Your saved request was sent.", timeout=30000)
        emp.go("/requests")
        emp.see("Cannot scan to email from the copier on floor 2")
        assert emp.page.get_by_text("Will send when you are back online").count() == 0
        step("a request written offline is kept, labelled, and sent when the connection returns")

        # knowledge base and an event
        emp.go("/kb")
        emp.id("kb-search").fill("wi-fi")
        emp.see("Connect to office Wi-Fi")
        emp.text("Connect to office Wi-Fi").click()
        emp.see("Did this help?")
        emp.see("Still need help?")
        emp.go("/news")
        emp.page.get_by_role("tab", name="Events").first.click()
        emp.id("save-seat").click()
        emp.see("Your seat is saved.")
        step("knowledge base search and article; 'Save my seat' on an event")

        # sign out
        emp.go("/more")
        emp.id("sign-out").scroll_into_view_if_needed()
        emp.id("sign-out").click()
        emp.id("start-email").wait_for(timeout=15000)
        step("sign out returns to the welcome screen")

        # ------------------------------------------------------------------- manager
        # Two requests of its own for the manager to decide, so this step does not depend on what
        # another check (or an earlier run) already approved.
        asker = api_token("m.chen@sampleclient.example")
        tag = str(int(time.time()))[-5:]
        wanted, unwanted = f"Diagram tool {tag}", f"Second monitor {tag}"
        for kind, title in (("software", wanted), ("hardware", unwanted)):
            call("/approvals/requests", {"type": kind, "title": title, "details": "For the office plan."}, token=asker)
        mgr = App(browser, "manager")
        mgr.sign_in("sarah.patel@sampleclient.example")
        mgr.go("/approvals")
        mgr.see(wanted)
        mgr.see(unwanted)
        mgr.shot("08-approvals")
        mgr.page.get_by_role("button", name=f"Approve {wanted}").first.click()
        mgr.see("Approved. The service desk can start now.")
        mgr.page.wait_for_timeout(1200)
        mgr.page.get_by_role("button", name=f"Decline {unwanted}").first.click()
        mgr.id("decline-reason").fill("Please wait for the new budget.")
        mgr.id("confirm-decline").click()
        mgr.see("Declined. The requester has been told.")
        mgr.page.get_by_role("tab", name="Decided").first.click()
        mgr.see(unwanted)
        mgr.see("Please wait for the new budget.")
        step("a manager approves in one tap and declines with a reason; both are final")

        mgr.go("/overview")
        mgr.see("Requests resolved")
        mgr.see("Sample data")
        mgr.go("/requests")
        expect(mgr.page.get_by_role("tab", name="Everyone").first).to_be_visible()
        mgr.go("/users")
        mgr.see("R. Gomez")
        step("manager screens: overview with sample numbers, everyone's requests, users")

        errors = [e for e in emp.errors + mgr.errors if "Failed to load resource" not in e and "net::ERR_INTERNET_DISCONNECTED" not in e]
        browser.close()
    if errors:
        print("CONSOLE ERRORS:", *list(dict.fromkeys(errors))[:10], sep="\n  ")
        sys.exit(1)
    print(f"All {len(steps)} steps passed, no console errors.")


if __name__ == "__main__":
    main()
