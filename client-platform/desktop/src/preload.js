// The small bridge between the portal page and the desktop app. The page gets these few
// functions and nothing else: no Node.js, no file access, no way to run programs.
"use strict";
const { contextBridge, ipcRenderer } = require("electron");

const version = (process.argv.find((a) => a.startsWith("--client-desktop-version=")) || "").split("=")[1] || "";
const platform = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "web";

contextBridge.exposeInMainWorld("clientDesktop", {
  platform,
  version,
  /** A picture of the screen behind the app, for a request. Only runs when the person asks for it. */
  captureScreen: () => ipcRenderer.invoke("desktop:capture-screen"),
  /** Show a notification of the computer. The text is the general line the portal already shows. */
  notify: (title, body, path) => ipcRenderer.send("desktop:notify", { title: String(title || ""), body: String(body || ""), path: String(path || "/") }),
  /** Number on the app icon (waiting approvals and unread notifications). */
  setBadge: (count) => ipcRenderer.send("desktop:badge", Number(count) || 0),
  /** The app asks the page to open a screen (tray menu, the Get help shortcut, a clicked notification). */
  onNavigate: (handler) => {
    const listener = (_event, path) => handler(String(path));
    ipcRenderer.on("desktop:navigate", listener);
    return () => ipcRenderer.removeListener("desktop:navigate", listener);
  },
  /** Used by the "no connection" page only. */
  retry: () => ipcRenderer.send("desktop:retry"),
});
