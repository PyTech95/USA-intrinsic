"""Keyboard check of the portal and the staff console against a local demo (sample data only).

It walks through every page with the Tab key alone, the way a person without a mouse does, and checks:

  1. Everything that takes the focus can be seen and shows a focus mark (an outline, or for a
     text field its border and ring).
  2. The mark stands out from what is behind it by at least 3:1 (WCAG 2.1, 1.4.11).
  3. On a signed-in page the first stop is the link "Skip to the content".
  4. A dialog takes the focus, Tab stays inside it, Escape closes it, and the focus goes back
     to the button that opened it. Three kinds are tried: the picture viewer, a form dialog
     and the menu on a narrow screen.
  5. A row of tabs is one stop; the arrow keys move between the tabs, and every tab's content
     is walked as well.

    API (demo mode)   : http://127.0.0.1:8100      DEMO_MODE=true DEMO_FIXED_CODE=<code>
    portal            : http://127.0.0.1:5173      (make dev-portal)
    run               : DEMO_CODE=<code> python3 scripts/keyboard_check.py [portal address]

The demo code comes from the environment and is never written into the repository.
This is not a replacement for a person trying the pages with a screen reader.
"""
import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("PORTAL_URL", "http://127.0.0.1:5173")
CODE = os.environ.get("DEMO_CODE", "")
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
if not CODE:
    sys.exit("Set DEMO_CODE to the demo code of your local or staging demo server.")
