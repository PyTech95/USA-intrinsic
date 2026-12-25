# Security

What the client platform protects, from whom, how, and what must still be checked before a
real client signs in. Written on 25 December 2026 for the first version.

This page describes what was built. It is not a certificate, and the platform makes no claim
of compliance with any standard. An independent review (section 7) comes before launch.

## 1. What is protected

| Asset | Why it matters |
|---|---|
| Requests, chats and attachments | They describe a client's IT problems and can contain screenshots of their systems. |
| Sign-in (accounts, sessions, authenticator secrets) | Whoever signs in as a manager can approve purchases, add users and read reports. |
| Staff accounts | A staff session sees every organization. |
| Documents in the vault | Agreements, reports, policies. |
| Security advisories and notices | A forged advisory would itself be a phishing attack. |
| The audit log | It is the record of who did what. |

Out of scope by design: the platform stores no payment data, no passwords, and has no field
for patient or customer personal information. The request form says: "Please do not include
patient or customer personal information."

## 2. Who might attack, and how

| # | Threat | Controls in the platform |
|---|---|---|
| T1 | A user of one client reads another client's data by changing an id. | Every query is built from the organization in the server-side session. Records of another organization answer `404`. Tested for every data endpoint (`tests/test_tenant_isolation.py`). |
| T2 | An employee does what only a manager may do. | One permission table on the server (`app/permissions.py`), checked on every call. A test for every row (`tests/test_permissions.py`). The apps only hide; they never decide. |
| T3 | Someone guesses or steals a sign-in code. | Codes are 6 digits, valid 10 minutes, five tries, five an hour per address; stored only as a keyed hash; the answer is the same whether the address exists or not. A second step with an authenticator app (always for staff). |
| T4 | A stolen session token. | Access tokens live 15 minutes. Refresh tokens work once; a reused one signs the device out. Sessions are listed under "Devices signed in" and can be ended there. An email goes out on a sign-in from a new device. |
| T5 | A script injected into a page steals the session. | Browser sessions are in HttpOnly cookies; nothing is in `localStorage`. The portal loads no code from other sites, and nginx sends a Content-Security-Policy that allows scripts from the portal only. |
| T6 | Another website makes the browser act for a signed-in user (CSRF). | Cookies are SameSite=Lax, and every changing call must carry a token in a header that another site cannot read. |
| T7 | A malicious file is uploaded. | Type is decided from the content, not the name; only photos, short videos, voice notes and PDFs; size and length limits; files are stored outside the web root under random names and are sent back, with their checked type and "nosniff", only to people who may see the request or document. No type that a browser would run (HTML, SVG, scripts) is accepted. Location and camera details are removed from pictures. **A virus scanner is not connected yet** (the hook is `scan_for_viruses` in `app/files/router.py`). |
| T8 | A phone is lost or left unlocked. | Optional app lock with Face ID or fingerprint, back on after 5 minutes in the background. Notifications on the lock screen carry no details. A manager or the service desk can sign the device out and reset the authenticator. Tokens are excluded from device backups. |
| T9 | Someone phones the service desk pretending to be a client. | Optional caller identity check: the real user confirms in the app (off by default per organization). |
| T10 | A staff member reads or changes more than their role allows, or covers their tracks. | Staff roles (service desk, account manager, administrator, super administrator). Only a super administrator changes an administrator's account or the email a person signs in with; the person is signed out everywhere and the old address is told. The audit log is append only: there is no endpoint that edits or deletes an entry, and a test proves it. |
| T11 | Sample data is mistaken for real data, or a demo backdoor reaches production. | Sample data is labelled "Sample data". The demo providers serve the sample organization only. The API refuses to start in production with `DEMO_MODE=true` or with the in-memory database. The demo code opens sample accounts and the accounts a demo made for named people (`DEMO_STAFF_ACCOUNTS`), nothing else, and that setting is refused outside demo mode. |
| T12 | The email channel is abused to phish clients. | Emails are built from one template with no forms, no shortened links, no requests for a password or code, https links only; a check refuses anything else before sending (`assert_safe_email`). No tracking pixels. |
| T13 | Flooding: many requests, uploads or sign-in attempts. | Limits per person and per network address inside the API (`docs/API.md`), and a limit in nginx in front of the sign-in endpoints. |
| T14 | The desktop app is turned into a way to run code on a computer. | Sandbox and context isolation; the page has no Node.js; seven small functions only; navigation limited to the portal; see `desktop/README.md`. |
| T15 | Secrets leak through git. | Only `.env.example` files with names are in the folder. `make check` scans for anything that looks like a secret. |

## 3. Data kept on each device

| Device | What is kept | Where |
|---|---|---|
| iPhone, Android | Refresh token and a device id | Keychain / Keystore, this device only |
| | The last good copy of lists and details, drafts, requests waiting to be sent | App storage; removed at sign-out |
| Browser | Session cookies (HttpOnly) and one request-forgery token | The browser's cookie store |
| Desktop app | The same cookies, the window size, the "start with Windows" choice | The app's own folder in the user's profile |

## 4. Data kept on the server, and for how long

