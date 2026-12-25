# Intrinsic Technology Group client platform

Everything a client of Intrinsic Technology Group needs in one place: send a request for help,
follow it step by step, chat with the service desk, read security advisories, approve
requests, see the monthly numbers and find documents. On a phone, in a browser and on a
Windows computer, with one account.

| Part | Folder | What it is |
|---|---|---|
| Platform API | `api/` | FastAPI and MongoDB. All rules and all data. Runs on port 8100. |
| Client portal and staff console | `portal/` | React web app. Clients use `/`, the service desk uses `/staff`. |
| Phone app | `mobile/` | Expo (React Native) app for iPhone and Android. |
| Desktop app | `desktop/` | A small Windows (and macOS) window around the portal with a tray icon, a "Get help" shortcut and a picture of the screen. |
| Server files | `deploy/` | nginx site, systemd unit, backup script. `deploy/render/` is a review demo on one web address, sample data only. |
| Documents | `docs/` | Decisions, architecture, API, security, runbook, guides, store listing, demo script. |
| Scripts | `scripts/` | Development start, checks, browser tests, API description export. |

This folder is separate from the website. It never reads or writes the website's database,
and nothing outside this folder was changed.

## Run everything in 10 minutes

You need Python 3.11 or newer and Node.js 22 or newer. MongoDB is optional for development.

```
cd client-platform
make setup        # installs the API, the portal, the phone app and the desktop app
make dev          # API on 8100, portal on 5173, Expo for the phone
```

Then open <http://127.0.0.1:5173>. The sign-in page lists the sample accounts. Choose one and
press "Send me a code". The demo code is printed in your terminal when the API starts:
"Demo mode: sample accounts sign in with the code ...". The same code works for both sign-in
steps and changes when the API restarts. To keep one code, put
`DEMO_FIXED_CODE=<six digits of your choice>` in `api/.env`.

Without MongoDB the sample data lives in memory and is fresh at every start, which is fine
for development and demos. With MongoDB on this computer or Docker available, `make dev`
uses it, and `make seed-demo` loads the sample organization. **`make seed-demo` empties that
database first.** It refuses to run on a server that is not a demo.

| Address | What |
|---|---|
| <http://127.0.0.1:5173> | Client portal. Sign in as a sample client. |
| <http://127.0.0.1:5173/staff> | Staff console. Sign in as a sample staff member. |
| <http://127.0.0.1:8100/api/v1/docs> | Interactive API documentation. |
| Expo, in the terminal | Scan the QR code with a development build of the app, or press `w` for the browser preview. |

Sample accounts (sample organization "Sample Client LLC", offices New York, Boston and Paterson):

| Email | Role |
|---|---|
| `r.gomez@sampleclient.example`, `m.chen@sampleclient.example`, `a.rivera@sampleclient.example` | Employee |
| `sarah.patel@sampleclient.example` | Manager |
| `david.kim@sampleclient.example` | Executive |
| `michael.r@staff.sampleclient.example` | Service desk |
| `dana.w@staff.sampleclient.example` | Account manager |
| `alex.p@staff.sampleclient.example` | Administrator |

The fourth staff role, super administrator, has no sample person. `make create-admin` makes
one on a server, and `DEMO_STAFF_ACCOUNTS` makes one in a demo (see `api/.env.example`).

The sample accounts and the demo code work only when `DEMO_MODE=true`. The API refuses to
start with `DEMO_MODE=true` when `ENV=production`.

## Commands

```
make help            list of commands
make dev             everything for development
make dev-api         only the API, sample data in memory
make dev-portal      only the portal
make dev-app         only the phone app
make app-preview     the phone app in a browser on port 8090 (for developers)
make test            all automated tests
make check           lint, type checks, all tests and the text scan
make seed-demo       empty the database of api/.env and load the sample organization (demo servers only)
make create-admin    first super administrator of the staff console on a new server
make gen-api-types   rebuild docs/openapi.json and the TypeScript types of the portal and the app
make e2e             browser checks of the portal and the app, and a keyboard-only walk through the portal
make e2e-demo        the same checks against the one-address review demo (deploy/render/README.md)
```

