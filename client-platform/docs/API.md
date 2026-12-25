# API

The platform API serves the phone app, the portal with the staff console, and the desktop
app. Base path `/api/v1`, JSON in and out.

- **Interactive documentation:** `/api/v1/docs` (every endpoint, with its fields, and a "Try
  it" button). In production it opens only for a signed-in administrator.
- **Machine-readable description:** `/api/v1/openapi.json`, also kept in git as
  `docs/openapi.json`. The TypeScript types of the portal and the app are generated from it
  (`make gen-api-types`).

This page explains what the interactive documentation cannot: how to sign in and the rules
every endpoint follows.

## Conventions

| Topic | Rule |
|---|---|
| Errors | `{"detail": "A plain sentence for the person.", "code": "machine_code"}`. Wrong input adds `"fields": [...]`. The apps show `detail` as it is. |
| Lists | `limit` and `cursor`. The answer has `items` and `next_cursor`; pass it back to get the next page. No `next_cursor` means the end. |
| Times | ISO 8601 in UTC (`2026-12-24T14:02:00Z`). The apps show them in the organization's time zone in US format. |
| Ids | Opaque strings. Requests also have a number for people (`#24817`). |
| Not yours | A record of another organization answers `404`, exactly like a record that does not exist. |
| Not allowed | `403` when the role may not do this, `401` when not signed in. |
| Limits | `429` with a sentence that says when to try again. |

## Signing in

There are no passwords. A person proves two things: that they read their work email, and
that they hold their phone.

```
POST /api/v1/auth/email-code/request      {"email": "name@company.com"}
        -> 200 always, whether the address has an account or not

POST /api/v1/auth/email-code/verify       {"email": "...", "code": "123456", "device": {"id": "...", "platform": "ios", "name": "..."}}
        -> {"status": "totp_required", "challenge_token": "..."}     second step needed
        -> {"status": "totp_setup",    "challenge_token": "..."}     first time: set up the authenticator app
        -> {"status": "signed_in", ...}                              when the organization does not ask for a second step

POST /api/v1/auth/totp/setup              {"challenge_token": "..."}            -> {"secret": "...", "otpauth_uri": "..."}
POST /api/v1/auth/totp/confirm            {"challenge_token": "...", "code": "654321", "device": {...}}   -> signed in
POST /api/v1/auth/totp/verify             {"challenge_token": "...", "code": "654321", "device": {...}}   -> signed in
```

The code is valid for 10 minutes and for five tries. An address can ask for five codes an
hour.

### What "signed in" gives you

`device.platform` decides it.

**Phone (`ios`, `android`).** The answer carries `access_token` (15 minutes) and
`refresh_token` (30 days, works once). Send the access token with every call:

```
Authorization: Bearer <access_token>
```

When a call answers `401`, exchange the refresh token and repeat the call:

```
POST /api/v1/auth/refresh                 {"refresh_token": "..."}   -> new access_token and refresh_token
```

Keep the access token in memory and the refresh token in the Keychain or Keystore. A refresh
token that is used a second time signs the device out, so make sure only one exchange runs at
a time (the app's `src/api.ts` shows how).

**Browser (`web`, `windows`, `macos`).** The tokens are set as HttpOnly cookies; the answer
carries no token a script could read. The browser sends the cookies by itself. Every call
that changes something must also send the value of the readable cookie `cp_csrf` in the
header `X-CSRF-Token`. `POST /api/v1/auth/refresh` without a body, with the same header, renews the cookies. The
portal and the API must be on the same host name.

### After that

```
GET    /api/v1/me                         who am I: user, organization, offices, feature switches, what I may do
GET    /api/v1/auth/sessions              devices signed in
DELETE /api/v1/auth/sessions/{id}         sign one device out
POST   /api/v1/auth/sessions/sign-out-all sign out everywhere (?keep_current=true keeps this device)
POST   /api/v1/auth/sign-out              sign this device out
GET    /api/v1/auth/options               public: is this a demo, is Microsoft sign-in switched on
```

`/me` returns `caps`, the list of things this person may do (for example `approval.decide`).
The apps use it to hide what a role cannot use. Hiding is a courtesy: the API checks every
call against the same table (`api/app/permissions.py`).

### Microsoft 365 (switched off until the app registration exists)

```
POST /api/v1/auth/microsoft/nonce         -> {"nonce": "..."}        a one-time value for the sign-in request
     ...the app sends the person to Microsoft (authorization code with PKCE, work accounts only)...
POST /api/v1/auth/microsoft/sign-in       {"id_token": "...", "nonce": "...", "device": {...}}
```

The API checks the token's signature, audience, issuer, expiry and one-time value, and
accepts it only when the Microsoft tenant belongs to a known organization and the email to an
existing user.

## Files

```
POST /api/v1/files          multipart form, field "file"     -> {"id": "...", "kind": "image", "url": "/api/v1/files/...", ...}
GET  /api/v1/files/{id}     the file, for people who may see the request or document it belongs to
```

Upload first, then pass the returned ids as `attachment_ids` when creating a request or a
chat message.

| Kind | Types | Limit |
|---|---|---|
| Photo | JPEG, PNG, HEIC | 10 MB |
| Video | MP4, MOV | 60 seconds, 100 MB |
| Voice note | M4A | 5 minutes, 25 MB |
| Document | PDF | 25 MB |

The API looks at the content of the file, not its name, and removes location and camera
details from pictures.

## Live updates

`wss://<host>/api/v1/chat/ws`

- **Browser:** the cookie signs the connection in; the `Origin` header must be the portal.
- **Phone:** send `{"type": "auth", "token": "<access_token>"}` as the first message. The token
  is never part of the address.
- The server answers `{"type": "ready"}`. Send `{"type": "ping"}` every 25 seconds.
- The connection closes with code `4401` when the session ends.

Messages are small signals. They never contain the data itself; on a signal, read the
request, the chat or the list again through the normal endpoints.

| Signal | Meaning |
|---|---|
| `ticket.created`, `ticket.updated` | A request the person may see changed (`ticket_id`) |
| `message.new`, `message.read`, `typing` | Chat activity on a request |
| `approval.updated` | An approval was asked for or decided |
| `notification.new` | A new entry in the notification list (`title`, `link`) |
| `content.changed` | A notice, advisory or event was published |
| `verification.requested`, `verification.answered` | The caller identity check |
| `queue.changed` | Staff only: the queue changed |

Without a connection the apps ask every 10 seconds instead.

## The routers

| Path | For | What |
|---|---|---|
| `/auth/*`, `/me/*` | Everyone | Sign-in, sessions, profile, notification settings, push token, Home, account deletion request |
| `/tickets/*`, `/files/*` | Clients | Requests, timeline, chat, confirm, rating, cancel |
| `/approvals/*`, `/onboarding/*`, `/visits`, `/catalog/*` | Clients | Approvals, new employee and leaver, visit, services and "book a call" |
| `/notices`, `/events/*`, `/articles`, `/security-tip` | Clients | News |
| `/advisories/*`, `/security-reports`, `/verifications/*` | Clients | Security |
| `/kb/*`, `/documents/*`, `/dashboard/*` | Clients | Knowledge base, vault, numbers and the monthly PDF |
| `/users/*`, `/org` | Managers, executives | Users of the organization |
| `/notifications/*` | Everyone | The in-app list |
| `/security-status`, `/assets`, `/lessons/*`, `/invoices/*`, `/roadmap`, `/assistant/*` | Clients | Next-release features. `404` when the organization's switch is off. |
| `/staff/*` | Staff | Queue, chat inbox, security reports, organizations, users, publishing, reports, audit log, settings |
| `/health`, `/health/ready` | Monitoring | Alive; alive and the database answers |

## Limits inside the API

| What | Limit |
|---|---|
| Sign-in codes | 5 an hour for an address, 20 an hour from one network address |
| Code checks | 15 in 10 minutes for an address, 30 from one network address; authenticator codes 10 in 10 minutes |
| New requests | 20 an hour per person |
| Chat messages | 120 in 10 minutes per person |
| Uploads | 60 an hour per person |
| Suspicious-email reports | 20 an hour per person |
| Invitations | 60 an hour per manager |

nginx adds its own limit in front of `/api/v1/auth/` (`deploy/nginx-portal.conf`).

## Trying it

```
make dev-api
# the terminal prints the demo code for this run
curl -s -X POST http://127.0.0.1:8100/api/v1/auth/email-code/verify \
  -H 'Content-Type: application/json' \
  -d '{"email":"r.gomez@sampleclient.example","code":"<demo code>","device":{"id":"docs-example-1","platform":"android","name":"curl"}}'
```

Then repeat the code with the returned `challenge_token` at `/auth/totp/verify`, and use the
`access_token` as shown above.
