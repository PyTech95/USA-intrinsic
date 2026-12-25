"""Browser check of the one-address review demo (deploy/render/serve.py). Sample data only.

    run:  DEMO_CODE=<code> python3 scripts/demo_e2e.py [address]      default http://127.0.0.1:10000

It checks what is special about one address for everything:

  1. The start page for reviewers and the phone frame page load without an error, list the sample
     people, and every film, picture and document they point to is there.
  2. The portal and the phone app preview, signed in as two different people in ONE browser, stay
     two people: the app gets its own live updates, and signing out in the app leaves the portal
     signed in. The person in the portal is another employee, who is told nothing about the
     first one's requests: with a manager there, a mix-up would go unnoticed.
  3. The portal's service worker leaves the start page and the phone app alone, also offline.

The journeys through the portal and the app are checked by portal_e2e.py and app_e2e.py,
which run against this address too (see deploy/render/README.md).
The demo code comes from the environment and is never written into the repository.
"""
import json
import os
import re
import sys
import time
import urllib.request

from playwright.sync_api import expect, sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("DEMO_URL", "http://127.0.0.1:10000")).rstrip("/")
API = BASE + "/api/v1"
CODE = os.environ.get("DEMO_CODE", "")
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
ARGS = ["--no-sandbox", "--no-proxy-server", "--disable-background-networking", "--disable-component-update", "--disable-sync",
        "--no-first-run", "--autoplay-policy=no-user-gesture-required", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]
COLLEAGUE, EMPLOYEE = "m.chen@sampleclient.example", "r.gomez@sampleclient.example"
# The technician of the demo. A demo set up for named people (DEMO_STAFF_ACCOUNTS) has other staff:
# name the technician in the environment.
TECHNICIAN = os.environ.get("TECHNICIAN_EMAIL", "michael.r@staff.sampleclient.example")
TECHNICIAN_NAME = os.environ.get("TECHNICIAN_NAME", "Michael R.")
errors = []


def call(path, body=None, token=None, method=None):
    request = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None,
                                     method=method or ("POST" if body is not None else "GET"),
                                     headers={"Content-Type": "application/json", **({"Authorization": "Bearer " + token} if token else {})})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))       # this address only, never through a proxy
    with opener.open(request, timeout=20) as answer:
        return json.loads(answer.read() or b"null")


def api_token(email):
    """Sign in through the API the way a phone does (the service desk's side of the story)."""
    device = {"id": "demo-check-" + email.split("@")[0].replace(".", "-"), "platform": "android", "name": "Demo check"}
    call("/auth/email-code/request", {"email": email})
    answer = call("/auth/email-code/verify", {"email": email, "code": CODE, "device": device})
    if answer["status"] != "signed_in":
        answer = call("/auth/totp/verify", {"challenge_token": answer["challenge_token"], "code": CODE, "device": device})
    return answer["access_token"]


def watch(page, name):
    page.on("pageerror", lambda e: errors.append(f"{name}: PAGEERROR {e}"))
    page.on("console", lambda m: errors.append(f"{name}: {m.text}") if m.type == "error" and "401" not in m.text else None)


def step(text):
    print("OK ", text, flush=True)


def at_once(locator, what, limit=4.0):
    """A live signal shows within a moment. Without it the app only asks again after 10 seconds."""
    start = time.time()
    expect(locator).to_be_visible(timeout=20000)
    took = time.time() - start
    if took > limit:
        sys.exit(f"{what} took {took:.1f} seconds: the phone app did not get its own live signals.")


