# Decisions and open questions

Every decision made while building the client platform, with its date and its reason, and
every question that still needs an answer from PyTech Digital or from
Intrinsic Technology Group. Add new entries at the end of each list; do not rewrite old ones.

## 1. Open decisions from the brief (default in use until answered)

| # | Question | Default in use | Who answers | Blocks |
|---|---|---|---|---|
| 1 | Short name under the app icon. The full name is too long for a home screen and short forms are not allowed. | The full name; the phone shortens it with "…". | Client | Production build |
| 2 | Which service desk tool Intrinsic Technology Group uses, and whether it has an API we may use. | `builtin`: the staff console is the service desk. No connector was written. | Client | Two-way sync |
| 3 | Production hosting: the client's own Microsoft Azure or a managed server. | Everything is set by environment values; staging on PyTech Digital's VPS. | Client | Production deploy |
| 4 | Portal address. | `portal.intrinsicamerica.com` (used in the desktop app's settings and in examples only). | Client | Production deploy |
| 5 | Microsoft app registration by the client (for "Sign in with Microsoft 365"). | Email code plus authenticator app. The Microsoft button stays hidden (`MS_ENABLED=false`). | Client | Feature 26 |
| 6 | Support phone number, and whether it is answered around the clock. | Number from the settings, label "Call us". Sample data shows the number from the website. | Client | A "Call 24/7" label |
| 7 | Production identifier of the phone app and developer accounts in the client's name. | Demo identifier `com.pytechdigital.intrinsicdemo`; production default `com.intrinsicamerica.clientapp`. | Client | Store submission |
| 8 | Monitoring, asset and billing systems. | `demo` providers that serve the sample organization only. Features hidden for every other organization. | Client | Features 13, 14, 19, 22 |
| 9 | AI provider and data handling. | Search-only answers from the knowledge base. Switch off. | Client | Feature 24 |
| 10 | Crash-reporting provider. | Off. No such library is in the apps. | Client | None |
| 11 | Retention periods and Privacy Policy wording. | Attachments 24 months, audit log 24 months, one-time codes 10 minutes, as drafts. | Client | Launch |
| 12 | Two pilot client organizations. | Sample Client LLC only. | Client | Pilot |

## 2. New questions that came up while building (25 Dec 2026)

| # | Question | What exists now | Who answers |
|---|---|---|---|
| 13 | How the Windows app reaches computers: a download link on the portal, the organisation's device management, or the Microsoft Store. And which code-signing certificate signs it. | Source and installer settings are ready; automatic updates are off; nothing is signed. | Client |
| 14 | App Store listing: public, or "unlisted" (reachable only by a direct link). The app is useful only to invited client users. | Not decided. `docs/STORE_LISTING.md` describes both. | Client |
| 15 | Host name for the staging and demo server, and the go-ahead to deploy there. | Nothing is deployed. `docs/RUNBOOK.md` has the steps. | PyTech Digital |
| 16 | Keep the three additions that came from the market research (section 4 below)? | Built behind switches; the identity check is off unless switched on per organization. | Client |
| 17 | Push the branch `feature/client-platform` and open a pull request. | The work is in the local branch only. Nothing was committed or pushed. | PyTech Digital |
| 18 | A finding about the website repository, outside this folder (`docs/SECURITY.md`, section 8). | Reported to PyTech Digital privately; not described in this repository, which anyone can read. Not used, not changed. | PyTech Digital |
| 19 | Should the phone app have its own iPad layout? | iPhone layout only; an iPad shows it in iPhone size. | Client |
| 20 | Which mailbox sends the emails (sign-in codes, invitations, reports), and its SMTP details. | Without SMTP settings no email leaves the server, so only the sample accounts can sign in. Real accounts need the mailbox. | Client |
| 21 | Design of the "Client Login" button and the app page on the website. | A PDF design is ready for approval: `docs/design-client-login-and-app-page.pdf` (15 pages: header in two options, phone menu, footer, the page on a computer and on a phone, every sentence, a draft Privacy Policy paragraph). No website file was changed. | Client |
| 22 | How the installable phone apps are built: Expo's build service (needs an Expo account; it has a free plan with a monthly limit, and a paid plan needs the owner's written yes), or Android Studio and a Mac with Xcode. And who holds that account. | Build profiles are ready in `mobile/eas.json`. Nothing was built for a phone or a store; the bundles for both systems compile. | PyTech Digital |
| 23 | A first installable test build for Android (an APK of the demo app) to try on real phones. | Not made: it needs question 22 answered. The Maestro flows for it are written. | PyTech Digital |
| 24 | The website's own tests and build, before the website is touched in Phase 7. | Not run here. Nothing in the website changed (git shows only the new folder `client-platform/`). Its back-end tests were not run (question 18). A clean install of its front end in a copy outside the repository stopped with a missing module (`ajv/dist/compile/codegen`) until `ajv` version 8 was added; the website itself was not changed. | PyTech Digital |
| 25 | The review demo (`deploy/render/`) runs on the hosting service's free plan: it goes to sleep after a quiet quarter of an hour, the next visit waits about a minute, and the sample data starts fresh. A paid plan keeps it awake. | The free plan is in use, and the start page tells reviewers what to expect. A paid plan is a paid service and needs the owner's written yes. | PyTech Digital |
| 26 | How long the review demo stays up, and who is given its link and its demo code. | It stays up until the owner suspends or deletes the service. The link and the code are given out by the owner only; no page shows the code. | PyTech Digital |