| Data | Kept | How it is removed |
|---|---|---|
| Sign-in codes | 10 minutes | By the database |
| Sessions | 60 days after their last use | By the database |
| Request attachments | 24 months (draft, decision 11) | A job that runs every six hours; the file and its record |
| Uploaded files that were never attached | 7 days | The same job |
| Audit log | 24 months (draft, decision 11) | The same job |
| Requests and chats | While the organization is a client | Not removed automatically; to be agreed with the client |
| A removed user | The name becomes "Former user" at once; email, phone and job title are erased; their push tokens, notification list, saved questions and lesson progress are deleted. Their requests and chat messages stay with the organization. | When a manager or staff removes the user, or carries out a deletion request |
| Network addresses | Never stored as such; only a keyed hash, in the audit log | With the audit entry |

The retention periods are settings. They are drafts until Intrinsic Technology Group
approves them together with the Privacy Policy wording.

## 5. Secrets

| Name | Used for | Rule |
|---|---|---|
| `JWT_SECRET` | Signing session tokens | At least 32 random characters. Changing it signs everyone out. |
| `ENCRYPTION_KEY` | Encrypting authenticator secrets in the database | At least 32 random characters. **Losing it means every user must set up the authenticator app again.** Keep a copy in the organisation's password manager. |
| `SMTP_PASSWORD`, `EXPO_ACCESS_TOKEN` | Email, push | In the server's environment file only |
| `REVIEW_ACCOUNT_CODE` | The app stores' review account | Six digits, set only during a store review, then cleared. It opens one account of the sample organization and nothing else. |
| `DEMO_FIXED_CODE` | Demo servers | Never the value used in the tests; never in production |
| `DEMO_STAFF_ACCOUNTS` | Demo servers, where the service runs | Names and work emails of real people: never in a file of this folder, never in production |

All of them live in `/etc/client-platform/api.env` on the server, readable by the service
user only. The API refuses to start outside local development with a short `JWT_SECRET` or
`ENCRYPTION_KEY`, or with a wildcard in `CORS_ORIGINS`.

## 6. Review checklist (for every change)

- [ ] `make check` passes, including the text scan.
- [ ] A new endpoint that returns client data has a tenant-isolation test (a user of another organization gets `404`).
- [ ] A new action has a row in the permission table and a test for every role.
- [ ] The organization and the user come from the session, never from the request body or the address.
- [ ] Anything staff-only (internal notes, staff fields) has a test that a client does not receive it.
- [ ] New text for people uses the full company name and plain words, and makes no promise the service cannot keep.
- [ ] No new third-party service, tracker or analytics library. New open-source libraries have an MIT, BSD, Apache-2.0 or ISC license.
- [ ] New settings are in `.env.example` with a name and no value.
- [ ] Push and email texts stay general; details only after sign-in.
- [ ] A change to sign-in, sessions or permissions is read by a second person.

## 7. Sign-off before real clients (to be completed with Intrinsic Technology Group)

Nothing here has been signed off yet. Each line needs a name and a date.

| # | Check | Done by | Date | Result |
|---|---|---|---|---|
| 1 | All API tests pass against the real MongoDB server on staging (`TEST_MONGO_URL=... make check-api`) | | | |
| 2 | The five core journeys on a real iPhone and a real Android phone, including the app lock and push notifications | | | |
| 3 | The same journeys with VoiceOver and TalkBack, with large text, and with reduced motion | | | |
| 4 | An independent security test of the API, the portal and the staff console (sign-in, tenant isolation, uploads) | | | |
| 5 | A virus scanner is connected to uploads, or the risk is accepted in writing | | | |
| 6 | The sending mailbox has SPF, DKIM and DMARC set, and a sign-in code arrives in under a minute | | | |
| 7 | nginx: `https` only, the headers of `deploy/nginx-portal.conf` are present (check with `curl -sI`), the API is not reachable on port 8100 from outside | | | |
| 8 | Backup runs nightly, and a restore into an empty database was tried and timed (`docs/RUNBOOK.md`) | | | |
| 9 | `JWT_SECRET` and `ENCRYPTION_KEY` are random, different from staging, and stored in the password manager | | | |
| 10 | `DEMO_MODE=false` in production; the sample organization does not exist there, or exists only for the store review account | | | |
| 11 | Retention periods and the Privacy Policy paragraph about the app are approved by the client | | | |
| 12 | Staff accounts: every staff member has their own account with the authenticator app; no shared accounts | | | |
| 13 | The client's own security lead has read this page and section 2 | | | |
| 14 | The desktop installer is signed, and was installed and tried on a managed Windows 11 computer | | | |
| 15 | The three speed targets of the brief were measured on staging and on a real mid-range Android phone (`docs/ARCHITECTURE.md`, "What still has to be measured") | | | |
| 16 | A person used the portal with the keyboard alone and with a screen reader (`make e2e` only proves the mechanics) | | | |

## 8. A finding outside this folder

While reading the website's code, something was found that concerns the website repository and
not this folder. It was reported to PyTech Digital privately on 25 December 2026. It is not
described here, because this repository can be read by anyone. Nothing of it was used, copied
or changed.

## 9. Known limits of this version

- No virus scanning of uploads yet (section 2, T7).
- One API process; the limits per person are counted in its memory and start again when it restarts.
- The API was tested on an in-memory stand-in for MongoDB, not yet on a real server.
- The phone app was tested as bundles and in a browser preview, not yet on real phones.
- No independent security test has been done.
- Crash reporting is off, so a crash on a client's phone is not reported to anyone.
