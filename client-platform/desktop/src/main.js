// Intrinsic Technology Group client app for Windows (and macOS).
// A small, locked-down window around the client portal, with what a browser tab cannot give:
// an icon in the tray, a shortcut for "Get help now", a picture of the screen for a request,
// and notifications while the window is closed. All data and all rules stay in the portal and
// the API; this app keeps no data of its own except the window size and one setting.
"use strict";
const { app, BrowserWindow, Menu, Notification, Tray, desktopCapturer, globalShortcut, ipcMain, nativeImage, screen, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { readConfig, isPortal, mayShowInWindow, mayOpenOutside, mayUsePermission, safePath } = require("./policy");

const COMPANY = "Intrinsic Technology Group";
const OFFLINE_PAGE = path.join(__dirname, "offline.html");
const config = readConfig(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app.config.json"), "utf8")), process.env);
const stateFile = () => path.join(app.getPath("userData"), "window.json");

let win = null;
let tray = null;
let quitting = false;
let toldAboutTray = false;

function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), "utf8")); } catch { return {}; }
}
function saveState(extra = {}) {
  if (!win) return;
  try { fs.writeFileSync(stateFile(), JSON.stringify({ ...loadState(), bounds: win.getNormalBounds(), maximized: win.isMaximized(), ...extra })); } catch { /* not important enough to interrupt anyone */ }
}

/** Hand a link to the computer's own browser (or mail and phone programs). */
function openOutside(url) {
  if (mayOpenOutside(url)) shell.openExternal(url).catch(() => { /* no program for this kind of link */ });
}

function icon(name) {
  return nativeImage.createFromPath(path.join(__dirname, "..", "build", name));
}

function show(pathInPortal) {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (pathInPortal) {
    const target = safePath(pathInPortal);
    // The portal moves to the screen itself, so nothing typed is lost. If another page is showing, load the portal.
    if (isPortal(config, win.webContents.getURL())) win.webContents.send("desktop:navigate", target);
    else void win.loadURL(config.portalUrl + target);
  }
}

function createWindow() {
  const state = loadState();
  win = new BrowserWindow({
    width: state.bounds?.width ?? 1280, height: state.bounds?.height ?? 860, x: state.bounds?.x, y: state.bounds?.y,
    minWidth: 380, minHeight: 600, show: false, title: COMPANY, backgroundColor: "#eef1f7", icon: icon("icon.png"), autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, webviewTag: false,
      spellcheck: process.platform !== "linux",                               // Windows and macOS check spelling themselves; nothing is downloaded
      devTools: !app.isPackaged, additionalArguments: [`--client-desktop-version=${app.getVersion()}`],
    },
  });
  if (state.maximized) win.maximize();
  win.once("ready-to-show", () => { if (!process.argv.includes("--hidden")) win.show(); });

  const contents = win.webContents;
  // The window shows the portal and the listed sign-in pages. Every other link opens in the computer's browser.
  const guard = (event, url) => {
    if (mayShowInWindow(config, url)) return;
    event.preventDefault();
    openOutside(url);
  };
  contents.on("will-navigate", guard);
  contents.on("will-redirect", guard);
  contents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: "deny" }; });
  contents.on("will-attach-webview", (event) => event.preventDefault());

  // No connection: show a small local page that tries again.
  contents.on("did-fail-load", (_event, code, _description, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && !url.startsWith("file://")) void win.loadFile(OFFLINE_PAGE);
  });
  contents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && (input.key === "F5" || (input.control && input.key.toLowerCase() === "r"))) { event.preventDefault(); contents.reload(); }
  });
  win.on("page-title-updated", (event) => event.preventDefault());            // the window always carries the full company name

  // Closing the window keeps the app in the tray, so notifications still arrive. "Quit" in the tray menu ends it.
  win.on("close", (event) => {
    saveState();
    if (quitting) return;
    event.preventDefault();
    win.hide();
    if (!toldAboutTray && Notification.isSupported()) {
      toldAboutTray = true;
      new Notification({ title: COMPANY, body: "The app keeps running in the tray, so you still get notifications. Right-click the icon to quit.", icon: icon("icon.png") }).show();
    }
  });
  void win.loadURL(config.portalUrl);
}

