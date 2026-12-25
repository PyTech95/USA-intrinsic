"""End-to-end check of the portal and the staff console against a local demo (sample data only).

    API (demo mode)   : http://127.0.0.1:8100      DEMO_MODE=true DEMO_FIXED_CODE=<code>
    portal            : http://127.0.0.1:5173      (make dev-portal)
    run               : DEMO_CODE=<code> python3 scripts/portal_e2e.py [portal address]

The demo code comes from the environment and is never written into the repository.
Set SHOTS=<folder> to keep a picture of each step.
For a demo set up for named people, set TECHNICIAN_EMAIL, TECHNICIAN_NAME and ACCOUNT_MANAGER_EMAIL.
"""
import io
import os
import re
import sys
import tempfile
import time

from PIL import Image
from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("PORTAL_URL", "http://127.0.0.1:5173")
CODE = os.environ.get("DEMO_CODE", "")
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
SHOTS = os.environ.get("SHOTS") or tempfile.mkdtemp(prefix="portal-e2e-")
# The staff of the demo. A demo set up for named people (DEMO_STAFF_ACCOUNTS) has other staff: name
# them in the environment. An administrator can stand in for the account manager.
TECHNICIAN = os.environ.get("TECHNICIAN_EMAIL", "michael.r@staff.sampleclient.example")
TECHNICIAN_NAME = os.environ.get("TECHNICIAN_NAME", "Michael R.")
ACCOUNT_MANAGER = os.environ.get("ACCOUNT_MANAGER_EMAIL", "dana.w@staff.sampleclient.example")
if not CODE:
    sys.exit("Set DEMO_CODE to the demo code of your local or staging demo server.")
os.makedirs(SHOTS, exist_ok=True)
errors = []
# The portal's own files and its API only. The one exception is the picture of an article on the public website (News).
WEBSITE = os.environ.get("WEBSITE_URL", "https://intrinsicamerica.com")
outside = set()

def png():
    buf = io.BytesIO(); Image.new("RGB", (640, 400), "#084c98").save(buf, format="PNG"); return buf.getvalue()

def sign_in(browser, email, size=(1360, 900)):
    ctx = browser.new_context(viewport={"width": size[0], "height": size[1]}, accept_downloads=True)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(f"{email}: PAGEERROR {e}"))
    page.on("console", lambda m: errors.append(f"{email}: {m.text}") if m.type == "error" and "401" not in m.text else None)
    page.on("request", lambda r: None if r.url.startswith((BASE, WEBSITE, "data:", "blob:")) else outside.add(r.url.split("?")[0]))
    page.goto(BASE + "/sign-in")
    page.get_by_label("Work email").fill(email)
    page.get_by_role("button", name=re.compile("send me a code", re.I)).click()
    page.get_by_label("6-digit code").fill(CODE)
    page.get_by_role("button", name=re.compile("^sign in", re.I)).click()
    box = page.get_by_label("Code from your authenticator app")
    box.wait_for(timeout=8000)
    box.fill(CODE)
    page.get_by_role("button", name=re.compile("sign in", re.I)).click()
    page.wait_for_url(re.compile(r"/(staff)?$"), timeout=15000)
    return ctx, page

def step(name): print("OK ", name, flush=True)