def main():
    if not CODE:
        sys.exit("Set DEMO_CODE to the demo code of the demo server (the value of DEMO_FIXED_CODE).")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        one_browser = browser.new_context(viewport={"width": 1360, "height": 900})

        # ------------------------------------------------------------- 1. the start page and the phone frame
        review = one_browser.new_page(); watch(review, "start page")
        review.goto(BASE + "/review")
        expect(review.get_by_role("heading", level=1, name="Client app, portal and staff console")).to_be_visible()
        options = review.request.get(API + "/auth/options").json()
        listed, own_address = options["demo_accounts"], options["own_address_accounts"]
        assert "@" not in str([a for a in listed if a["kind"] == "staff" and not a["email"].endswith(".example")]), "a real address is listed"
        expect(review.locator("[data-people] tbody tr:not(.group)")).to_have_count(len(listed), timeout=15000)
        if own_address:      # a demo set up for named people: the page says so, and shows none of their addresses
            expect(review.locator('[data-who="staff"]')).to_have_text("Sign in with your own work email.")
            expect(review.locator("[data-own-address]:visible")).to_have_count(3)
            shown = review.locator("body").inner_text()
            assert not [a for a in shown.split() if "@" in a], "the start page shows an email address"
        else:
            assert len(listed) >= 8 and sum(a["kind"] == "staff" for a in listed) == 3, listed   # the three sample staff
            expect(review.locator('[data-who="staff"]')).to_contain_text(TECHNICIAN_NAME)
            expect(review.locator("[data-own-address]:visible")).to_have_count(0)
        expect(review.locator('[data-who="portal"]')).to_contain_text("Sarah Patel")
        expect(review.locator('[data-who="phone"]')).to_contain_text("R. Gomez")
        assert review.locator("[data-phone-door]").get_attribute("href") == "/review/phone"
        has_media = review.request.get(BASE + "/review/media/manifest.json").status == 200
        if has_media:
            expect(review.locator("[data-films] video")).to_have_count(2)
            expect(review.locator("[data-documents] a.document")).to_have_count(2)
            expect(review.locator("[data-loop]")).to_be_visible()
            review.wait_for_function("() => document.querySelector('[data-loop] video').currentTime > 0.3", timeout=15000)
            review.get_by_role("button", name="Pause").click()
            expect(review.get_by_role("button", name="Play")).to_be_visible()
            assert review.evaluate("() => document.querySelector('[data-loop] video').paused")
        else:
            expect(review.locator("[data-films]")).to_be_hidden(); expect(review.locator("[data-documents]")).to_be_hidden()
            expect(review.locator("[data-loop]")).to_be_hidden()
        linked = review.evaluate("""() => [...document.querySelectorAll('img[src], video[poster], source[src], a.document[href], link[href], script[src]')]
            .map((n) => n.getAttribute('src') || n.getAttribute('poster') || n.getAttribute('href')).filter((u) => u && u.startsWith('/'))""")
        for url in sorted(set(linked)):
            answer = review.request.fetch(BASE + url, method="HEAD")
            assert answer.status == 200, f"{url} answers {answer.status}"
        if has_media:
            part = review.request.get(BASE + "/review/media/phone-app.mp4", headers={"Range": "bytes=1000-1999"})
            assert part.status == 206 and len(part.body()) == 1000, "films cannot be searched: no partial answers"
        narrow = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        small = narrow.new_page(); watch(small, "start page, phone width")
        small.goto(BASE + "/review"); small.wait_for_load_state("networkidle")
        assert small.locator("[data-phone-door]").get_attribute("href") == "/app/", "on a phone the app must open full screen"
        wide = small.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert wide <= 0, f"the start page scrolls sideways by {wide} px at 390 px"
        narrow.close()
        step(f"start page: {'sample clients and own-address staff' if own_address else 'sample people'}, three ways in, {'films and documents' if has_media else 'no films in this copy'}; {len(set(linked))} files answer; no sideways scroll at 390 px")

        # ------------------------------------------------------------- 2. two people in one browser
        portal = one_browser.new_page(); watch(portal, "portal")
        portal.goto(BASE + "/sign-in")
        portal.get_by_label("Work email").fill(COLLEAGUE)
        portal.get_by_role("button", name=re.compile("send me a code", re.I)).click()
        portal.get_by_label("6-digit code").fill(CODE)
        portal.get_by_role("button", name=re.compile("^sign in", re.I)).click()
        box = portal.get_by_label("Code from your authenticator app"); box.wait_for(timeout=8000); box.fill(CODE)
        portal.get_by_role("button", name=re.compile("sign in", re.I)).click()
        expect(portal.get_by_role("heading", name=re.compile("Good (morning|afternoon|evening), M"))).to_be_visible(timeout=15000)

        frame_page = one_browser.new_page(); watch(frame_page, "phone frame")
        frame_page.goto(BASE + "/review/phone")
        expect(frame_page.get_by_role("heading", level=1, name="The client app, as it looks on a phone")).to_be_visible()
        app = frame_page.frame_locator('iframe[title="Phone app preview"]')
        tid = lambda name: app.locator(f'[data-testid="{name}"]:visible').first    # noqa: E731
        tid("start-email").click(timeout=30000)
        tid("email").fill(EMPLOYEE); tid("send-code").click()
        tid("code").fill(CODE); tid("verify-code").click()
        frame_page.wait_for_timeout(1200)
        if tid("verify-totp").count():
            tid("code").fill(CODE); tid("verify-totp").click()
        tid("get-help").wait_for(timeout=20000)
        expect(app.get_by_text(re.compile("Good (morning|afternoon|evening), R")).first).to_be_visible()   # R. Gomez, not the colleague
        tid("get-help").click(); tid("category-printer").click()
        tid("description").fill("The printer in the meeting room prints blank pages.")
        tid("send-request").click()
        expect(app.get_by_text("Progress").locator("visible=true").first).to_be_visible(timeout=15000)
        inner = next(f for f in frame_page.frames if "/app" in f.url and "/requests/" in f.url)
        ticket_id = inner.url.rstrip("/").split("/")[-1]
        staff = api_token(TECHNICIAN)
        detail = call(f"/tickets/{ticket_id}", token=staff)
        assert detail["source"] == "app" and detail["requester"]["name"] == "R. Gomez", detail["requester"]
        call(f"/staff/tickets/{ticket_id}/assign-me", {}, token=staff)
        at_once(app.get_by_text(TECHNICIAN_NAME).locator("visible=true").first, "The technician's name on the request")
        tid("open-chat").click()
        call(f"/tickets/{ticket_id}/messages", {"text": "Please switch the printer off and on again."}, token=staff)
        at_once(app.get_by_text("Please switch the printer off and on again.").locator("visible=true").first, "The technician's message")
        step("the phone app, signed in as one employee beside a colleague's portal, gets its own live updates")

        inner.evaluate("(p) => { history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }", "/app/more")
        frame_page.wait_for_timeout(900)
        tid("sign-out").scroll_into_view_if_needed(); tid("sign-out").click()
        tid("start-email").wait_for(timeout=15000)
        portal.reload()
        expect(portal.get_by_role("heading", name=re.compile("Good (morning|afternoon|evening), M"))).to_be_visible(timeout=15000)
        # Asked from inside the page, so the browser's own cookie rules apply (also on a host with secure cookies).
        me = portal.evaluate("() => fetch('/api/v1/me').then((r) => r.ok ? r.json() : { user: { email: 'status ' + r.status } })")
        assert me["user"]["email"] == COLLEAGUE, f"signing out in the app signed the portal out ({me['user']['email']})"
        step("signing out in the phone app leaves the portal signed in")

        # ------------------------------------------------------------- 3. the service worker keeps to the portal
        portal.wait_for_function("() => navigator.serviceWorker && navigator.serviceWorker.controller", timeout=20000)
        portal.reload(); portal.wait_for_load_state("networkidle")              # a second load: the portal's files are now kept
        portal.goto(BASE + "/review")
        expect(portal.get_by_role("heading", level=1, name="Client app, portal and staff console")).to_be_visible()
        portal.goto(BASE + "/app/")
        expect(portal.get_by_text("Support, security and reports for your business").first).to_be_visible(timeout=30000)
        one_browser.set_offline(True)
        portal.goto(BASE + "/requests")                                          # a portal page: the kept shell answers
        assert portal.title() == "Intrinsic Technology Group client portal", portal.title()
        try:
            portal.goto(BASE + "/review")                                        # not a portal page: nothing may answer for it
            sys.exit("Offline, the service worker answered for the start page with the portal's shell.")
        except Exception as problem:                                             # noqa: BLE001 - the browser's own "no connection"
            if "ERR_INTERNET_DISCONNECTED" not in str(problem):
                raise
        one_browser.set_offline(False)
        step("the portal's service worker leaves the start page and the phone app alone, also offline")

        # ------------------------------------------------------------- headers of the three kinds of page
        rules = {path: review.request.get(BASE + path).headers.get("content-security-policy", "") for path in ("/", "/app/", "/review")}
        assert "frame-ancestors 'none'" in rules["/"] and "frame-ancestors 'self'" in rules["/app/"] and "frame-src 'self'" in rules["/review"], rules
        assert review.request.get(BASE + "/robots.txt").text().strip().endswith("Disallow: /")
        assert review.request.get(BASE + "/review/static/../serve.py").status == 404
        step("page rules: the portal cannot be framed, the app only by this address, search engines are asked to stay out")
        browser.close()

    real = [e for e in dict.fromkeys(errors) if "Failed to load resource" not in e and "ERR_INTERNET_DISCONNECTED" not in e]
    print("CONSOLE ERRORS:" if real else "no console errors", *real[:15], sep="\n  ")
    if real:
        sys.exit(1)
    print("ONE-ADDRESS DEMO CHECK PASSED")


if __name__ == "__main__":
    main()