ARGS = ["--no-sandbox", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-first-run", "--no-proxy-server",
        "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]

CLIENT_PAGES = ("/", "/requests", "/requests/new", "/approvals", "/security", "/security/report", "/news", "/kb", "/documents", "/overview",
                "/devices", "/users", "/settings", "/settings/devices")
NARROW_PAGES = ("/", "/requests", "/requests/new")
STAFF_PAGES = ("/staff", "/staff/inbox", "/staff/security", "/staff/approvals", "/staff/orgs", "/staff/users", "/staff/publish", "/staff/reports",
               "/staff/audit", "/staff/settings")

# Runs in the page: what has the focus, how is it marked, and what is painted behind the mark?
FOCUS_INFO = r"""() => {
  const el = document.activeElement; if (!el || el === document.body) return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a)).concat([1]); };
  const layers = []; let n = el.parentElement, picture = false;
  while (n) { const s = getComputedStyle(n); if (s.backgroundImage && s.backgroundImage !== 'none') picture = true; const c = rgba(s.backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] >= 0.999) break; } n = n.parentElement; }
  let bg = [255, 255, 255, 1]; for (const c of layers.reverse()) bg = over(c, bg);
  const s = getComputedStyle(el); const r = el.getBoundingClientRect();
  const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('name') || el.getAttribute('type') || '').trim().replace(/\s+/g, ' ').slice(0, 46);
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const outlined = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
  const bordered = parseFloat(s.borderTopWidth) > 0 && s.boxShadow !== 'none';
  const mark = outlined ? over(rgba(s.outlineColor), bg) : over(rgba(s.borderTopColor), bg);
  if (!window.__seen) window.__seen = new WeakSet(); const again = window.__seen.has(el); window.__seen.add(el);
  return { tag: el.tagName.toLowerCase(), name, again, shown: r.width > 0 && r.height > 0, outlined, bordered, picture,
           ratio: Math.round(ratio(mark, bg) * 100) / 100, mark: mark.slice(0, 3).map(Math.round).join(','), bg: bg.slice(0, 3).map(Math.round).join(',') };
}"""
IN_DIALOG = "() => !!(document.activeElement && document.activeElement.closest('[role=dialog]'))"
FOCUS_NAME = "() => (document.activeElement && (document.activeElement.getAttribute('aria-label') || document.activeElement.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 40)) || ''"

TAB_NAMES = "() => [...document.querySelectorAll('main [role=tablist]:first-of-type [role=tab]')].map((t) => t.innerText.trim().replace(/\\s+/g, ' '))"
SELECTED_TAB = "() => { const t = document.querySelector('main [role=tablist] [role=tab][aria-selected=true]'); return t ? t.innerText.trim().replace(/\\s+/g, ' ') : ''; }"

problems = []
totals = {"pages": 0, "stops": 0, "weakest": 99.0, "tabs": 0}


def walk(page, label, limit=400):
    """Press Tab until the focus comes back to something already visited. Returns the stops."""
    # Measure the finished state of each mark, not a colour half-way through a fade.
    page.add_style_tag(content="*,*::before,*::after{transition:none!important}")
    # Start from the top of the page, wherever the focus was before (a browser continues from the last focused place).
    page.evaluate("""() => { window.__seen = new WeakSet(); const b = document.body, had = b.getAttribute('tabindex');
      b.setAttribute('tabindex', '-1'); b.focus(); b.blur(); if (had === null) b.removeAttribute('tabindex'); else b.setAttribute('tabindex', had);
      window.scrollTo(0, 0); }""")
    stops = []
    for _ in range(limit):
        page.keyboard.press("Tab")
        page.wait_for_timeout(45)
        info = page.evaluate(FOCUS_INFO)
        if info is None or info["again"]:
            break
        stops.append(info)
        where = f"<{info['tag']}> {info['name']!r}"
        if not info["shown"]:
            problems.append(f"{label}: the focus is on something that cannot be seen: {where}")
        elif not (info["outlined"] or info["bordered"]):
            problems.append(f"{label}: no focus mark on {where}")
        elif info["ratio"] < 3 and not info["picture"]:
            problems.append(f"{label}: the focus mark ({info['mark']}) on its background ({info['bg']}) is only {info['ratio']}:1 at {where}")
    weakest = min((s["ratio"] for s in stops if not s["picture"]), default=99.0)
    totals["pages"] += 1
    totals["stops"] += len(stops)
    totals["weakest"] = min(totals["weakest"], weakest)
    print(f"OK  {label:46} {len(stops):3} stops, weakest focus mark {weakest:5.2f}:1" if stops else f"??  {label:46} nothing took the focus", flush=True)
    if not stops:
        problems.append(f"{label}: nothing on the page took the focus")
    return stops


def sign_in(browser, email, size):
    ctx = browser.new_context(viewport={"width": size[0], "height": size[1]})
    page = ctx.new_page()
    page.goto(BASE + "/sign-in")
    page.get_by_label("Work email").fill(email)
    page.get_by_role("button", name=re.compile("send me a code", re.I)).click()
    page.get_by_label("6-digit code").fill(CODE)
    page.get_by_role("button", name=re.compile("^sign in", re.I)).click()
    box = page.get_by_label("Code from your authenticator app")
    box.wait_for(timeout=15000)
    box.fill(CODE)
    page.get_by_role("button", name=re.compile("sign in", re.I)).click()
    page.wait_for_url(re.compile(r"/(staff)?$"), timeout=20000)
    page.wait_for_timeout(900)
    return ctx, page


def other_tabs(page, label):
    """If the page has a row of tabs: go through them with the arrow keys and walk each one's content."""
    names = page.evaluate(TAB_NAMES)
    if len(names) < 2:
        return
    stops_in_row = page.evaluate("() => document.querySelectorAll('main [role=tablist]:first-of-type [role=tab][tabindex=\"0\"]').length")
    if stops_in_row != 1:
        problems.append(f"{label}: the row of tabs has {stops_in_row} Tab stops, not one")
    for name in names[1:]:
        page.locator("main [role=tablist]").first.locator("[role=tab][aria-selected=true]").focus()
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(700)
        now = page.evaluate(SELECTED_TAB)
        if now != name:
            problems.append(f"{label}: the right arrow key should open the tab {name!r}, but {now!r} is open")
            return
        totals["tabs"] += 1
        walk(page, f"{label} > {name}")


def pages(page, label, paths, skip_link=True):
    for path in paths:
        page.goto(BASE + path)
        page.wait_for_timeout(1100)
        if page.get_by_text("We could not find that page").count():
            problems.append(f"{label} {path}: this address shows the 'not found' page; correct the list in this script")
            continue
        short = re.sub(r"[0-9a-f]{8}-[0-9a-f-]{27}", "<id>", path)
        stops = walk(page, f"{label} {short}")
        if skip_link and stops and "skip to the content" not in stops[0]["name"].lower():
            problems.append(f"{label} {short}: the first stop is {stops[0]['name']!r}, not the link \"Skip to the content\"")
        other_tabs(page, f"{label} {short}")


def dialog(page, label, opener, back_on):
    """Open with Enter, try to leave with Tab, close with Escape, and see where the focus lands."""
    opener.focus()
    page.keyboard.press("Enter")
    page.wait_for_timeout(700)
    if not page.locator("[role=dialog]").count():
        problems.append(f"{label}: Enter did not open the dialog")
        return
    inside = page.evaluate(IN_DIALOG)
    if not inside:
        problems.append(f"{label}: the focus did not move into the dialog")
    left = 0
    for _ in range(40):
        page.keyboard.press("Tab")
        page.wait_for_timeout(25)
        left += 0 if page.evaluate(IN_DIALOG) else 1
    if left:
        problems.append(f"{label}: Tab left the open dialog {left} times out of 40")
    page.keyboard.press("Escape")
    page.wait_for_timeout(700)
    if page.locator("[role=dialog]").count():
        problems.append(f"{label}: Escape did not close the dialog")
    back = page.evaluate(FOCUS_NAME)
    if back_on.lower() not in back.lower():
        problems.append(f"{label}: after closing, the focus is on {back!r}, not back on {back_on!r}")
    print(f"OK  {label:46} focus moved in: {inside}, Tab left it {left} of 40 times, after Escape the focus is on {back!r}", flush=True)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=ARGS)

    ctx = browser.new_context(viewport={"width": 1360, "height": 900})
    page = ctx.new_page()
    pages(page, "signed out", ("/sign-in", "/account-deletion"), skip_link=False)
    ctx.close()

    ctx, page = sign_in(browser, "sarah.patel@sampleclient.example", (1360, 900))
    pages(page, "manager", CLIENT_PAGES)
    # The picture viewer: the first request of the sample data that has a file.
    with_file = page.evaluate("""async () => {
      const list = await (await fetch('/api/v1/tickets?status=all&limit=50', { credentials: 'include' })).json();
      for (const t of list.items) { const d = await (await fetch('/api/v1/tickets/' + t.id, { credentials: 'include' })).json(); if ((d.attachments || []).length) return t.id; }
      return null; }""")
    if with_file:
        page.goto(BASE + "/requests/" + with_file)
        page.wait_for_timeout(1500)
        walk(page, "manager /requests/<one with a file>")
        tile = page.locator("main button.group").first
        dialog(page, "dialog: picture viewer", tile, tile.inner_text().strip().split("\n")[0][:20])
    else:
        problems.append("picture viewer: no request with a file in the sample data")
    page.goto(BASE + "/users")
    page.wait_for_timeout(1000)
    dialog(page, "dialog: add a user", page.get_by_role("button", name=re.compile("add a user", re.I)).first, "add a user")
    ctx.close()

    ctx, page = sign_in(browser, "r.gomez@sampleclient.example", (390, 844))
    pages(page, "employee, phone width", NARROW_PAGES)
    page.goto(BASE + "/")
    page.wait_for_timeout(900)
    dialog(page, "dialog: menu on a narrow screen", page.get_by_role("button", name="Open the menu"), "Open the menu")
    ctx.close()

    ctx, page = sign_in(browser, os.environ.get("ADMINISTRATOR_EMAIL", "alex.p@staff.sampleclient.example"), (1360, 900))
    # One organization and one request, by their ids in the sample data.
    found = page.evaluate("""async () => {
      const get = async (path) => (await fetch('/api/v1' + path, { credentials: 'include' })).json();
      const orgs = await get('/staff/orgs'); const queue = await get('/staff/queue?limit=5');
      return { org: ((orgs.items || orgs)[0] || {}).id || null, request: ((queue.items || queue)[0] || {}).id || null }; }""")
    extra = tuple(path for path in (found["org"] and f"/staff/orgs/{found['org']}", found["request"] and f"/staff/requests/{found['request']}") if path)
    if len(extra) < 2:
        problems.append("staff: no organization or no request found in the sample data")
    pages(page, "staff", STAFF_PAGES + extra)
    ctx.close()
    browser.close()

print()
if problems:
    counted = {}
    for line in problems:
        counted[line] = counted.get(line, 0) + 1
    print(f"KEYBOARD CHECK FAILED: {len(problems)} problems")
    for line, n in counted.items():
        print("  -", line, f"(x{n})" if n > 1 else "")
    sys.exit(1)
print(f"KEYBOARD CHECK PASSED: {totals['pages']} pages and tabs ({totals['tabs']} tabs opened with the arrow keys), {totals['stops']} focus stops, "
      f"weakest focus mark {totals['weakest']:.2f}:1, 3 dialogs.")
