# Runbook

How to put the client platform on a server, keep it running, and get it back after a fault.
Written for the person on duty. Every command is meant to be copied.

**Status on 25 December 2026:** nothing is deployed anywhere. The steps below were written
from the files in `deploy/` and from how the website is deployed. They have not been run on a
real server yet. Section 2 is the list of things to prove on the staging server first.

## 1. What runs where

```
Browser, phone app, desktop app
        |  https (443)
      nginx                         deploy/nginx-portal.conf, its own server block
        |-- /                       files of the portal:   /var/www/client-platform/current/portal/dist
        |-- /api/, /api/v1/chat/ws  the API on 127.0.0.1:8100 (systemd: client-platform-api)
                                        |-- MongoDB, database intrinsic_client_platform
                                        |-- uploaded files: /var/lib/client-platform/uploads
                                        |-- out: the sending mailbox (SMTP), Expo's push service,
                                                 the website's public article list
```

| Thing | Place |
|---|---|
| Releases | `/var/www/client-platform/releases/<date>-<n>/` (a copy of this folder) |
| Live release | `/var/www/client-platform/current` (a link to one release) |
| Python environment | `/var/www/client-platform/venv` |
| Settings and secrets | `/etc/client-platform/api.env` (owner `clientplatform`, mode 600) |
| Uploaded files | `/var/lib/client-platform/uploads` |
| Backups | `/var/backups/client-platform` |
| Logs | `journalctl -u client-platform-api` (one JSON line per call, with a request id) |

The website (`/var/www/intrinsic`, port 8000, its own database) is a different system. Nothing
here touches it.

## 2. First time on the staging server: prove what could not be tested

Do these in order and write the result next to each one. Until they pass, do not invite a real
client.

| # | Check | How | Result, date, name |
|---|---|---|---|
| 1 | The API tests pass on the real MongoDB | `TEST_MONGO_URL='mongodb://...' make check-api`, with a MongoDB user that may create and drop databases. Every test makes its own database named `client_platform_test_...` and drops it afterwards; the live database is never touched. | |
| 2 | nginx accepts the site file | `sudo nginx -t` | |
| 3 | The security headers arrive | `curl -sI https://<portal host>/ \| grep -i -E 'strict-transport\|content-security\|x-frame'` | |
| 4 | The API is not reachable from outside except through nginx | From another machine: `curl -m 5 http://<server address>:8100/api/v1/health` must fail | |
| 5 | Live updates work through nginx | Open a request in two browsers, write a chat message in one, it appears in the other within a second (not after 10 seconds: that is the fallback, see section 10) | |
| 6 | An email arrives | Sign in with a real address; the code arrives in under a minute and is not in the spam folder | |
| 7 | The monthly PDF is created | Portal, signed in as a manager: Overview, "Monthly report (PDF)" | |
| 8 | Backup and restore | Section 7, including the restore test | |
| 9 | The five core journeys on a real iPhone and a real Android phone | `mobile/.maestro/README.md`, then by hand: camera, voice note, Face ID or fingerprint, a push notification on the lock screen | |
| 10 | The Windows app | Section 9 | |
| 11 | Speed | List endpoints: time `/api/v1/tickets?status=all&limit=50` and the other lists 50 times each with a manager's session; the 95th percentile must be under 300 ms. Portal: Chrome's Lighthouse against the staging address; largest paint under 2.5 s. Phone app: a release build on a mid-range Android phone opens in under 3 s. | |
| 12 | Screen readers and keyboard | `make e2e DEMO_CODE=...` on a demo server (it includes `scripts/keyboard_check.py`). Then a person: the five core journeys with VoiceOver, with TalkBack, with the largest text size, and in the portal with the keyboard alone. | |

## 3. Install on a new server

Ubuntu 24.04 or newer (its Python is 3.12; the API needs 3.11 or newer). Needed: nginx,
MongoDB 7 or newer (on this server or a managed one), Node.js 22 (only to build the portal),
`mongodb-database-tools` (for the backup), and the libraries the PDF report uses (WeasyPrint's
installation page lists them for other systems):

```
sudo apt install nginx python3-venv libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0
```

