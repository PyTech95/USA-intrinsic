// The safety rules of the desktop app, tested without starting it.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readConfig, isPortal, mayShowInWindow, mayOpenOutside, mayUsePermission, safePath } = require("../src/policy");

const config = readConfig({ portalUrl: "https://portal.example.test/", signInHosts: ["login.microsoftonline.com"] });

test("the portal address must be https, except on the developer's own computer", () => {
  assert.equal(config.portalUrl, "https://portal.example.test");
  assert.equal(readConfig({ portalUrl: "https://portal.example.test" }, { CLIENT_PORTAL_URL: "http://127.0.0.1:5173" }).portalUrl, "http://127.0.0.1:5173");
  assert.throws(() => readConfig({ portalUrl: "http://portal.example.test" }), /https/);
  assert.throws(() => readConfig({ portalUrl: "" }));
  assert.throws(() => readConfig({ portalUrl: "javascript:alert(1)" }));
});

test("only the portal counts as the portal", () => {
  assert.ok(isPortal(config, "https://portal.example.test/requests/new?type=visit"));
  for (const url of ["https://portal.example.test.evil.test/", "https://evil.test/?https://portal.example.test", "http://portal.example.test/", "https://portal.example.test:8443/", "file:///C:/x.html", "not a url", ""]) {
    assert.equal(isPortal(config, url), false, url);
  }
});

test("the window shows the portal and the listed sign-in pages, nothing else", () => {
  assert.ok(mayShowInWindow(config, "https://portal.example.test/"));
  assert.ok(mayShowInWindow(config, "https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize?x=1"));
  for (const url of ["https://example.com/", "http://login.microsoftonline.com/", "https://login.microsoftonline.com.evil.test/", "file:///etc/passwd", "javascript:alert(1)", "data:text/html,hi", "about:blank"]) {
    assert.equal(mayShowInWindow(config, url), false, url);
  }
});

test("only web, mail and phone links are handed to the computer", () => {
  for (const url of ["https://intrinsicamerica.com/blog/x", "mailto:someone@example.test", "tel:+12125550100"]) assert.ok(mayOpenOutside(url), url);
  for (const url of ["http://example.com/", "file:///C:/Windows/System32/calc.exe", "ms-msdt:/id", "javascript:alert(1)", "smb://server/share", "", "nonsense"]) assert.equal(mayOpenOutside(url), false, url);
});

test("the portal may show notifications; nobody gets the camera, microphone, location or screen", () => {
  assert.ok(mayUsePermission(config, "notifications", "https://portal.example.test/"));
  assert.ok(mayUsePermission(config, "clipboard-sanitized-write", "https://portal.example.test/requests"));
  for (const permission of ["media", "geolocation", "display-capture", "clipboard-read", "midi", "usb", "serial", "hid", "openExternal", "fileSystem"]) {
    assert.equal(mayUsePermission(config, permission, "https://portal.example.test/"), false, permission);
  }
  assert.equal(mayUsePermission(config, "notifications", "https://login.microsoftonline.com/"), false);
  assert.equal(mayUsePermission(config, "notifications", "https://evil.test/"), false);
});

test("'open this screen' accepts paths inside the portal only", () => {
  assert.equal(safePath("/requests/new"), "/requests/new");
  assert.equal(safePath("/requests/7f36-ab/chat"), "/requests/7f36-ab/chat");
  assert.equal(safePath("/requests/new?type=visit"), "/requests/new?type=visit");
  for (const bad of ["//evil.test/x", "https://evil.test/", "javascript:alert(1)", "/a b", "/<script>", "", null, undefined, 5]) assert.equal(safePath(bad), "/", String(bad));
});