## 3. Changes from the brief, with the reason

| # | Date | The brief said | What was done | Why |
|---|---|---|---|---|
| C1 | 25 Dec 2026 | Database driver Motor. | PyMongo's own async client (`pymongo` 4.20). | MongoDB deprecated Motor on 14 May 2026 and points to PyMongo's async API. Starting a new project on a deprecated library would be a debt from day one. Checked on the official page on 25 Dec 2026. |
| C2 | 25 Dec 2026 | Newest TypeScript. | TypeScript 5.9.3 in the portal and the app. | The type generator and the lint plug-ins used here do not support TypeScript 7 yet. |
| C3 | 25 Dec 2026 | Apps for iPhone and Android, and a web portal. | Also a Windows desktop app (`desktop/`), and the portal can be installed as a web app. | Asked for by the owner on 25 Dec 2026. |
| C4 | 25 Dec 2026 | Tab named "News" in the screen list, "Stay informed" in the feature list. | "News". | The shorter word fits under the tab icon. |
| C5 | 25 Dec 2026 | A device picked "from the devices on file". | The chip on a chosen device reads "On file". | The record comes from staff, not from a scan, so "Detected" would be untrue. |
| C6 | 25 Dec 2026 | Compress photos to 1600 px. | Done on the phone. In the browser, photos are sent as they are (up to 10 MB) and the API removes location and camera details from every picture. | A browser cannot be trusted to compress; the API protects privacy in both cases. |
| C7 | 25 Dec 2026 | Home on the phone shows "My requests (open ones)". | Exactly that for every role. Managers see everyone's requests under Requests, "Everyone". The portal's Home shows a manager the organization's open requests, as the brief asks for the portal. | Follows the two screen lists of the brief. |

## 4. Additions that are not in the brief

A1 to A3 came out of the review of comparable client portals and apps (the research report
is in the project documents). A4 is a detail of the welcome screen. Each can be removed
without touching anything else.

| # | Addition | Switch | Default |
|---|---|---|---|
| A1 | **Caller identity check.** While on a call, a staff member asks the app to confirm that the caller is really this user; the user sees "Is this really you?" and answers yes or no. | `caller_verification`, per organization | Off (on for the sample organization) |
| A2 | **Call me back.** On the request form: a phone number and a good time. | `call_me_back`, per organization | On |
| A3 | **Security tip of the week** on the News screen, taken in turn from a list the administrator edits in the staff console (Settings). Eight general tips are built in. | An empty list hides it | On |
| A4 | A short animation of a request moving from Received to Resolved on the app's welcome screen, and the link "Not a client yet?" to the website's contact page. | None | On |

## 5. Design and technical decisions

