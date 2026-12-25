// Starts the real desktop app against a running portal and checks its safety settings.
//   CLIENT_PORTAL_URL=http://127.0.0.1:5173 xvfb-run -a npm run test:smoke        (Linux, no screen)
//   set CLIENT_PORTAL_URL=http://127.0.0.1:5173 && npm run test:smoke             (Windows)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { _electron: electron } = require("playwright-core");

const PORTAL = (process.env.CLIENT_PORTAL_URL || "http://127.0.0.1:5173").replace(/\/+$/, "");

// Every start gets its own empty profile folder, so a sign-in from an earlier run (or from the
// developer's own use of the app) can never change what a test sees. The folder is removed afterwards.
async function launch(portalUrl) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "client-desktop-test-"));
  const app = await electron.launch({ args: [path.join(__dirname, ".."), "--no-sandbox", `--user-data-dir=${profile}`], env: { ...process.env, CLIENT_PORTAL_URL: portalUrl } });
  profiles.set(app, profile);
  return app;
}
const profiles = new Map();

// Closing the window only sends the app to the tray, so the test ends the program itself.
async function stop(app) {
  const ended = new Promise((resolve) => app.process().once("exit", resolve));
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  await Promise.race([ended, new Promise((resolve) => setTimeout(resolve, 5000))]);
  fs.rmSync(profiles.get(app), { recursive: true, force: true });
  profiles.delete(app);
}

test("the desktop app shows the portal in a locked-down window", { timeout: 90_000 }, async () => {
  const app = await launch(PORTAL);
  try {
    // Links to the outside are recorded instead of opening a browser on the test machine.
    await app.evaluate(({ shell }) => { global.opened = []; shell.openExternal = async (url) => { global.opened.push(url); }; });
    const page = await app.firstWindow();
    await page.waitForSelector("input[type=email]", { timeout: 30_000 });                     // the portal's sign-in page
    assert.ok(page.url().startsWith(PORTAL));

    const prefs = await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const p = win.webContents.getLastWebPreferences();
      return { contextIsolation: p.contextIsolation, sandbox: p.sandbox, nodeIntegration: p.nodeIntegration, webSecurity: p.webSecurity, webviewTag: p.webviewTag, title: win.getTitle() };
    });
    assert.deepEqual(prefs, { contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, webviewTag: false, title: "Intrinsic Technology Group" });

    // The page gets the small bridge and nothing of Node.js.
    const seen = await page.evaluate(() => ({ bridge: Object.keys(window.clientDesktop).sort(), require: typeof window.require, process: typeof window.process, version: window.clientDesktop.version }));
    assert.deepEqual(seen.bridge, ["captureScreen", "notify", "onNavigate", "platform", "retry", "setBadge", "version"]);
    assert.equal(seen.require, "undefined");
    assert.equal(seen.process, "undefined");
    assert.match(seen.version, /^\d+\.\d+\.\d+$/);

    // Leaving the portal is refused; the link goes to the computer's browser instead.
    await page.evaluate(() => { window.location.href = "https://example.com/somewhere"; });
    await page.waitForTimeout(1000);
    assert.ok(page.url().startsWith(PORTAL), "the window left the portal");
    const popup = await page.evaluate(() => window.open("https://example.com/popup") === null);
    assert.equal(popup, true, "a new window was opened");
    await page.evaluate(() => { window.location.href = "file:///etc/hostname"; });
    await page.waitForTimeout(500);
    assert.ok(page.url().startsWith(PORTAL));
    const opened = await app.evaluate(() => global.opened);
    assert.deepEqual(opened, ["https://example.com/somewhere", "https://example.com/popup"]);      // never the file link

    // Permissions: location, camera and screen sharing are refused.
    const denied = await page.evaluate(async () => {
      const location = await new Promise((resolve) => navigator.geolocation.getCurrentPosition(() => resolve("granted"), () => resolve("denied"), { timeout: 3000 }));
      const camera = await navigator.mediaDevices.getUserMedia({ video: true }).then(() => "granted", () => "denied");
      const share = await navigator.mediaDevices.getDisplayMedia({ video: true }).then(() => "granted", () => "denied");
      return { location, camera, share };
    });
    assert.deepEqual(denied, { location: "denied", camera: "denied", share: "denied" });

    // "Get help now" from the tray or the shortcut opens the request form inside the portal, without a reload.
    await page.evaluate(() => { window.clientDesktop.onNavigate((p) => { window.lastDesktopPath = p; }); });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send("desktop:navigate", "/requests/new"));
    await page.waitForFunction(() => window.lastDesktopPath === "/requests/new", null, { timeout: 5000 });

    // Closing the window keeps the app running in the tray.
    const stillThere = await app.evaluate(({ BrowserWindow }) => { const win = BrowserWindow.getAllWindows()[0]; win.close(); return { windows: BrowserWindow.getAllWindows().length, visible: win.isVisible() }; });
    assert.deepEqual(stillThere, { windows: 1, visible: false });
  } finally {
    await stop(app);
  }
});

test("without a connection the app shows its own page and can try again", { timeout: 90_000 }, async () => {
  const app = await launch("http://127.0.0.1:59999");
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("#retry", { timeout: 30_000 });
    assert.equal(await page.textContent("h1"), "No connection");
    assert.ok(page.url().startsWith("file://"));
  } finally {
    await stop(app);
  }
});

// Needs a demo server with sample accounts: DEMO_CODE is the value of DEMO_FIXED_CODE there.
test("a picture of the screen is attached to a request", { timeout: 120_000, skip: !process.env.DEMO_CODE && "set DEMO_CODE to run this against a demo server" }, async () => {
  const app = await launch(PORTAL);
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("input[type=email]", { timeout: 30_000 });
    await page.fill("input[type=email]", "r.gomez@sampleclient.example");
    await page.click("button[type=submit]");
    for (let step = 0; step < 2; step++) {                                             // the email code, then the second step
      await page.waitForSelector("input[autocomplete=one-time-code]");
      await page.fill("input[autocomplete=one-time-code]", process.env.DEMO_CODE);
      await page.click("button[type=submit]");
      await page.waitForTimeout(1200);
      if (!(await page.locator("input[autocomplete=one-time-code]").count())) break;
    }
    await page.waitForSelector("text=Get help now", { timeout: 20_000 });
    // The tray's "Get help now" opens the form inside the signed-in portal.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send("desktop:navigate", "/requests/new"));
    await page.waitForSelector("text=Add a picture of my screen", { timeout: 15_000 });
    await page.click("text=Add a picture of my screen");
    await page.waitForSelector("text=/^Ready/", { timeout: 30_000 });                  // the picture was taken and uploaded
    const name = await page.locator("text=/^screen-.*\\.jpg$/").first().textContent();
    assert.match(name, /^screen-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.jpg$/);
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), true);   // the window came back
  } finally {
    await stop(app);
  }
});