```
# 1. The service user and the folders
sudo useradd --system --home /var/lib/client-platform --shell /usr/sbin/nologin clientplatform
sudo mkdir -p /var/www/client-platform/{releases,well-known} /etc/client-platform \
              /var/lib/client-platform/{uploads,cache} /var/backups/client-platform
sudo chown -R clientplatform: /var/lib/client-platform /var/backups/client-platform

# 2. The settings
sudo cp deploy/api.env.production.example /etc/client-platform/api.env
sudo nano /etc/client-platform/api.env            # fill in; the file explains each line
sudo chown clientplatform: /etc/client-platform/api.env && sudo chmod 600 /etc/client-platform/api.env

# 3. The first release: section 4

# 4. The service
sudo cp deploy/client-platform-api.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now client-platform-api
curl -s http://127.0.0.1:8100/api/v1/health/ready      # {"status":"ready",...}

# 5. nginx: put the real host name in the site file, get a certificate for it, then
sudo cp deploy/nginx-portal.conf /etc/nginx/sites-available/client-portal
sudo sed -i 's/portal\.example\.com/<portal host>/g' /etc/nginx/sites-available/client-portal
sudo ln -s /etc/nginx/sites-available/client-portal /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# 6. The first super administrator of the staff console
sudo -u clientplatform bash -c 'set -a; . /etc/client-platform/api.env; set +a; \
  cd /var/www/client-platform/current/api && /var/www/client-platform/venv/bin/python -m app.manage \
  create-admin --email name@company.com --name "Full Name"'
# That person opens https://<portal host>/staff, signs in with a code sent to that address,
# sets up the authenticator app, and invites everyone else from the staff console.
# Only a super administrator can make administrators. Make a second super administrator soon.

# 7. The nightly backup: section 7
```

The MongoDB user in `MONGO_URL` needs read and write on the one database only. If MongoDB is
on the same server, keep it on `127.0.0.1` and switch its access control on.

## 4. Deploy a new version

```
REL=/var/www/client-platform/releases/$(date +%F)-1
sudo mkdir -p "$REL"
# from a clean checkout of the release; local settings and local uploads never travel
sudo rsync -a --delete --exclude node_modules --exclude .venv --exclude dist --exclude dist-web \
     --exclude '.env' --exclude uploads <checkout>/client-platform/ "$REL"/

# API: exact versions from the release
sudo test -d /var/www/client-platform/venv || sudo python3 -m venv /var/www/client-platform/venv
sudo /var/www/client-platform/venv/bin/pip install --quiet -r "$REL/api/requirements.txt"

# Portal: build inside the release (or build elsewhere and copy portal/dist)
cd "$REL/portal" && sudo npm ci --no-audit --no-fund && sudo npm run build

# Switch, restart, check
sudo ln -sfn "$REL" /var/www/client-platform/current
sudo systemctl restart client-platform-api
curl -s http://127.0.0.1:8100/api/v1/health/ready
curl -s -o /dev/null -w '%{http_code}\n' https://<portal host>/            # 200
```

Then sign in to the portal and open one request. People who are signed in stay signed in. An
open portal page picks up the new version at its next reload.

The API creates missing database indexes when it starts. There are no other migration steps in
this version; if a later version needs one, it is written at the top of that release's
`docs/DECISIONS.md`.

## 5. Go back to the previous version

```
ls /var/www/client-platform/releases
sudo ln -sfn /var/www/client-platform/releases/<previous> /var/www/client-platform/current
sudo /var/www/client-platform/venv/bin/pip install --quiet -r /var/www/client-platform/current/api/requirements.txt
sudo systemctl restart client-platform-api && curl -s http://127.0.0.1:8100/api/v1/health/ready
```

Keep the last five releases. Data is not rolled back by this; for that see section 7.

## 6. What runs by itself

Inside the API process, once a minute:

| Job | What it does |
|---|---|
| Publishing | Sends the notifications of notices, advisories and events whose publish time has come |
| Closing | Closes requests that have been "Resolved" for 5 days without an answer (the number is a setting) |
| Identity checks | Marks unanswered "Is this really you?" checks as expired |
| Monthly report | During the first days of a month, creates last month's PDF for every organization and puts it in Documents (every six hours) |
| Retention | Deletes attachments and audit entries older than the retention periods, and uploads that were never attached after 7 days (every six hours) |

Only one API process may run them. If a second process is ever started, set `RUN_JOBS=false`
for it, and read `docs/ARCHITECTURE.md` first: live updates need a shared channel then.

## 7. Backup and restore

**Backup.** `deploy/backup.sh` writes one file per night with the database and the uploaded
files, keeps 14 days, and can encrypt it and copy it to another machine
(`/etc/client-platform/backup.env`, described at the top of the script).

```
sudo -u clientplatform crontab -e
30 2 * * *  /var/www/client-platform/current/deploy/backup.sh >> /var/lib/client-platform/backup.log 2>&1
```

A backup that stays on the same server does not survive the loss of that server. Set
`BACKUP_REMOTE` and `BACKUP_GPG_RECIPIENT`.

**Restore.**

