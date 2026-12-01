# Intrinsic — Deployment (VPS: /var/www/intrinsic)

> These are the access-dependent steps for your VPS. The agent builds/tests in the Emergent
> workspace + preview; it cannot reach your VPS, GitHub repo, live domain, or Search Console.
> Run these on the server where you have access. Mark = step that only you can perform.

## 0. Prerequisites
- Node 18+ and yarn on the build host.
- FastAPI backend already running on 127.0.0.1:8000 (keep your existing .env, DB, uploads, certs).
- Existing PR `codex/seo-crawlable-public-html` (prerender of public routes): if already merged/deployed,
  KEEP it. This guide's nginx `try_files $uri/index.html` serves those prerendered files. Do not run a
  second, conflicting prerenderer.

## 1. Versioned build (atomic release)
```bash
cd /var/www/intrinsic
ts=$(date +%Y%m%d%H%M%S)
git fetch origin && git checkout <merged-branch>        # = your prerender branch / main
# backend deps (if changed)
python3 -m venv .venv 2>/dev/null; . .venv/bin/activate; pip install -r backend/requirements.txt
# frontend build (CRA/CRACO). If the prerender PR adds a postbuild prerender step, it runs here.
cd frontend && yarn install --frozen-lockfile && yarn build && cd ..
# stage release and flip the "current" symlink atomically
mkdir -p releases/$ts && cp -a frontend/build releases/$ts/frontend-build
ln -sfn /var/www/intrinsic/releases/$ts /var/www/intrinsic/current   # = activate release
```
Point nginx `root` at `/var/www/intrinsic/current/frontend-build` (see nginx-intrinsic.conf; adjust if your
build path differs). Keep the previous `releases/*` for rollback.

## 2. Nginx
```bash
sudo mkdir -p /etc/nginx/intrinsic
sudo cp deploy/legacy-redirects.map /etc/nginx/intrinsic/legacy-redirects.map   # fill real pairs first
sudo cp deploy/nginx-intrinsic.conf /etc/nginx/sites-available/intrinsic
sudo ln -sfn /etc/nginx/sites-available/intrinsic /etc/nginx/sites-enabled/intrinsic
sudo nginx -t          # MUST pass before reload
sudo systemctl reload nginx
```
Adjust the two `ssl_certificate*` paths to your actual cert. Do NOT overwrite working cert/proxy settings.

## 3. Rollback (tested path)
```bash
ls -1 /var/www/intrinsic/releases        # pick the previous timestamp
ln -sfn /var/www/intrinsic/releases/<previous_ts> /var/www/intrinsic/current
sudo nginx -t && sudo systemctl reload nginx
```
A failed build never flips `current`, so the last working release stays live.

## 4. Post-deploy production re-checks ( — run on the live domain)
```bash
curl -sI https://www.intrinsicamerica.com/        # expect 301 -> https://intrinsicamerica.com/
curl -sI http://intrinsicamerica.com/             # expect 301 -> https
curl -s  https://intrinsicamerica.com/ | grep -c 'application/ld+json'   # schema present (no JS)
curl -sI https://intrinsicamerica.com/this-does-not-exist               # expect HTTP/2 404
curl -s  https://intrinsicamerica.com/robots.txt | head
curl -s  https://intrinsicamerica.com/sitemap.xml | head
```
Run Lighthouse (mobile + desktop) on production for: home, a service, an industry, resources, a case
study, careers, contact, a blog post. Record median of 3 runs + tool version. Local/preview numbers are
NOT production numbers.

## 5. Keeping public HTML current after admin edits
- The public HTML/metadata/sitemap must be regenerated when admin publishes.
- Recommended: an admin "Publish" action triggers the Section 1 build+flip (or a cache purge if using a
  prerender cache). Show build status; on failure, keep the last good release (the symlink is only flipped
  on success). The FastAPI-generated `/robots.txt` and `/sitemap.xml` are always live (proxied), so they
  reflect current published content immediately.