def live(page, text, what, limit=4.0):
    """What one person does must show on the other person's screen at once, through the live connection.
    If that connection is refused, the portal quietly asks every 10 seconds instead, and this check says so."""
    start = time.time()
    expect(page.get_by_text(text).first).to_be_visible(timeout=15000)
    took = time.time() - start
    if took > limit:
        sys.exit(f"Live updates are not connected: {what} took {took:.1f} seconds, so the page fell back to asking every "
                 f"10 seconds. The API accepts the live connection only from PORTAL_URL and CORS_ORIGINS; they must contain "
                 f"{BASE}. The API's log says \"Live connection refused\" when they do not.")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-first-run", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", "--disable-features=OptimizationHints,MediaRouter"])

    # 1. An employee asks for help with a screenshot.
    ectx, emp = sign_in(browser, "m.chen@sampleclient.example")
    expect(emp.get_by_role("heading", name=re.compile("Good (morning|afternoon|evening), M"))).to_be_visible()
    assert emp.get_by_role("link", name="Overview").count() == 0 and emp.get_by_role("link", name="Users").count() == 0, "employee menu shows manager pages"
    emp.goto(BASE + "/overview"); expect(emp.get_by_text("We could not find that page")).to_be_visible()
    emp.goto(BASE + "/requests/new")
    emp.get_by_role("radio", name=re.compile("^Printer")).click()
    emp.get_by_label("What is happening?").fill("The printer on floor 2 prints blank pages. It started after lunch.")
    emp.get_by_role("switch", name="My work has stopped").click()
    emp.locator("input[type=file]").first.set_input_files({"name": "printer.png", "mimeType": "image/png", "buffer": png()})
    expect(emp.get_by_text(re.compile("Ready"))).to_be_visible(timeout=10000)
    emp.screenshot(path=f"{SHOTS}/01-new-request.png", full_page=True)
    emp.get_by_role("button", name=re.compile("send request", re.I)).click()
    emp.wait_for_url(re.compile(r"/requests/[0-9a-f-]{36}$"))
    expect(emp.get_by_role("heading", name="The printer on floor 2 prints blank pages")).to_be_visible()
    expect(emp.get_by_text("We have your request and your photo")).to_be_visible()
    number = re.search(r"Request #(\d+)", emp.locator("main header").inner_text(), re.I).group(1)
    ticket_url = emp.url
    step(f"employee sent request #{number} with a photo")

    # 2. The service desk takes it, answers, resolves.
    sctx, staff = sign_in(browser, TECHNICIAN)
    first = staff.locator("a[href^='/staff/requests/']").first
    expect(first).to_contain_text(f"#{number}")                       # urgent, so it is first
    expect(first).to_contain_text("Urgent")
    staff.screenshot(path=f"{SHOTS}/02-staff-queue.png", full_page=True)
    first.click()
    staff.get_by_role("button", name="Assign to me").click()
    expect(staff.get_by_text("This request is yours.")).to_be_visible()
    staff.get_by_label("Reply to the client").fill("Hi, I have your request. I am checking the toner now.")
    staff.get_by_role("button", name="Send message").click()
    expect(staff.get_by_text("I am checking the toner now.")).to_be_visible()
    staff.get_by_label("Add a note").fill("INTERNAL: toner was empty, ordered two spares")
    staff.get_by_role("button", name="Save note").click()
    expect(staff.get_by_text("INTERNAL: toner was empty")).to_be_visible()
    staff.screenshot(path=f"{SHOTS}/03-staff-request.png", full_page=True)
    step("staff assigned, replied, wrote an internal note")

    # The employee sees the reply live, and never the internal note.
    expect(emp.get_by_text("I am checking the toner now.")).to_be_visible(timeout=15000)
    expect(emp.get_by_text(f"{TECHNICIAN_NAME}, Service Desk").first).to_be_visible()
    assert "INTERNAL" not in emp.content(), "internal note leaked to the client page"
    emp.get_by_label("Write a message").fill("Thank you!")
    emp.get_by_role("button", name="Send message").click()
    live(staff, "Thank you!", "the client's chat message on the staff screen")
    emp.screenshot(path=f"{SHOTS}/04-client-request-chat.png", full_page=True)
    step("chat works both ways, at once (live connection); internal note stays internal")

    staff.get_by_label("Status").select_option("resolved")
    staff.get_by_label("Line for the client").fill("Replaced the toner")
    staff.get_by_role("button", name="Update", exact=True).click()
    live(emp, "We marked this as resolved", "the status change on the client's screen")
    emp.get_by_role("button", name="It works now").click()
    expect(emp.get_by_role("heading", name="How did we do?")).to_be_visible()
    emp.get_by_role("radio", name=re.compile("5 of 5")).click()
    emp.get_by_label("Anything you want to add?").fill("Fast and friendly.")
    emp.get_by_role("button", name="Send rating").click()
    expect(emp.get_by_text("Thank you for your rating.")).to_be_visible()
    expect(emp.get_by_text("You confirmed that it works")).to_be_visible()
    emp.screenshot(path=f"{SHOTS}/05-client-closed.png", full_page=True)
    step("resolved -> It works now -> rating")

    # 3. The employee reports a suspicious email.
    emp.goto(BASE + "/security/report")
    emp.get_by_label("Who sent it?").fill("billing@micros0ft-support.example")
    emp.get_by_label("Subject of the email").fill("Your mailbox is full")
    emp.get_by_role("switch", name="I entered my password").click()
    emp.get_by_role("button", name=re.compile("send report", re.I)).click()
    expect(emp.get_by_role("heading", name="Good catch")).to_be_visible()
    expect(emp.get_by_text("You entered your password. Please call the service desk now")).to_be_visible()
    emp.screenshot(path=f"{SHOTS}/06-good-catch.png")
    staff.goto(BASE + "/staff/security")
    expect(staff.locator("a[href^='/staff/requests/']").first).to_contain_text("Suspicious email: Your mailbox is full")
    step("phishing report -> Good catch -> staff security queue")

    # 4. The manager approves, reads the overview, downloads the monthly report.
    mctx, mgr = sign_in(browser, "sarah.patel@sampleclient.example")
    mgr.goto(BASE + "/approvals")
    card = mgr.locator("article", has_text="Jordan Lee, Finance")
    mgr.get_by_role("heading", name="Approvals").first.wait_for(timeout=15000); mgr.wait_for_load_state("networkidle")
    if card.count() == 0:
        sys.exit("The sample data is not fresh: the approval for Jordan Lee has already been decided. "
                 "Restart the demo API (sample data in memory) or run `make seed-demo`, then run this check again.")
    card.get_by_role("button", name="Approve").click()
    expect(mgr.get_by_text("Approved. The service desk can start now.")).to_be_visible()
    expect(mgr.locator("article", has_text="Jordan Lee, Finance")).to_have_count(0)
    staff.goto(BASE + "/staff")
    expect(staff.get_by_text("New laptop for J. Lee").first).to_be_visible()      # now in the queue
    mgr.goto(BASE + "/overview")
    expect(mgr.get_by_text("Requests resolved")).to_be_visible()
    with mgr.expect_download(timeout=30000) as dl:
        mgr.get_by_role("button", name=re.compile("Monthly report")).click()
    path = dl.value.path(); data = open(path, "rb").read()
    assert data[:5] == b"%PDF-" and len(data) > 5000, "monthly report is not a PDF"
    assert dl.value.suggested_filename.startswith("monthly-service-report-"), dl.value.suggested_filename
    mgr.screenshot(path=f"{SHOTS}/07-overview.png", full_page=True)
    step(f"approval, overview, monthly report PDF ({len(data)} bytes)")

    # 5. Documents download is a PDF, and the event seat + calendar file work.
    mgr.goto(BASE + "/documents")
    with mgr.expect_download(timeout=30000) as dl:
        mgr.get_by_role("button", name="Download").first.click()
    assert open(dl.value.path(), "rb").read()[:5] == b"%PDF-"
    mgr.goto(BASE + "/news")
    mgr.get_by_role("tab", name=re.compile("Webinars and events")).click()
    mgr.get_by_role("button", name="Save my seat").first.click()
    expect(mgr.get_by_text("Your seat is saved").first).to_be_visible()
    with mgr.expect_download(timeout=15000) as dl:
        mgr.get_by_role("button", name="Add to calendar").first.click()
    assert "BEGIN:VCALENDAR" in open(dl.value.path()).read()
    step("document download, Save my seat, calendar file")

    # 6. An account manager publishes a notice; the client sees it at once.
    actx, am = sign_in(browser, ACCOUNT_MANAGER)
    am.goto(BASE + "/staff/publish")
    am.get_by_role("button", name=re.compile("new notice", re.I)).click()
    dlg = am.get_by_role("dialog")
    dlg.get_by_label("Title").fill("Phone lines move to a new provider on Friday")
    dlg.get_by_label("Text").fill("Calls keep working. You do not need to do anything.")
    dlg.get_by_role("button", name="Publish now").click()
    am.screenshot(path=f"{SHOTS}/08-publish-notice.png")
    dlg.get_by_role("button", name="Publish", exact=True).click()
    expect(am.get_by_text("Published. The audience has been told.")).to_be_visible()
    mgr.goto(BASE + "/")
    expect(mgr.get_by_text("Phone lines move to a new provider on Friday").first).to_be_visible(timeout=15000)
    role = am.evaluate("fetch('/api/v1/me').then((r) => r.json()).then((me) => me.user.role)")
    if role == "account_manager":     # in a named demo an administrator may stand in, and an administrator has it
        assert am.get_by_role("link", name="Audit log").count() == 0, "account manager sees the audit log"
    step("publish a notice -> the client's Home shows it")

    # 7. Knowledge base search and instant answer; settings; users.
    mgr.goto(BASE + "/kb")
    mgr.get_by_label("Search the knowledge base").fill("reset password")
    mgr.get_by_role("button", name="Get an answer").click()
    expect(mgr.get_by_text("From your company knowledge base")).to_be_visible()
    expect(mgr.get_by_role("heading", name="Reset my password").first).to_be_visible()
    mgr.goto(BASE + "/users")
    mgr.get_by_role("button", name="Add a user").click()
    d = mgr.get_by_role("dialog")
    d.get_by_label("Full name").fill("Taylor Brooks"); d.get_by_label("Work email").fill("taylor.brooks@sampleclient.example")
    d.get_by_role("button", name="Send invitation").click()
    expect(mgr.get_by_text("Invitation sent.")).to_be_visible()
    expect(mgr.get_by_text("taylor.brooks@sampleclient.example")).to_be_visible()
    step("instant answer, invite a user")

    # 8. Small screen (360 px): menu drawer and the request form fit.
    small = browser.new_context(viewport={"width": 360, "height": 740}, storage_state=mctx.storage_state())
    sp = small.new_page(); sp.goto(BASE + "/")
    expect(sp.get_by_role("heading", name=re.compile("Good (morning|afternoon|evening), Sarah"))).to_be_visible()
    wide = sp.evaluate("document.documentElement.scrollWidth")
    assert wide <= 361, f"Home is wider than the screen at 360 px: {wide}"
    sp.get_by_role("button", name="Open the menu").click()
    expect(sp.get_by_role("dialog", name="Menu").get_by_role("link", name="Requests")).to_be_visible()
    sp.screenshot(path=f"{SHOTS}/09-small-menu.png")
    sp.get_by_role("dialog", name="Menu").get_by_role("link", name="Requests").click()
    for path in ("/requests/new", "/approvals", "/security", "/overview", "/documents", "/kb", "/news", "/users", "/settings", ticket_url.replace(BASE, "")):
        sp.goto(BASE + path); sp.wait_for_load_state("networkidle")
        w = sp.evaluate("document.documentElement.scrollWidth")
        assert w <= 361, f"{path} is wider than the screen at 360 px: {w}"
        expect(sp.get_by_test_id("sample-strip")).to_be_visible()      # sample data is labelled on every page, also on a phone
        expect(sp.get_by_test_id("sample-strip")).to_have_text("Sample data")
        # ... once: on a narrow screen the label is on its own line and not also squeezed into the top bar.
        # (A page may still label its own sample numbers; this is about the bar at the top.)
        top_bar = sp.locator("header.sticky").first
        assert top_bar.get_by_text("Sample data", exact=True).locator("visible=true").count() == 0, f"{path}: the label is also in the top bar at 360 px"
    sp.goto(BASE + "/"); sp.wait_for_load_state("networkidle"); sp.screenshot(path=f"{SHOTS}/10-small-home.png", full_page=True)
    step("360 px wide: no page scrolls sideways")

    # 9. Sign out ends the session.
    mgr.get_by_role("button", name=re.compile("Account menu")).click()
    mgr.get_by_role("menuitem", name="Sign out").click()
    expect(mgr.get_by_role("heading", name="Sign in")).to_be_visible()
    mgr.goto(BASE + "/requests"); expect(mgr.get_by_role("heading", name="Sign in")).to_be_visible()
    step("sign out")
    browser.close()

real = [e for e in dict.fromkeys(errors) if "Failed to load resource" not in e]
print("CONSOLE ERRORS:" if real else "no console errors", *real[:15], sep="\n  ")
print("REQUESTS TO OTHER SITES:" if outside else "no request left the portal", *sorted(outside)[:15], sep="\n  ")
if real or outside:
    sys.exit(1)
