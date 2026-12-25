# Desktop app for Windows (and macOS)

A small window around the client portal for people who work at a computer all day. It adds
what a browser tab cannot give:

| What | How |
|---|---|
| Always one click away | An icon in the tray. Closing the window keeps the app there. |
| "Get help now" from anywhere | `Ctrl + Shift + F1` opens the request form (the shortcut is set in `app.config.json`). |
| A picture of the screen | On the request form, "Add a picture of my screen": the window steps aside, the picture is taken, and it is attached like any other file. It is only taken when the person presses the button. |
| Notifications | When the window is closed, updates appear as Windows notifications, with the same general wording as on a phone's lock screen. |
| Start with Windows | A tick in the tray menu. |

Everything else is the portal: the same sign-in (email code and authenticator app), the same
screens, the same rules on the server. The app stores nothing of its own except the window
size and the "start with Windows" choice. The sign-in cookie is kept by the built-in browser
engine, as in any browser.

## Settings

`app.config.json`:

| Key | Meaning |
|---|---|
| `portalUrl` | Address of the client portal. Must be `https`. Default `https://portal.intrinsicamerica.com` (to be confirmed, decision 4). |
| `signInHosts` | Sign-in pages the window may show besides the portal. Default: Microsoft's work sign-in. Add the organisation's own sign-in server here if it has one. |
| `helpShortcut` | The "Get help now" shortcut. |

For development, `CLIENT_PORTAL_URL` overrides `portalUrl` (for example `http://127.0.0.1:5173`).

## Safety

- The page runs in a sandbox with context isolation; it has no Node.js and no file access.
- The page can call seven small functions (`src/preload.js`). Each message is accepted only from the portal's own address.
- The window shows the portal and the listed sign-in pages. Every other link opens in the computer's own browser; only `https`, `mailto` and `tel` links are passed on.
- Notifications are allowed. Camera, microphone, location, screen sharing, USB and similar are refused.
- New windows and embedded web views are refused.
- One copy runs at a time.

The rules are in `src/policy.js` and are tested without starting the app (`npm test`).
`npm run test:smoke` starts the real app against a running portal and checks the settings above.
Each start in that test uses its own empty profile folder, which is removed afterwards.

## Commands

```
npm install
CLIENT_PORTAL_URL=http://127.0.0.1:5173 npm start      # run against a local portal
npm test                                                # safety rules (6 tests)
CLIENT_PORTAL_URL=http://127.0.0.1:5173 npm run test:smoke   # starts the real app (use xvfb-run -a on a Linux server)
                                                        # add DEMO_CODE=<code of the demo server> to include the screen-picture check
npm run dist                                            # Windows installer, run on Windows
npm run dist:mac                                        # macOS disk image, run on a Mac (not tested)
```

## Before the first release

1. Confirm the portal address and put it in `app.config.json`.
2. Confirm the program identifier in `electron-builder.yml` (`com.intrinsicamerica.clientdesktop`). Windows uses it to recognise later versions.
3. Sign the installer with the organisation's code-signing certificate (`CSC_LINK`, `CSC_KEY_PASSWORD` on the build machine). An unsigned installer shows a Windows warning.
4. Decide how the app reaches the computers: a download link on the portal, the organisation's device management (Intune, for example), or the Microsoft Store. Automatic updates are switched off until this is decided (`publish: null`).
5. Run the installer and the five checks in `docs/RUNBOOK.md` on a real Windows 11 computer.

What was checked where the code was written: the safety rules, the real app on a virtual
screen under Linux, and the unpacked Windows build for x64 and arm64. The Windows installer
itself needs Windows to build, so it has not been built or run yet.

## No installation at all

The portal is also an installable web app. In Edge or Chrome on Windows, open the portal and
choose "Install" in the address bar: the portal then opens in its own window with its own
icon. This needs nothing from IT, but has no tray icon, shortcut or screen picture.
