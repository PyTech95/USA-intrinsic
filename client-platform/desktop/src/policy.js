// Where the desktop app may go, and what it may ask the computer for.
// These rules have no dependencies, so they are tested without starting the app.
"use strict";

/** Read the settings: app.config.json, with CLIENT_PORTAL_URL for development. */
function readConfig(file, env = {}) {
  const config = { portalUrl: "", signInHosts: [], helpShortcut: "Control+Shift+F1", ...file };
  const portalUrl = String(env.CLIENT_PORTAL_URL || config.portalUrl || "").replace(/\/+$/, "");
  const url = new URL(portalUrl);                                    // throws on a missing or broken address
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) throw new Error("The portal address must use https.");
  return { portalUrl: url.origin, signInHosts: config.signInHosts.map((h) => String(h).toLowerCase()), helpShortcut: config.helpShortcut };
}

function parse(value) {
  try { return new URL(value); } catch { return null; }
}

/** The portal itself: the only content that gets the app's extra abilities. */
function isPortal(config, value) {
  const url = parse(value);
  return !!url && url.origin === config.portalUrl;
}

/** Pages the window itself may show: the portal, and the sign-in pages listed in the settings. */
function mayShowInWindow(config, value) {
  const url = parse(value);
  if (!url) return false;
  if (url.origin === config.portalUrl) return true;
  return url.protocol === "https:" && config.signInHosts.includes(url.hostname.toLowerCase());
}

/** Links that may be handed to the computer's own browser. Nothing but https and mailto/tel. */
function mayOpenOutside(value) {
  const url = parse(value);
  return !!url && ["https:", "mailto:", "tel:"].includes(url.protocol);
}

/** Permissions the portal may use inside the app. Everything else is refused. */
const ALLOWED_PERMISSIONS = new Set(["notifications", "clipboard-sanitized-write", "fullscreen"]);
function mayUsePermission(config, permission, requestingUrl) {
  return ALLOWED_PERMISSIONS.has(permission) && isPortal(config, requestingUrl);
}

/** A path inside the portal, for "open this screen" messages. Never an outside address. */
function safePath(value) {
  return typeof value === "string" && /^\/[A-Za-z0-9/_\-?=&%.]*$/.test(value) && !value.startsWith("//") ? value : "/";
}

module.exports = { readConfig, isPortal, mayShowInWindow, mayOpenOutside, mayUsePermission, safePath };