```
# 0. Stop the API so nothing changes while restoring
sudo systemctl stop client-platform-api

# 1. Unpack the chosen backup (decrypt first if it ends in .gpg:  gpg --output x.tar --decrypt x.tar.gpg)
mkdir /tmp/restore && tar -C /tmp/restore -xf /var/backups/client-platform/client-platform-<stamp>.tar
cd /tmp/restore && sha256sum -c SHA256SUMS

# 2. The database. --drop replaces the collections with the ones in the backup.
printf 'uri: "%s"\n' "<the MONGO_URL value>" > mongo.yaml && chmod 600 mongo.yaml
mongorestore --config mongo.yaml --gzip --archive=database.archive.gz --drop \
             --nsInclude 'intrinsic_client_platform.*'
rm mongo.yaml

# 3. The uploaded files
sudo -u clientplatform tar -C /var/lib/client-platform/uploads -xzf uploads.tar.gz

# 4. Start and check
sudo systemctl start client-platform-api && curl -s http://127.0.0.1:8100/api/v1/health/ready
rm -rf /tmp/restore
```

Everything written after the backup was taken is lost. Tell the service desk which hours are
affected.

**Restore test (do it once on staging, then every three months).** Restore into a second
database name, so the live data is not touched: add
`--nsFrom 'intrinsic_client_platform.*' --nsTo 'cp_restore_test.*'` to the `mongorestore`
line, then compare the counts of `tickets`, `users` and `messages` with the live database
(`db.tickets.countDocuments({})` in `mongosh`), open one attachment from the unpacked
`uploads.tar.gz`, and drop `cp_restore_test`.

| Date | Backup file | Restored into | Counts match | Time needed | Done by |
|---|---|---|---|---|---|
| not done yet | | | | | |

The backup script passed a syntax check where it was written. `mongodump` and `mongorestore`
were not available there, so neither the backup nor the restore has been run yet.

## 8. Demo server, sample data, and the store review account

**Demo server.** `ENV=staging`, `DEMO_MODE=true`. The sign-in page then lists the sample
accounts. Choose your own `DEMO_FIXED_CODE` (six digits, not a value that appears anywhere in
this folder) and give it only to the people who show the product. Without it, the API makes a
new code at each start and writes it to its log.

`make seed-demo` **empties the whole database** and loads the sample organization. It refuses
to run where `ENV` is not `local` and `DEMO_MODE` is not `true`. To add the sample organization
next to existing data without deleting anything:

```
sudo -u clientplatform bash -c 'set -a; . /etc/client-platform/api.env; set +a; \
  cd /var/www/client-platform/current/api && /var/www/client-platform/venv/bin/python -m app.seed.demo --keep'
```

The sample requests then take the next free request numbers.

**Review demo on one address.** To show the whole platform with one link and no server of your
own, `deploy/render/` holds a Docker image and a small server that serve the API, the portal,
the phone app's browser preview and a start page for reviewers from one address, with the
sample data kept in memory. It is for looking at, never for real data. How to put it up, its
settings and how to check it: `deploy/render/README.md`. It can be set up for named people,
who then sign in to the staff console with their own work email (`DEMO_STAFF_ACCOUNTS`).

**Store review account.** Apple and Google sign in to the app during a review. Set
`REVIEW_ACCOUNT_EMAIL` (a mailbox that exists) and a `REVIEW_ACCOUNT_CODE` of six digits of your own choice, add the sample
organization with `--keep`, and restart. That one account then signs in with that code and
without the second step, and it sees the sample organization only. The API gives this
shortcut to no account of a real organization and to no staff account, whatever the setting
says. After the review, empty both values and restart. Details: `docs/STORE_LISTING.md`.

## 9. The apps

**Phone app.** Settings are in `mobile/.env` (`mobile/.env.example` explains them).
`APP_VARIANT=demo` builds the demo app (`com.pytechdigital.intrinsicdemo`),
`APP_VARIANT=production` the store app.

```
cd mobile
npx eas-cli build --profile preview --platform android        # an APK to install directly
npx eas-cli build --profile production --platform all         # store builds
```

