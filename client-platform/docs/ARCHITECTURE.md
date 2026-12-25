# Architecture

One API holds all data and all rules. Three kinds of screens talk to it: the phone app, the
web portal (which also contains the staff console), and the desktop app, which is a window
around the portal. The website is a separate system; the platform only reads its public
article list.

## The picture

```mermaid
flowchart LR
  subgraph People
    C[Client user<br/>employee, manager, executive]
    S[Staff<br/>service desk, account manager,<br/>administrator, super administrator]
  end

  subgraph Apps
    M[Phone app<br/>iPhone and Android<br/>mobile/]
    P[Client portal<br/>portal/ at /]
    K[Staff console<br/>portal/ at /staff]
    D[Desktop app<br/>Windows, macOS<br/>desktop/]
  end

  subgraph Server
    N[nginx<br/>one host name, https]
    A[Platform API<br/>FastAPI on 127.0.0.1:8100<br/>api/]
    DB[(MongoDB<br/>intrinsic_client_platform)]
    F[(Uploaded files<br/>outside the web root)]
  end

  subgraph Outside
    W[Website<br/>public article list]
    E[Expo push service]
    X[SMTP mailbox]
    MS[Microsoft sign-in<br/>switched off until registered]
  end

  C --> M & P & D
  S --> K
  D -- shows --> P
  M -- "https + WebSocket<br/>token in the Authorization header" --> N
  P & K -- "https + WebSocket<br/>HttpOnly cookies" --> N
  N -- "/api" --> A
  N -- "static files" --> P
  A --> DB & F
  A -- reads --> W
  A -- sends --> E & X
  M & P -. "sign-in page" .-> MS
  A -. "checks the Microsoft token" .-> MS
```

The same in words: every request from an app goes through nginx on one host name. `/api`
goes to the API on port 8100; everything else is the portal's static files. The API is the
only program that touches the database and the uploaded files.

## What happens when someone asks for help

1. **The person writes a request** in the app or the portal: a category, a sentence, a photo.
   The photo is uploaded first (`POST /files`); the phone makes it smaller before sending.
   The API recognises the file by its content, removes location and camera details from
   pictures, and stores it under the organization's folder.
2. **The request is created** (`POST /tickets`). The API takes the organization and the
   office from the signed-in session, never from what the app sent. The subject is the first
   sentence. A reference chosen by the app makes a repeated send harmless, which is how a
   request written offline can be sent later without duplicates.
