# Review demo on one web address

A way to put the whole platform in front of a reviewer with one link: the API, the client
portal with the staff console, the phone app's browser preview and a start page that says what
to open and who to sign in as. It runs as one small service (written for Render, works on any
host that runs a Docker image). Everything in it is sample data, kept in memory.

**This is not production.** Production runs the API behind nginx with a real database, as
`docs/RUNBOOK.md` describes. Nothing here may hold real client data.

| Address | What it is |
| --- | --- |
| `/` and `/staff` | The client portal and the staff console |
| `/app/` | The phone app in its browser preview, full screen (best on a phone) |
| `/review` | The start page for reviewers: three ways in, the sample people, films, documents |
| `/review/phone` | The phone app preview in a phone-sized frame, for a computer |
| `/api/v1/...` | The API |

## What is in this folder

| File | What it does |
| --- | --- |
| `Dockerfile` | Builds the portal and the app preview, installs the API and what the monthly report PDF needs, and starts `serve.py`. The build stops if the image cannot make that PDF. |
| `serve.py` | One process for everything: `/api` goes to the API, the rest are files, with the same page rules as `deploy/nginx-portal.conf`. |
| `squeeze.py` | Keeps a compressed copy beside each text file while the image is built, so the server never compresses while serving. |
| `requirements.txt` | The API's packages plus the in-memory database stand-in. |
| `site/` | The start page, the phone frame page, their styles and fonts. |
| `site/media/` | Films and documents shown on the start page. **Only on the review branch** (see below). Without the folder the start page leaves those sections out. |

## Settings

Set these where the service runs. Never write a value into a file of this repository.

| Name | Value |
| --- | --- |
| `JWT_SECRET` | At least 32 random characters |
| `ENCRYPTION_KEY` | At least 32 random characters, different from the first |
| `DEMO_FIXED_CODE` | Six digits of your choice. The sample people sign in with it, in both steps. Not the value used in the tests. Hand it to reviewers yourself; no page shows it. |
| `REVIEW_SLEEPS_WHEN_IDLE` | `true` on a plan that puts the service to sleep when nobody uses it. The start page then says so. |
| `DEMO_STAFF_ACCOUNTS` | Optional. Staff accounts for the people who review the demo, so they sign in to the staff console with their own work email and the demo code, and see their own names instead of the sample staff. Entries are separated by `;`, the parts by `\|`: `address\|Full name\|role\|job title` (the job title may be left out). Roles: `technician`, `account_manager`, `administrator`, `super_administrator`. No page lists these addresses and no email is sent to them. The start line of the server says how many were set up. |

Set by the image, change only with a reason: `ENV=staging`, `DEMO_MODE=true`,
`MONGO_URL=memory://`, `PUSH_ENABLED=false`, `LOCAL_STORAGE_DIR=/data/uploads`.

`PORTAL_URL` and `CORS_ORIGINS` are taken from `RENDER_EXTERNAL_URL` on Render. On another host,
or with your own domain, set both to the https address people open, exactly as they open it:
the live connection of the portal is only accepted from that address.

## On Render

1. New web service from this repository, branch `review/client-platform-demo`.
2. Language: Docker. Root directory: `client-platform`. Dockerfile path: `./deploy/render/Dockerfile`.
3. Health check path: `/api/v1/health`.
4. Add the four settings above.

The free plan is enough to look at the demo. It puts the service to sleep after a quiet
quarter of an hour; the next visit waits about a minute, and the sample data starts fresh.
A paid plan keeps it awake. That is a paid service: the owner decides.

## The two branches

- `feature/client-platform` holds the product. This folder is part of it, without `site/media/`.
- `review/client-platform-demo` is the same code plus `site/media/` (about 34 MB of films and
  PDFs). The demo is deployed from it. It is never merged: films do not belong in the product's
  history. To bring the demo up to date, merge `feature/client-platform` into it and push.

The films in `site/media/` are the screen recordings of 25 December 2026 with the sign-in code
blurred, because the demo's code is not the one typed in the films.

## Run it on your own computer

```
cd portal && npm ci && npm run build && cd ..
cd mobile && npm ci && APP_WEB_BASE=/app npx expo export --platform web --output-dir dist-web && cd ..
ENV=local DEMO_MODE=true DEMO_FIXED_CODE=<six digits> PUSH_ENABLED=false \
  PORTAL_URL=http://127.0.0.1:10000 CORS_ORIGINS=http://127.0.0.1:10000 \
  api/.venv/bin/python deploy/render/serve.py
```

Then open `http://127.0.0.1:10000/review`.

## Check it

With the demo running on your computer:

```
make e2e-demo DEMO_CODE=<the same six digits>
```

It runs the portal journeys, the app journeys and the keyboard walk against this one address,
and `scripts/demo_e2e.py`, which checks what only matters here: the start page and its files;
the portal and the phone app signed in as two different people in one browser (each keeps its
own identity and its own live updates, and signing out of one leaves the other signed in); and
that the portal's service worker leaves the start page and the phone app alone.

## Good to know

- The portal and the staff console share one sign-in per browser, as on any website. To look at
  both side by side, open one in a private window. The phone app preview signs in on its own.
- No email leaves the demo unless a mailbox is set (`SMTP_HOST` and the values beside it). Sample
  people never receive mail in any case.
- The limits per network address may count every visitor as one, because the host's proxy
  stands between the visitor and the server. They are wide enough for a review.
- To take the demo down, suspend or delete the service. Nothing needs to be saved first.