function buildTray() {
  tray = new Tray(icon(process.platform === "win32" ? "tray.ico" : "tray.png"));
  tray.setToolTip(COMPANY);
  const menu = () => Menu.buildFromTemplate([
    { label: "Open", click: () => show() },
    { label: "Get help now", accelerator: config.helpShortcut, click: () => show("/requests/new") },
    { label: "My requests", click: () => show("/requests") },
    { type: "separator" },
    { label: "Start when I sign in to this computer", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, args: ["--hidden"] }) },
    { type: "separator" },
    { label: "Quit", click: () => { quitting = true; app.quit(); } },
  ]);
  tray.on("click", () => show());
  tray.on("right-click", () => tray.popUpContextMenu(menu()));
  if (process.platform !== "win32") tray.setContextMenu(menu());
}

function lockDownSession() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((contents, permission, callback, details) => callback(mayUsePermission(config, permission, details.requestingUrl || contents.getURL())));
  ses.setPermissionCheckHandler((contents, permission, requestingOrigin) => mayUsePermission(config, permission, requestingOrigin || contents?.getURL() || ""));
  // No screen-share handler is set, so a page cannot start a screen share. The app's own screen
  // picture is taken in the main process, and only when the person asks for it.
  // Linux has no spelling service of its own, so the built-in browser would fetch a dictionary
  // from a server of its maker. This app talks to the portal and to nobody else: spelling is
  // off there. Windows and macOS check spelling themselves, without a download.
  if (process.platform === "linux") {
    ses.setSpellCheckerEnabled(false);
    ses.setSpellCheckerLanguages([]);
  }
}

/** Messages from the page are accepted only from the portal itself (or, for "retry", the local no-connection page). */
function fromPortal(event) {
  return !!event.senderFrame && event.senderFrame === event.sender.mainFrame && isPortal(config, event.senderFrame.url);
}

function wireMessages() {
  ipcMain.handle("desktop:capture-screen", async (event) => {
    if (!fromPortal(event) || !win) return null;
    const display = screen.getDisplayMatching(win.getBounds());
    const scale = Math.min(1, 1920 / display.size.width);
    win.hide();                                                              // the picture should show the problem, not this app
    await new Promise((resolve) => setTimeout(resolve, 350));
    try {
      const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: Math.round(display.size.width * scale), height: Math.round(display.size.height * scale) } });
      const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
      if (!source || source.thumbnail.isEmpty()) return null;
      return `data:image/jpeg;base64,${source.thumbnail.toJPEG(85).toString("base64")}`;
    } catch { return null; }
    finally { win.show(); win.focus(); }
  });
  ipcMain.on("desktop:notify", (event, message) => {
    if (!fromPortal(event) || !Notification.isSupported() || (win && win.isVisible() && win.isFocused())) return;
    const note = new Notification({ title: String(message?.title || COMPANY).slice(0, 120), body: String(message?.body || "").slice(0, 240), icon: icon("icon.png") });
    note.on("click", () => show(message?.path));
    note.show();
  });
  ipcMain.on("desktop:badge", (event, count) => {
    if (!fromPortal(event)) return;
    const n = Math.max(0, Math.min(99, Number(count) || 0));
    tray?.setToolTip(n ? `${COMPANY}: ${n} waiting for you` : COMPANY);
    if (process.platform === "darwin") app.setBadgeCount(n);
    if (process.platform === "win32" && win) win.setOverlayIcon(n ? icon("badge.png") : null, n ? `${n} waiting for you` : "");
  });
  ipcMain.on("desktop:retry", (event) => {
    if (event.senderFrame?.url.startsWith("file://") && win) void win.loadURL(config.portalUrl);
  });
}

// One copy of the app at a time; starting it again brings the window to the front.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId(app.isPackaged ? "com.intrinsicamerica.clientdesktop" : process.execPath);
  app.on("second-instance", () => show());
  app.on("before-quit", () => { quitting = true; });
  app.on("window-all-closed", () => { /* the app stays in the tray */ });
  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-attach-webview", (event) => event.preventDefault());
  });
  app.on("activate", () => show());
  app.on("will-quit", () => globalShortcut.unregisterAll());

  void app.whenReady().then(() => {
    if (process.platform !== "darwin") Menu.setApplicationMenu(null);          // no developer menu for clients
    lockDownSession();
    wireMessages();
    createWindow();
    buildTray();
    try { globalShortcut.register(config.helpShortcut, () => show("/requests/new")); } catch { /* another program owns the shortcut: the tray menu still works */ }
  });
}