3. **Everyone who should know is told.** The requester gets an email ("we have your
   request") and an entry in the app's notification list. Staff get an entry and, in the
   staff console, a sound. The live channel sends a small signal, "request X changed", to the
   connected apps of the people who may see it.
4. **The service desk works on it** in the staff console: assign, reply in the chat, write
   internal notes, change the status. Each change is an event on the request's timeline, a
   push notification with general wording, and a live signal.
5. **The apps follow along.** On a signal (or every 10 seconds without a live connection)
   they read the request again through the normal endpoints, where every permission check
   runs again.
6. **Resolved.** The person answers "It works now" (the request closes) or "Still not
   working" (it reopens), and is asked "How did we do?". Without an answer the request closes
   by itself after `auto_close_days`.
7. **The numbers** on the manager's Overview and in the monthly PDF report are counted from
   these requests, for the organization and month asked for.

## Who is who (sign-in)

- **Email code, then authenticator app.** A 6-digit code by email (valid 10 minutes, five
  tries), then a code from an authenticator app. Staff always need the second step; for
  clients it is on unless switched off for their organization.
- **Phone:** the API answers with an access token (15 minutes) and a refresh token. The
  access token stays in memory; the refresh token is kept in the Keychain or Keystore. With
  the app lock on, Face ID or the fingerprint opens the app, and the lock returns after
  5 minutes in the background.
- **Browser and desktop app:** the same tokens travel in HttpOnly cookies that scripts cannot
  read, plus a separate token that every changing request must repeat in a header.
- **Refresh tokens work once.** An old one presented again signs that device out.
- **Microsoft 365** (switched off): the app or portal sends the person to Microsoft's sign-in
  (authorization code with PKCE, work accounts only), then hands the resulting ID token to
  the API, which checks its signature, audience, issuer, expiry and one-time value, and maps
  the tenant to an organization.

Every data endpoint builds its database query from the session's organization. Managers
limited to certain offices get those offices added to the query. Staff endpoints live under
`/staff` and need a staff session.

## The API, folder by folder

| Folder | What it holds |
|---|---|
| `app/main.py`, `config.py`, `deps.py`, `errors.py` | Start-up, settings from the environment, "who is calling" for every endpoint, the error format |
| `app/permissions.py` | The single table of who may do what. Every server-side check uses it. |
| `app/auth/` | Email codes, authenticator app, Microsoft, sessions, refresh, sign-out |
| `app/me/`, `app/users/` | Profile, notification settings, push token, Home; inviting and managing users |
| `app/tickets/`, `app/chat/`, `app/files/` | Requests, their timeline, chat (REST plus the live channel), uploads |
| `app/approvals/`, `app/catalog/` | Approvals; new employee, leaver, purchase, service and visit requests |
| `app/notices/`, `app/security/`, `app/kb/`, `app/documents/`, `app/dashboard/` | Notices and events, advisories and email reports and the identity check, knowledge base, document vault, numbers and the PDF report |
| `app/next/`, `app/integrations/` | The seven next-release features and the adapters behind them |
| `app/admin/` | Everything under `/staff`: queue, organizations, users, publishing, reports, audit log, settings |
| `app/notifications/`, `app/publishing.py`, `app/jobs.py`, `app/retention.py` | In-app, push and email notices; scheduled publishing; the timer; deleting old data |
| `app/seed/` | The sample organization |

## Adapters

Each outside system sits behind a small interface with a working default, so a real
connection can be added without changing the apps.

| Interface | Default now | Later |
|---|---|---|
| `ServiceDeskAdapter` | `builtin`: the staff console is the service desk | The tool Intrinsic Technology Group names; requests carry an idempotency key and a `sync_status` for that day |
| `MonitoringProvider`, `AssetProvider` | `demo`: sample numbers for the sample organization only; devices can also be entered by staff | The client's monitoring and asset tools |
| `BillingProvider` | `demo` | The client's billing system |
| `AssistantProvider` | Search-only: shows the best-matching knowledge base article as written | A language model, after the client approves provider and data handling |
| `ArticleSource` | The website's public article list, cached 15 minutes, last good list kept if the website is down | |
| `Storage` | Local disk outside the web root | Object storage with the same four methods |
| Identity | Email code and authenticator app | Microsoft 365 once the app registration exists |

## Work on a timer

Inside the API process, once a minute (`RUN_JOBS=true`): publish what was scheduled, close
resolved requests after `auto_close_days`, expire unanswered identity checks, pick up changes
from a service desk connector if there is one. A few times a day: create last month's report
for each organization (during the first five days of a month) and delete what is older than
the retention periods.

## One process, on purpose

The live-update hub, the rate limiter and the timer live in the memory of one API process.
That is the launch set-up and is enough for a pilot. Before starting a second process:

- give the hub and the rate limiter a shared channel (Redis is the usual choice; both have
  two small methods to replace),
- set `RUN_JOBS=false` on every process but one.

## Data

MongoDB database `intrinsic_client_platform`, used by nothing else. Collections that belong
to a client organization carry `org_id`, and their indexes start with it.

| Collection | Holds | Main indexes |
|---|---|---|
| `organizations` | Client organizations, offices, feature switches | `id`, `slug`, Microsoft tenant ids |
| `users` | Client and staff users | `id`, `email` (unique), `org_id + status + role` |
| `sessions` | One per signed-in device | `id`, `user_id + revoked_at`, expiry |
| `otp_codes`, `ms_nonces` | Sign-in codes (hashed) and one-time values | expiry |
| `push_tokens` | Push addresses of phones | `expo_token` (unique), `user_id` |
| `tickets` | Requests | `number` (unique), `org_id + requester_id`, `org_id + status`, `org_id + location_id`, queue order for staff |
| `ticket_events`, `messages`, `attachments` | Timeline, chat, files | `org_id + ticket_id + created_at` |
| `approvals` | Approvals | `org_id + status`, `approver_ids + status` |
| `notices`, `advisories`, `advisory_reads`, `events`, `event_registrations` | Published content and who read or registered | `published + publish_at`, unique per user |
| `kb_articles`, `documents`, `service_catalog` | Knowledge base (with a text index), vault, catalog | `org_id + category` |
| `notifications` | The in-app list | `user_id + created_at` |
| `audit_log` | Who did what; append only | `at`, `org_id + at`, `action + at` |
| `verifications`, `deletion_requests` | Identity checks, account deletion requests | `user_id + status` |
| `assets`, `licenses`, `invoices`, `security_snapshots`, `lessons`, `lesson_progress`, `roadmap_items`, `ai_conversations` | Next-release features | `org_id + …` |
| `counters`, `cache`, `settings` | Request numbers, cached article list, service settings | unique key |

The complete list is `INDEXES` in `api/app/db.py`; the API creates the indexes at start.

## The apps

- **Portal** (`portal/`): React, Vite, TypeScript, Tailwind. One strings file. The staff
  console is a separately loaded part of the same app under `/staff`. It can be installed as
  a web app; its worker caches only the page shell, never anything from `/api`.
- **Phone app** (`mobile/`): Expo and React Native with file-based routes in `app/`. Lists
  and details keep their last good answer on the phone, so they open without a connection
  with the line "You are offline. Showing saved information.". A request written offline
  waits in an outbox and is sent when the connection returns.
- **Desktop app** (`desktop/`): Electron. It loads the portal and nothing else; see
  `desktop/README.md` for its safety rules.

Types shared by the three parts are generated from the API's own description
(`docs/openapi.json`, `make gen-api-types`).

## Accessibility and speed

### What is built in

- **Names.** Every button, link and field has a name a screen reader can say. Pictures that
  only decorate are hidden from it.
- **Keyboard (portal, staff console, desktop app).** Everything can be reached with Tab. The
  first stop on a signed-in page is the link "Skip to the content". The focus mark is navy on
  light surfaces and amber on the blue ones; a blue container carries the class `on-dark`.
  Dialogs take the focus, keep Tab inside, close on Escape and give the focus back (`Modal`
  and `useDialogKeys` in `portal/src/components/ui.tsx`).
- **Screen readers on the phone.** A card is read as the words it shows; a hint says what a
  tap does; a dot or a count has its own spoken text; on, off, selected and expanded are
  given as states (`Tap`, `Mark`, `say` in `mobile/src/components/ui.tsx`).
- **Larger text.** The phone app follows the text size set on the phone, up to twice the
  normal size (less for the small labels inside chips and buttons, which would break).
- **Less motion.** With the system setting "reduce motion", the portal and the app only fade.
- **Colour is never the only signal.** A state always has words or an icon as well.

### What was measured (25 December 2026, sample data, on the machine where the code was written)

| Check | Result |
|---|---|
| Automatic scan of 32 portal and staff console pages (axe-core 4.14.1, its WCAG 2.1 A and AA rules) | No problems reported. |
| The same scan of 24 screens of the phone app's browser preview | One rule reported, on 17 elements: "the shown text is part of the spoken name". A second script compared both for every control and found no real difference; the scanner joins neighbouring words without a space. |
| Keyboard walk (`scripts/keyboard_check.py`): 54 pages and tabs, about 1,300 focus stops, 3 dialogs | Every stop shows a focus mark; the weakest is 5.8:1 against its background (3:1 is required). 22 tabs were opened with the arrow keys. All three dialogs keep and return the focus. |
| Live updates in the portal (a chat message and a status change sent by the service desk) | On the client's screen after 0.1 to 0.2 s. `make e2e` fails above 4 s, which is what happens when the live connection is refused and the page falls back to asking every 10 seconds. |
| The 14 endpoints the screens open with (lists, Home, the overview, the staff queue), 60 calls each | Slowest 95th percentile: 8 ms. One user, and the in-memory stand-in instead of MongoDB, so this only shows that nothing is slow by design. |
| First screen of the portal (production build, compressed as nginx sends it) | Largest text painted after 0.3 s; after 2.1 s when the browser imitates a slow phone (processor four times slower, 1.6 Mbit/s, 150 ms delay). The first visit loads about 370 KB. Without compression the same test took 4.9 s: the `gzip` lines in `deploy/nginx-portal.conf` matter. |

### What still has to be measured

The brief sets three targets. None of them can be proven on a developer's machine:

1. List endpoints answer in under 300 ms (95th percentile) with the sample data: measure on
   the staging server with the real MongoDB.
2. The portal's largest paint is under 2.5 s: measure against the staging address from an
   ordinary office connection (Chrome's Lighthouse does it).
3. The phone app starts in under 3 s on a mid-range Android phone: measure a release build
   on a real phone.

A scanner finds only part of what can go wrong for a person. VoiceOver on an iPhone,
TalkBack on an Android phone and a screen reader in the portal must be tried by a person
before real clients get accounts (`docs/SECURITY.md`, sign-off table).