Expo's build service needs an Expo account and has a free plan with a monthly limit; check the
current limit before relying on it, and ask the owner before choosing a paid plan. Without the
service: `npx expo prebuild`, then build with Android Studio, and with Xcode on a Mac. Push
notifications need `EAS_PROJECT_ID`, an Apple push key and a Firebase project for Android, set
up once in the Expo project (Expo's documentation, "Push notifications setup").

**Windows app.** On a Windows computer: put the real portal address in
`desktop/app.config.json`, then `cd desktop && npm ci && npm run dist`. The installer appears
in `desktop/dist/`. Sign it (see `desktop/README.md`). Then the five checks on a real Windows 11
computer:

| # | Check | Expected |
|---|---|---|
| 1 | Install as a normal user, without administrator rights | Installs into the user's profile; a Start menu entry and a tray icon appear |
| 2 | Sign in, close the window, have a staff member reply to a request | A Windows notification appears; clicking it opens that request |
| 3 | Press `Ctrl + Shift + F1` while another program is in front | The request form opens |
| 4 | On the request form, "Add a picture of my screen" | The window steps aside, the picture shows the screen without the app, and it is attached |
| 5 | Unplug the network, open the app, plug it back in | A plain "cannot reach the portal" page with "Try again", then the portal |

## 10. Faults and what to do

| What people see | Likely cause | Do this |
|---|---|---|
| Portal loads, every action says "Something went wrong" | The API is down | `systemctl status client-platform-api`, `journalctl -u client-platform-api -n 50`. Restart it. |
| The API does not start | A setting is missing or unsafe; the log line begins "The API cannot start:" and names it | Fix `/etc/client-platform/api.env`, restart |
| `/health/ready` answers 503 | MongoDB cannot be reached | `systemctl status mongod`; check `MONGO_URL`; disk space |
| No sign-in code arrives | SMTP settings are missing or wrong, or the mailbox refuses the server | `journalctl -u client-platform-api \| grep email_` shows `email_not_sent_no_smtp` or `email_send_failed`; test the mailbox with the same settings; check SPF and DKIM. The sign-in page always says a code was sent, so that it does not reveal which addresses have an account. |
| Everyone is signed out at once | `JWT_SECRET` changed | Expected after changing it. People sign in again. |
| Nobody can pass the authenticator step | `ENCRYPTION_KEY` changed or lost | Put the old key back. If it is lost: staff console, Users, "Reset multi-factor sign-in" for each user; each sets up the authenticator app again at the next sign-in. |
| A chat message or a status change shows only after about 10 seconds (portal, staff console, Windows app) | The live connection is refused or blocked, and the page asks every 10 seconds instead | First the API log (`journalctl -u client-platform-api \| grep "Live connection refused"`): it names the address the page was opened at. That address must be in `PORTAL_URL` or `CORS_ORIGINS` exactly (https, host, no slash at the end). If the log is silent, check the `location = /api/v1/chat/ws` block in nginx and any proxy in front. |
| "Download monthly report" says the report cannot be created | The PDF libraries are missing | Install the packages of section 3, restart |
| Uploads fail at about 1 MB | Another nginx or a proxy in front has a smaller limit | `client_max_body_size 120m` in every layer |
| A push notification never arrives | The phone has notifications off for the app, or the Expo project's push credentials are missing | The user checks More, Notifications, in the app and the phone's own settings; the log has `push_send_failed` lines |
| Disk is filling | Uploads or backups | `du -sh /var/lib/client-platform/uploads /var/backups/client-platform`; lower `BACKUP_KEEP_DAYS`; move backups to another machine |
| A new request fails and the log shows a duplicate `number` | The request counter is behind (only after a manual database change) | In the `counters` collection, the document `name: "ticket"`: set `value` to the highest request number minus 1000 |

To follow one failing call: every API answer carries the header `X-Request-ID`.
`journalctl -u client-platform-api | grep <id>` shows that call.

## 11. Emergencies

| Situation | Do this |
|---|---|
| A user's phone is lost or stolen | Staff console, Users, the three dots next to the user: "Sign out everywhere", then "Reset multi-factor sign-in". The user can also do the first from any other device: More, Devices signed in. |
| A user left the company | Their manager (portal, Users) or staff (staff console, Users): "Remove". They are signed out at once and their name is shown as "Former user". |
| A client's contract ends | Staff console, Organizations, the organization, "Disable this organization" (administrators). Everyone of that organization is signed out and cannot sign in. Data stays until the agreed deletion date. |
| A secret may have leaked | `JWT_SECRET`: replace it and restart (everyone signs in again). `SMTP_PASSWORD`: change it at the mailbox, then in the settings. `ENCRYPTION_KEY`: do not replace it without a plan, because every authenticator set-up would be lost. |
| A wrong notice or advisory was sent | Staff console, Publish: open it and choose "Keep as a draft". It disappears from the apps. Notifications already delivered cannot be called back; publish a correction. |
| Suspicion that someone saw data they should not | Do not delete anything. Staff console, Audit log: filter by the organization and the action and note what happened and when. Keep a copy of the `audit_log` collection for the period (`mongoexport`). Tell the owner and the client's contact the same day. |
| The server is lost | New server (section 3), newest backup (section 7), point the host name to it. |