## 6. Indexing ( — account access required)
- Google Search Console + Bing Webmaster Tools: submit https://intrinsicamerica.com/sitemap.xml,
  inspect representative URLs, confirm canonical selection, add legacy-URL handling.
- Set `google_site_verification` in the SEO settings (admin) and redeploy, or add the meta tag.

## 7. Release notes — Resources and Insights / articles (Nov 2026)
- New backend packages (Word import): run `pip install -r backend/requirements.txt` (adds `mammoth`, `beautifulsoup4`), then restart the backend.
- Rebuild the frontend (Section 1) — run `yarn install` first: the admin article editor adds the `@tiptap/*` packages.
  The Resources and Insights page, article pages and the admin Blogs screen changed.
- On the first backend start after this release, the article "What to Look for in an IT Services Partner" is published once
  at `/blog/choosing-it-services-partner` (see `backend/content_updates.py`). It is dated the day it goes live. Later admin
  edits, unpublishing or deletion are never overwritten.
- Posting further articles: Admin > Blogs > "Import from Word" (.docx), or "Add New" and paste the text into the
  Word-like article editor; review, then "Save & Publish".
- Unit tests for this release (no server or database needed):
  `cd backend && python -m pytest tests/test_docx_import.py tests/test_content_updates.py -n 0` (needs `python-docx`, `mongomock-motor`);
  `cd frontend && yarn test --watchAll=false src/lib/__tests__/richtext.test.js`.

## Access-dependent items the agent could NOT perform here
- VPS build/flip, nginx reload, SSL — commands above.
- Production Lighthouse + live-domain re-checks — Section 4.
- Legacy-URL 301 map values — needs your Search Console export (deploy/legacy-redirects.map).
- Search Console / Bing submission + verification — Section 6.
- Confirming the business facts already in schema (addresses, phone, email) are final.

## Release notes — Spam protection for the public forms (Dec 2026)
Contact, risk assessment, service-brief download and job application submissions are now screened for spam.
There is no CAPTCHA and nothing on the forms looks or behaves differently for visitors. Code: `backend/inquiry_guard.py`,
`frontend/src/lib/formGuard.js`, `frontend/src/components/FormGuard.jsx`.

- No new packages and no new settings. Rebuild the frontend (Section 1), restart the backend, re-run the prerender.
  It is active as soon as the backend restarts.
- What happens to spam: it is not delivered and no email is sent. It is kept apart for 30 days (`inquiries_spam`, removed
  automatically), and the form still answers "sent". Nothing is deleted on arrival except an exact repeat of a submission
  received in the last 24 hours. Admin > Inquiries and Admin > Job applications have a "Spam (n)" button; "Not spam" moves
  a held submission to the inbox and sends the usual notification. "Spam" on an inbox item moves it out and holds later
  submissions from the same email address.
- Signals used: a hidden form field, a signed form token fetched when a visitor first uses a form, the Origin/Referer and
  User-Agent of the request, more than 5 submissions in 10 minutes or 20 in a day from one network, and the text itself
  (links, markup, sales-pitch wording, junk keywords, unreadable names). One weak signal alone never holds a submission.
- Rate limiting needs the visitor address from nginx (`X-Real-IP` / `X-Forwarded-For` for `/api/`, as in
  `deploy/nginx-intrinsic.conf`). Only a keyed hash of the address is stored, for 24 hours (`inquiry_attempts`).
- The token is signed with `JWT_SECRET`. Changing that secret makes forms that are already open send an invalid token once.
- `INQUIRY_GUARD=off` in `backend/.env` switches the screening off. The older integration tests under `backend/tests/` post
  with python-requests and no token, which is exactly the traffic this holds back: run those with `INQUIRY_GUARD=off`.
- Google Analytics: `generate_lead` is no longer pushed for a submission that was held as spam.
- Unit tests (no server, database, network or email needed): `cd backend && python -m pytest tests/test_inquiry_guard.py -n 0`.