`make e2e` drives a real browser through the portal, the staff console and the phone app's
browser preview, and then walks through every portal and staff page with the Tab key alone
(`scripts/keyboard_check.py`: a visible focus mark everywhere, dialogs that keep and return
the focus). It needs three things running: the API in demo mode with a code of your
choice (`DEMO_FIXED_CODE=<six digits>` in `api/.env`, then `make dev-api`), the portal
(`make dev-portal`) and the app preview (`make app-preview`). Then:
`make e2e DEMO_CODE=<the same six digits>`. It needs Python with Playwright and Pillow, and
Chrome (`CHROME=<path>` if it is not at `/usr/bin/google-chrome`). The checks expect fresh
sample data: restart `make dev-api` (or run `make seed-demo`) before running them again.

`make check` must pass before any merge. It includes a text scan that fails on a short form
of the company name, a competitor name, anything that looks like a secret, and claims the
brief forbids.

## What has been checked, and what has not

Checked where the code was written (25 December 2026), with sample data only:

- API: 276 tests, 94.7% line coverage (sign-in 97%, permissions 100%), lint clean. A test for every row of the permission table, for all four staff roles, tenant isolation tests for every data endpoint, a test that internal notes never reach a client.
- Portal: type check, lint, 17 tests, production build, and an end-to-end run in a real browser (`scripts/portal_e2e.py`, 11 steps, with a check that no request leaves the portal and that a chat message or a status change shows on the other person's screen at once).
- Phone app: type check, lint, 31 tests, iPhone and Android bundles build, and an end-to-end run of the app in its browser preview against the real API (`scripts/app_e2e.py`, 11 steps: sign-in, request with a photo, live tracking, chat, the resolved and rating steps, suspicious-email report, a request written offline, approvals).
- Desktop app: 6 tests of the safety rules, and the real app started on a virtual screen (3 checks, including a picture of the screen attached to a request).
- Review demo on one address (`deploy/render/`): the portal journeys, the app journeys and the keyboard walk pass against it, and `scripts/demo_e2e.py` checks what only matters there (the start page and its files; two people in one browser keep their own identity and live updates; the service worker keeps to the portal). The same checks pass from a clean copy of the files with a fresh install. The Docker image itself is built on the hosting service, not where the code was written. The same four checks also pass against a demo set up for named people (`DEMO_STAFF_ACCOUNTS`), with the staff named in the environment (`TECHNICIAN_EMAIL`, `TECHNICIAN_NAME`, `ACCOUNT_MANAGER_EMAIL`, `ADMINISTRATOR_EMAIL`).
- Accessibility: an automatic scan of 32 portal and staff pages and 24 app screens, and a keyboard-only walk through 54 pages and tabs and 3 dialogs (`scripts/keyboard_check.py`). What they found is fixed; the numbers are in `docs/ARCHITECTURE.md`.
- Speed, as a first look only: the same section has the numbers and says what must be measured on staging and on a real phone.

Not checked yet, because it needs something that was not available there:

- The phone app on a real iPhone and a real Android phone (camera, voice note, Face ID, push notifications, VoiceOver and TalkBack). The Maestro flows in `mobile/.maestro/` are written but have not been run.
- The portal with a screen reader, used by a person.
- The three speed targets of the brief (they need the staging server and a mid-range Android phone).
- The API against a real MongoDB server. All tests ran on the in-memory stand-in.
- The Windows installer, which must be built and run on Windows.
- `deploy/nginx-portal.conf` and `deploy/backup.sh` on a real server.
- Email delivery through a real mailbox, and push delivery through Expo's service.
- The website's own tests and build. Nothing in the website changed (`docs/DECISIONS.md`, questions 18 and 24).
- The article list from the public website (News, Articles): the website could not be reached from where the code was written, so only the tests with a stand-in answer ran.

`docs/RUNBOOK.md` lists these as the first steps on the staging server.

## Rules that are never broken

1. The company's name is always written in full: Intrinsic Technology Group.
2. Sample data only. No real client data in this folder, in tests or in git.
3. No invented facts, results, certifications or guarantees.
4. No secrets in git. Only the `.env.example` files with names.
5. A person can only see and change the data of their own organization. The organization comes from the session on the server, never from the app.
6. The website stays untouched until the client approves the design of the "Client Login" button and the app page.
7. Nothing goes live for real clients, on the public website or in the app stores without the client's written approval.

## Where to read next

- `docs/DEMO_SCRIPT.md` to show the product in five minutes.
- `docs/DECISIONS.md` for what was decided, what was changed from the brief and what is still open.
- `docs/RUNBOOK.md` to put it on a server.
- `docs/SECURITY.md` before anyone outside the team gets an account.