| # | Date | Decision | Reason |
|---|---|---|---|
| D1 | 25 Dec 2026 | The Windows app is a small Electron window around the portal, not a second user interface. | One set of screens and rules to keep correct. The window adds only what a browser tab cannot: tray icon, shortcut, a picture of the screen, notifications. |
| D2 | 25 Dec 2026 | Tests and local demos can run on an in-memory stand-in for MongoDB (`MONGO_URL=memory://`). The API refuses it in production. | A new developer runs everything without installing a database. The price: the tests have not yet run against a real MongoDB (first step on staging). |
| D3 | 25 Dec 2026 | Times are stored and sent in UTC and shown in the organization's time zone in US format. | As the brief asks. |
| D4 | 25 Dec 2026 | In the browser the session lives in HttpOnly cookies with a separate request-forgery token; on the phone the access token stays in memory and the refresh token in the Keychain or Keystore. Nothing is kept in `localStorage`. | Tokens cannot be read by a script in the page. |
| D5 | 25 Dec 2026 | The portal and the API are served from the same host name (nginx forwards `/api`). | The cookies are "SameSite=Lax" and are not sent across sites. |
| D6 | 25 Dec 2026 | A refresh token works once. Using an old one signs that device out. | A stolen token is noticed. |
| D7 | 25 Dec 2026 | Live updates (WebSocket) carry only "something changed in request X". The apps then read the data through the normal, permission-checked endpoints. Without a connection they ask every 10 seconds. | No private data can leak through the live channel, and the fallback is simple. |
| D8 | 25 Dec 2026 | A request that needs approval is created at once with the mark "waiting for approval" and is hidden from the service desk's queue until a manager says yes. A no cancels it. Decisions are final. | The requester sees their request immediately; the service desk never starts unapproved work. |
| D9 | 25 Dec 2026 | The dashboard opens on the current month, or on the previous month during the first 7 days of a month. "Open right now" does not count requests that wait for approval. | A new month would otherwise open empty. |
| D10 | 25 Dec 2026 | Push notifications and emails carry a general line ("Update on your request #24817"). Details appear after the app is open. | A lock screen can be read by anyone nearby. |
| D11 | 25 Dec 2026 | Uploaded files are recognised by their content, not their name. Location and camera details are removed from pictures. Videos longer than 60 seconds are refused. | Privacy, and no surprises in the file store. |
| D12 | 25 Dec 2026 | The seven next-release features answer "not found" for an organization whose switch is off. The demo providers serve only the sample organization. | A real organization can never see invented numbers. |
| D13 | 25 Dec 2026 | One API process. The live-update hub and the scheduled jobs live in its memory. | Enough for the pilot. Running several processes needs a shared message channel; see `docs/ARCHITECTURE.md`. |
| D14 | 25 Dec 2026 | First run of the phone app: the app lock, then notifications, one step per screen, each with "Not now". | The brief asks for one step per screen; both can be changed later under More. |
| D15 | 25 Dec 2026 | In demo mode the sample accounts get no email and a wider hourly limit for sign-in codes. If no demo code is set, the API makes one at each start and prints it. | The sample addresses do not exist; a presenter signs in many times; no secret is needed in any file. Demo mode cannot run in production. |
| D16 | 25 Dec 2026 | The browser preview of the phone app signs in the way a phone does and names itself "Browser preview of the app". | It exists for developers and for screenshots; tokens stay in memory and are gone after a reload. |
| D17 | 25 Dec 2026 | The phone app uses the iPhone layout only (`supportsTablet: false`). | The brief names iPhone and Android phones. No iPad screenshots are needed for the store. |
| D18 | 25 Dec 2026 | A public page `/account-deletion` in the portal explains how to have an account deleted. | Google Play asks for a web address for this; the request itself is made in the app (More, Profile) or in the portal (Settings). |
| D19 | 25 Dec 2026 | Desktop app: closing the window keeps it in the tray; "Get help now" is `Ctrl+Shift+F1`; no automatic update until question 13 is answered. | Notifications keep arriving; the shortcut is unlikely to clash with other programs. |
| D20 | 25 Dec 2026 | Fonts are bundled files (DM Sans, Playfair Display, DM Mono, Open Font License), not loaded from another site. Logos are the website's own files, not redrawn. | Privacy, speed, and the brief's rule about the logo. |
| D21 | 25 Dec 2026 | The API description (`docs/openapi.json`) is exported from the code, and the portal's and the app's types are generated from it (`make gen-api-types`). | The three parts cannot drift apart unnoticed. |
| D22 | 25 Dec 2026 | The first administrator of the staff console is created on the server with `python -m app.manage create-admin` (or `make create-admin`). Everyone else is invited from the console. | An empty production database has nobody who could invite the first person. The command writes to the audit log. |
| D23 | 25 Dec 2026 | The app stores' review account works only for a client user of the sample organization. The fixed code is exactly six digits. | The setting can never open a real client's or a staff account, even by mistake; and the reviewers type the code into the same six-digit field as everyone else. |
| D24 | 25 Dec 2026 | `make seed-demo` empties the database first and therefore runs only where `ENV=local` or `DEMO_MODE=true`. `--keep` adds the sample organization next to existing data; its requests then take the next free numbers. | A staging or production database with real requests must not be emptied by one command. |
| D25 | 25 Dec 2026 | When a user is removed, their own notification list, saved questions, lesson progress and push tokens are deleted. Requests and chat messages stay with the organization under "Former user". | The brief asks for "Former user" on old requests; what belonged to the person alone has no reason to stay. |
| D26 | 25 Dec 2026 | Server settings are written in `/etc/client-platform/api.env` from `deploy/api.env.production.example`, one `NAME=value` per line without comments behind the value. | systemd reads this file literally: a comment after a value would become part of the value. |
| D27 | 25 Dec 2026 | The design of the website's "Client Login" button and app page was drawn with the website's own components in a copy outside the repository, and delivered as a PDF only. | The brief: the page is built only after the client approves the design, and the website stays untouched until then. |
| D28 | 25 Dec 2026 | For an account of the sample organization, the label "Sample data" is on every signed-in screen. Phone app: in the blue header of the main screens, and on a line of its own under the title of every other screen. Portal: in the top bar, and on a line of its own under the bar on narrow screens. The labels next to sample numbers (security status, devices, invoices) stay as well. | The brief: sample data is always labelled. Before this, only some screens carried the label. The label has its own line because next to the title it cut long titles short ("Report a suspicious e..."). |
| D29 | 25 Dec 2026 | Phone app, for screen readers: a card or a row has no spoken label of its own. The screen reader reads the words the card shows, and a hint says what a tap does. Marks without words (a dot, a count) have their own spoken text. On, off, selected and expanded are given as states. The on/off switch is drawn by the app, not the system's. | A label written by hand drifts away from what the screen shows, and voice control ("tap Outlook keeps asking") needs the shown words in the name. A system switch inside a tappable row is announced twice. |
| D30 | 25 Dec 2026 | Portal and staff console, for the keyboard: the focus mark is navy on light surfaces and amber on the blue ones (the class `on-dark` on a blue container switches it). A dialog takes the focus, keeps Tab inside, closes on Escape and gives the focus back to the button that opened it; a form dialog starts in its first field. `scripts/keyboard_check.py` walks every page with Tab and fails if a mark is missing or weaker than 3:1. | The amber mark taken over from the website was only 1.6:1 to 1.8:1 on white and ice, too weak to see (WCAG 2.1, 1.4.11). The picture viewer and the menu on a narrow screen let Tab wander to the page behind, and closing any dialog dropped the focus to the top of the page. |
| D31 | 25 Dec 2026 | All animations of the portal follow the system setting "reduce motion": then things only fade, nothing slides, grows or springs. The phone app does the same. | Motion is part of the look the owner asked for, and some people get unwell from it. |
| D32 | 25 Dec 2026 | Accessibility and speed were measured where the code was written, and the numbers are in `docs/ARCHITECTURE.md` under "Accessibility and speed". The automatic scanner used for it (axe-core, Mozilla Public License) was run from outside this folder and is not a dependency. | The brief allows MIT, BSD, Apache-2.0 and ISC libraries without asking; this licence is not on that list. Its findings are fixed in the code; anyone can repeat the scan with the scanner's free browser extension. |
| D33 | 25 Dec 2026 | The API starts outside a developer's computer only with `PORTAL_URL` set to the portal's https address. On a developer's computer both `http://127.0.0.1:5173` and `http://localhost:5173` are accepted. A refused live connection is written to the API log, and `make e2e` fails when an update takes longer than 4 seconds to show. | The live connection is only accepted from the portal's own address. The README said to open `127.0.0.1` while the API accepted only `localhost`, so the portal quietly fell back to asking every 10 seconds; nothing reported it until the screens were filmed. |
| D34 | 25 Dec 2026 | The "is typing" line is shown only to the other side. The API does not send the signal back to the person who types, and the apps ignore their own signal. | A person saw "R. Gomez is typing" about themselves. |
| D35 | 25 Dec 2026 | On the Home screen, "My requests" and its count are the person's own requests. What waits for a manager's yes or no is shown once, under "Waiting for your approval", with the number of its request. | A manager with one request of their own and two approvals read "You have 3 open requests. 2 approvals are waiting for you." |
| D36 | 25 Dec 2026 | The browser preview of the phone app is built as one bundle, like the phone app itself. | Loaded screen by screen (the default for web in Expo SDK 58) the preview showed an empty screen for a third of a second on every first visit, which the phone app does not do. |
| D37 | 25 Dec 2026 | When the answer is "no access" or "not found", the apps say so calmly and do not offer "Try again". The tabs of the portal follow the usual keyboard rules (one stop, arrow keys). | Asking again cannot change such an answer. |
| D38 | 25 Dec 2026 | A review demo can run on one web address (`deploy/render/`): one process serves the API, the portal with the staff console, the phone app's browser preview under `/app` and a start page for reviewers under `/review`. Sample data only, kept in memory. Production is unchanged: nginx, a real database, `docs/RUNBOOK.md`. | The owner asked for one link to send to the client for review. One small service is also all a free hosting plan gives. |
| D39 | 25 Dec 2026 | The phone app opens its live connection with `?auth=token`; the API then signs that connection in with the token of its first message and never with a browser cookie. Signing out with a token no longer removes the browser's cookies. | On one address the browser sends the portal's cookie with the app preview's calls too. The preview would have received the live signals of whoever was signed in to the portal instead of its own, and signing out of the preview would have signed the portal out. Found while preparing the demo; tested in the API (`tests/test_misc.py`) and in a browser with two people in one window (`scripts/demo_e2e.py`). |
| D40 | 25 Dec 2026 | The portal's service worker handles the portal's own pages only, and it keeps a page as its offline copy only when the answer is a good HTML page. | On a shared address it would have answered for the start page and the app preview too. And an error page from a server that is restarting could have replaced the saved shell, on any server. |
| D41 | 25 Dec 2026 | The demo code of a hosted demo is set where the service runs. It is never the value used in the tests and no page shows it. In the films on the start page the typed code is blurred. | The films were recorded on a developer's computer with the value the tests use, which anyone can read in this folder. A reviewer typing what the film shows would have been refused. |
| D42 | 25 Dec 2026 | Films and PDFs for reviewers are kept only on the branch `review/client-platform-demo` (`deploy/render/site/media/`). That branch is deployed and never merged. The start page leaves out what is not there. | About 34 MB of films do not belong in the product's history. |
| D43 | 25 Dec 2026 | The demo server keeps a compressed copy of every text file from the build and sends films in parts on request. It writes no visitor addresses to its log. | A free plan gives a tenth of a processor: compressing a 5 MB script on every visit would take seconds. Films must be searchable to play on an iPhone. |

## 6. Versions in use (checked on 25 Dec 2026)

| Part | Versions |
|---|---|
| API | Python 3.11 or newer, FastAPI 0.168.4, Pydantic 2.14.4, PyMongo 4.20.3, Uvicorn 0.58.0, WeasyPrint 70.0 |
| Portal | React 19.3.1, Vite 8.4.6, TypeScript 5.9.3, Tailwind CSS 4.3.5, TanStack Query 5.108.9, Motion 15.0.3 |
| Phone app | Expo SDK 58 (expo 58.1.5), React Native 0.88.2, React 19.3.0, Expo Router 58.1.2, Reanimated 4.7.1; Android target API level 36 |
| Desktop app | Electron 45.8.2, electron-builder 26.18.0 |

Exact versions of every library are pinned in `api/requirements.txt` and in the
`package-lock.json` of each JavaScript part.
