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

## 8. Release notes — Visitors (company identification) (Dec 2026)
Adds Admin > Visitors: which organizations visit the website and which pages they view. It names the
organization or internet provider that owns the visitor's network, never a person. Code: `backend/visitors.py`,
`frontend/src/components/admin/AdminVisitors.jsx`. **It is off after deploy and stays off until an administrator
switches it on in Admin > Visitors.**

- No new packages. Rebuild the frontend (Section 1) and restart the backend. Re-run the prerender so the Privacy
  Policy snapshot carries the new paragraph.
- Set `IPINFO_TOKEN` in `backend/.env` (a free IPinfo Lite token from https://ipinfo.io/signup is enough) and restart.
  Without it the admin page shows "Not set up yet" and nothing is looked up. Optional: `VISITOR_RETENTION_DAYS`
  (default 90; the Privacy Policy says "up to 90 days", so keep the two in step), `IPINFO_ENDPOINT` (default
  `https://api.ipinfo.io/lite/{ip}`), `VISITOR_IP_HEADER` (only when a CDN is put in front, e.g. `cf-connecting-ip`).
- The server must be allowed to reach `api.ipinfo.io` over HTTPS (outbound). The browser never calls it, so the
  Content-Security-Policy does not change.
- The backend needs the visitor address from nginx. `deploy/nginx-intrinsic.conf` already sends `X-Real-IP` and
  `X-Forwarded-For` for `/api/`; check the live config has the same two lines. If it does not, Admin > Visitors shows
  a warning and records nothing.
- Privacy Policy: `frontend/src/pages/LegalPage.jsx` gains one paragraph under "Cookies & Analytics" and its own
  "Last updated" date (`PRIVACY_UPDATED`). Set that date to the day this goes live. Do not switch the feature on
  before the paragraph is live and Intrinsic has approved it.
- What is stored (`company_visits`, removed automatically after the retention period): network owner name and domain,
  network type, country, pages viewed, where the visit came from, and the random browser ID already used by
  `page_views`. The IP address is not stored, and it is not written to the application log by this feature.
  Browsers sending Do Not Track or Global Privacy Control, signed-in administrators, crawlers and the networks listed
  under "Networks that are not counted" are skipped.
- IPinfo Lite requires attribution; the admin page carries "IP address data is powered by IPinfo". Keep it.
- Unit tests (no server, database or network needed): `cd backend && python -m pytest tests/test_visitors.py -n 0`.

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

## Release notes — Final logo and full company name (Dec 2026)
The client supplied the final logo (`FINAL_INTRINSIC_LOGO.png`: blue symbol, black "INTRINSIC / TECHNOLOGY GROUP") and
asked for the name to be written in full, "Intrinsic Technology Group", instead of "Intrinsic Technology".

- Logo files (same file names as before, new contents): `frontend/src/assets/logo-*.{png,webp}`, `brand-mark*.png`;
  `frontend/public/favicon.svg`, `favicon-16/32/48/512.png`, `favicon.ico`, `apple-touch-icon.png`; new
  `backend/assets/logo-white.png` for the link-share image (`/api/og/...`). The white versions are the client's artwork
  with every pixel turned white; nothing was redrawn. Old logo files that no code used were replaced too, so no old logo
  is left in the repository.
- Name: site name, title template, Organization / WebSite / Article structured data, footer copyright, logo alt text,
  admin panel, automatic reply email defaults, `llms.txt`, `robots.txt` header, server-rendered pages. Page titles now end
  in "| Intrinsic Technology Group". Six of the saved page titles become 61-68 characters with the longer name; they are
  listed in the pull request.
- Not changed: the short form "Intrinsic" inside sentences, client quotes, and page titles that were approved with
  "| Intrinsic" (home page, About, Contact, the two service-area pages, the articles).
- The three service-brief PDFs in `frontend/public/briefs/` and their cover pictures in `frontend/public/images/` carry
  the new logo. Only the logo area of the shared header picture was changed; text and links are identical.
- **One-time database update** (`backend/content_updates.py`, key `brand-intrinsic-technology-group-v1`, runs once at
  backend start, logged as `Content update brand-intrinsic-technology-group-v1 applied (...)`):
  1. saved SEO settings: "Intrinsic Technology" becomes "Intrinsic Technology Group" (site name, title template, company
     name for Google, FAQ, page descriptions). Anything else in the settings is left as saved.
  2. visual-editor overrides that replace the header or footer logo with an uploaded image are removed. On 15 Dec 2026 the
     live site had six (home, About, Threat Detection & Response, Identity & Endpoint Security); they would keep the old
     logo on those pages. Partner logos and every other override are not touched.
  3. the misspelling "Intrrinsic" in visible content is corrected (one job listing on the live site).
  4. saved email settings: sender name, subject and text are updated only where they are still the old default wording.
  Every document is copied to the `content_backups` collection (`update_key` as above) before it is changed or removed.
  To undo one, write its `doc` back to the collection named in the backup.
- Deploy: rebuild the frontend (Section 1), restart the backend, re-run the prerender. If the deploy branch keeps its own
  copy of a logo file or of `index.html`, take the versions from this release.
- By hand after the release: the "Cybersecurity" service brief was uploaded through the admin panel, so its PDF is not in
  the repository and still carries the old logo; upload a new file under Admin > Service briefs. A browser can show the
  old tab icon until its cache expires. Google updates the site name and logo in search results on its own schedule.
- Unit tests (no server, database or network needed): `cd backend && python -m pytest tests/test_brand_update.py -n 0`.

## Release notes — Resources page, Boston and Washington DC pages, articles 03-05 (Dec 2026)
PyTech confirmed Intrinsic's approval to publish on 15 Dec 2026.

- **Resources page** (`frontend/src/pages/Resources.jsx`): the blue banner with the search box is removed; the page opens
  with the heading "Resources and Insights", has a white background and lists every item as an open card (picture, type,
  title, summary, arrow). The list section has a new id (`resources-list`), so the grey background saved in the visual
  editor for `resources-all` no longer applies.
- **City pages** `/service-areas/boston` and `/service-areas/washington-dc`: `frontend/src/pages/LocationPage.jsx` (layout
  and the client's copy) and `backend/location_pages.py` (the same copy for the page source). A test keeps the two copies
  identical. Title, description, FAQ and Service structured data, sitemap, llms.txt and the admin SEO list include them.
  The footer has a new "Service Areas" group linking to the four service-area pages, which had no link on the site.
- **Articles**: three one-time updates in `backend/content_updates.py` publish
  `/blog/when-to-change-it-service-provider`, `/blog/cybersecurity-wealth-management-firms` and
  `/blog/managed-it-vs-co-managed-it` on the first backend start. The publication date is that day. An article with the
  same title or address that is already published is never touched. Covers are in `frontend/public/images/articles/`.
- **Article covers**: update `article-covers-v1` gives the two older articles a cover picture only where they have none.
- **Related reading**: Managed IT, Co-Managed IT, Cybersecurity, Security Governance & Compliance and Financial Services
  link to the new articles, as their publishing briefs ask. A link shows only while its article is published.
- **llms.txt** now names and describes every page, the published articles and the case studies.
- **Page descriptions**: the browser list (`frontend/src/lib/seoRoutes.js`) uses the same default descriptions as the page
  source (`backend/ssr.py`). Descriptions saved in the admin panel still win.
- **Full company name everywhere.** The earlier release left the short form "Intrinsic" inside sentences and in some
  titles. The client now wants "Intrinsic Technology Group" wherever the site names the company, in page text, titles,
  descriptions, structured data and llms.txt, so Google and AI assistants read one name. 349 places changed in the code
  (page copy, data files, server-rendered text, article and case-study seed text). Update
  `brand-full-name-everywhere-v2` does the same for text saved in the database (SEO settings, home page text, articles,
  case studies, jobs, service briefs, text typed in the visual editor), with a backup of every changed document.
  Left as they are: client quotes (testimonials), the home page line "Security Isn't an Add-On. It's Intrinsic." (the
  word is an adjective there), titles of articles, case studies and jobs (their addresses are built from them), and all
  web addresses, file paths and sign-in details.
- **Titles.** Every title now ends in the full name, or carries no name when the title is written by the admin and the
  name does not fit in 60 characters. A title that already names the company is used as written, so the name is never
  repeated (About and Contact had it twice). With the longer name, 13 titles are 61 to 73 characters; the keyword part
  comes first, so only the end of the name can be cut in a search result.
- Deploy: rebuild the frontend, restart the backend, then **re-run the prerender** so the five new addresses and the new
  Resources page are included. Expect these lines in the backend log, once each:
  `Content update article-when-to-change-it-service-provider-v1 applied (inserted)` and the same for the other two,
  `Content update article-covers-v1 applied (...)` and `Content update brand-full-name-everywhere-v2 applied (...)`.
- Unit tests: `cd backend && python -m pytest tests/test_city_pages_and_articles.py tests/test_brand_update.py tests/test_content_updates.py -n 0`.

## Release notes — Logo icon corner correction (Dec 2026)

- What: in the logo file supplied by the client, the small end piece at the lower-right corner of the icon was drawn
  slightly too small (about 5 px in the 6000 px wide file). That left a small step in the line. The corner was redrawn
  so the lines run straight to the edge of the hexagon, as on the opposite corner. Nothing else in the artwork changed.
- Files: the same 25 logo files as the first logo release, rebuilt from the corrected artwork with the same steps:
  `frontend/src/assets/logo-*.{webp,png}`, `brand-mark*.png`, `frontend/public/favicon*`, `apple-touch-icon.png`,
  `backend/assets/logo-white.png`, the three service-brief PDFs in `frontend/public/briefs/` and their covers in
  `frontend/public/images/`. In each PDF only 94 pixels of the header picture differ; text and links are identical.
- No code change, no text change, no database update.
- Deploy: normal build and deploy, then re-run the prerender. The header and footer logo get new hashed file names, so
  browsers load them at once. The favicon files, PDFs and covers keep their addresses, so a browser may show its saved
  copy until it expires; at those sizes the difference is less than one pixel.

## Release notes — New York, New Jersey, Paterson, Law Firms and Pricing pages; service page headings (Dec 2026)

Approved by the client on 20 Dec 2026 (design PDFs sent the same day).

- **New pages:** `/service-areas/paterson-nj`, `/industries/law-firms`, `/managed-it-pricing` (with a cost estimator).
- **Expanded pages:** `/service-areas/new-york` and `/service-areas/new-jersey` now use the full city-page layout
  (`frontend/src/pages/LocationPage.jsx`), like Boston and Washington DC. Same addresses, titles and descriptions.
- **One copy of the text for visitors and search engines:** city and law firm pages in `LocationPage.jsx` (React) and
  `backend/location_pages.py` (page source); pricing page in `frontend/src/data/pricingPage.js` and
  `backend/pricing_page.py`. `tests/test_city_pages_and_articles.py` and `tests/test_pricing_page.py` check they match.
- **Eight service pages** (cloud migration, backup & DR, vCIO & vCISO, networking, co-managed IT, cybersecurity, network &
  perimeter security, threat detection & response): the small label above the hero is now the H1 and names the service
  and city (for example "Co-Managed IT Services in NYC"); the large heading keeps its look as a paragraph styled as the
  hero heading (`data-type-role="hero"`). The page source uses the same H1 (`ROUTES[...]["h1"]` in `backend/ssr.py`).
  vCIO page: large heading text is now "Strategic Technology and Security Leadership".
- **FAQs:** new visible FAQs on cloud migration, backup & DR and co-managed IT (`frontend/src/lib/serviceFaqs.js` and
  `FAQS` in `backend/ssr.py`). FAQPage markup is now added in the browser for every page that shows `PageFaqs`.
- **Redirect:** `/cost-calculator` now goes to `/managed-it-pricing` (was `/contact`), on the server and in the app.
- **Menus and lists:** "Managed IT Pricing" in the Managed IT menu, "Law Firms" in Industries (menu and footer),
  "Paterson, NJ" under Service Areas in the footer; sitemap (`SEO_STATIC_ROUTES`), admin SEO list (`seoRoutes.js`),
  `frontend/public/llms.txt` and the generated llms.txt list the new pages.
- No new packages, no new settings, no database update.
- **Deploy:** rebuild the frontend, restart the backend, then **re-run the prerender** so the three new addresses and
  the changed pages are in the prerendered HTML. Check: `/managed-it-pricing`, `/industries/law-firms`,
  `/service-areas/paterson-nj` return 200 with their own title; `/cost-calculator` redirects to `/managed-it-pricing`.
- **Visual editor:** if saved visual edits target the hero heading of the eight service pages by position, they may now
  land on the new H1 label. After deploy, open those pages with `?edit=1` and check the hero; remove or re-save any
  edit that moved.

## Release notes — Case study: Managed IT Transition for a Multi-Site Organization (29 Dec 2026)

- New page `/case-studies/transitioning-to-managed-it-services`: the client's revised case study ("Final Revised",
  29 Dec 2026), approved for the Case Studies section with the section "The Outcome" the client sent the same day.
  It replaces the longer version prepared on 22 Dec ("Managed IT Transition and Client Onboarding"), which was never
  released. Wording is the client's; the company is named in full, as the client confirmed for the whole site.
- Content: `backend/scripts/seed_managed_it_transition_case_study.py`. A case study can now carry:
  - `slug`: its own address. Without it the address comes from the title, as before. With it, the title-based
    address answers 301 to the slug address.
  - `sections`: the copy's own headings, with blocks `p` (text may carry links written as `[text](/address)`),
    `list`, `table` and `exhibit` (a supporting document: picture, description, caption, shown large or as a preview).
  - `image_alt` (description of the top picture), `about` with several paragraphs, `closing` (last line with its link).
- Page: `frontend/src/pages/CaseStudy.jsx`. Exhibit 2 is shown at the width of the text, Exhibits 1 and 3 as previews
  beside their captions. "View full document" (and the picture itself) opens the document in a viewer over the page:
  whole document, "Actual size" for the full 2400 px, Esc or Close returns to the same place. Without JavaScript the
  control is a link to the picture. A case study without these fields looks as before.
- Pictures: `frontend/public/images/cases/managed-it-transition-onboarding.webp` (top picture) and the three exhibits
  `transition-readiness-dependencies.webp`, `technical-deployment-validation-plan.webp`,
  `operational-handover-service-readiness.webp` (2400 x 1560, exported without loss from the Word file).
- Page source: `backend/ssr_render.py` writes the same copy, the exhibits as `<figure>` with their captions as text,
  the links, and Article data with publication and change dates. A search description written for a case study is used
  as written (it was cut at 155 characters); one taken from the page text is still fitted.
- Links to the case study, as its brief asks: "Related case study" on Managed IT Services and on the articles
  "When Is It Time to Change Your IT Service Provider?", "What to Look for in an IT Services Partner" and
  "Managed IT vs. Co-Managed IT" (`RELATED_CASE_STUDIES` in `backend/ssr_render.py`,
  `frontend/src/components/shared/RelatedCaseStudy.jsx`). A link shows only while the case study exists.
- Also from the 22 Dec work, kept: the breadcrumb of every case study is Home / Resources and Insights / the real
  title, and link-share images no longer print "| Intrinsic Technology Group" after the title.
- **One-time database update** (`backend/content_updates.py`, key `case-study-managed-it-transition-v2`, runs once at
  backend start, logged as `Content update case-study-managed-it-transition-v2 applied (inserted; ...)`): adds the case
  study at the end of the list, unless one with the same address is there, and stores the type sizes the other case
  study pages use (six visual-editor settings for this page; the admin can change them in the visual editor). No
  existing case study is changed. Only a test copy that ran the 22 Dec version loses that version (backed up first).
- Admin: the case-study form does not show `sections`. Saving other fields there keeps them. To change the section
  text, change the script and register it under a new update key.
- Deploy: rebuild the frontend and restart the backend. Pages are rendered from the database on each request, so the
  page, the sitemap (56 to 57 addresses), llms.txt and the Resources page show it as soon as the backend has started.
- After deploy: open `/case-studies/transitioning-to-managed-it-services`, open each exhibit, then request indexing
  in Search Console and send the live address to the client.
- Unit tests: `cd backend && python -m pytest tests/test_managed_it_transition_case_study.py tests/test_content_updates.py -n 0`.

## Release notes — Scheduled articles, and the six Month 2 articles for January 2027 (30 Dec 2026)

- **Scheduling.** An article can carry a publication time (`publish_at`). An article that is published with a later
  time is "scheduled": the admin sees it under Blogs with a "Scheduled" label, but it is not on the site, in the
  sitemap, in llms.txt, in a link-share image or in any page source until that time. At that time it goes public by
  itself. Nothing has to run then: pages are rendered from the database on each request (`/api/ssr`, cached for 60
  seconds). Rules in `backend/publishing.py`; every public reading of articles uses them (`/api/content/blogs`,
  sitemap, llms.txt, `/api/og/blogs/...`, `backend/ssr_render.py`).
- Admin (Blogs): new field "Publication time". It is edited in the admin's own time zone and the note under it gives
  New York time as well. Blank = public as soon as the article is published. While the time lies ahead, the date
  printed on the article follows it. To hold an article back, untick "Publish on the website" or move the time.
  Also new: "Image description", "Cover picture" (fill the frame, or show the whole picture on white) and "Company
  block under the article".
- Article page (`frontend/src/pages/BlogPost.jsx`): the company's description as a block of its own under the article
  (`company`), a cover illustration shown whole (`image_fit: "contain"`), the cover's own description (`image_alt`),
  and "Related reading" links to other articles. The page source carries the same, with BlogPosting data
  (publication time, change time, publisher logo) and the breadcrumb.
- **Six articles** supplied by the client, approved on 29 Dec 2026 with corrections (see
  `backend/scripts/seed_month2_articles.py`), each scheduled for 9:00 in New York (14:00 UTC, 7:30 pm in India):

  | Day | Article | Address |
  | --- | --- | --- |
  | Tue 5 Jan 2027 | The Operational Impact of Ineffective IT Support | `/blog/operational-impact-of-ineffective-it-support` |
  | Fri 8 Jan 2027 | What Should Managed IT Services Include? | `/blog/what-should-managed-it-services-include` |
  | Thu 14 Jan 2027 | HIPAA Compliance for Healthcare Organizations: IT and Cybersecurity Responsibilities | `/blog/hipaa-compliance-healthcare-it-cybersecurity` |
  | Tue 19 Jan 2027 | How a 24/7 Security Operations Center (SOC) Works | `/blog/how-24-7-security-operations-center-works` |
  | Fri 22 Jan 2027 | Ransomware Recovery: Is Your Business Prepared? | `/blog/ransomware-recovery-business-preparedness` |
  | Thu 28 Jan 2027 | Building a Technology Roadmap That Supports Business Growth | `/blog/building-a-technology-roadmap` |

- Covers: `frontend/public/images/articles/*.webp` (the client's artwork, whole).
- Links that appear with each article, as its brief asks: "Related reading" on Managed IT Services (article 2),
  Healthcare (3), Managed Detection and Response (4, 5), Cybersecurity (4), Backup and Disaster Recovery (5) and
  vCIO & vCISO (6), and under articles 1, 2, 3 and 5 to the articles their briefs name. A link shows only while its
  article is public, so nothing links to an article before its day.
- **One-time database updates** (`backend/content_updates.py`, keys `article-<slug>-v1`, mode "schedule", run once at
  backend start, logged as `Content update article-... applied (inserted; scheduled for 2027-01-05T14:00:00Z; page
  style settings added: 9)`): each article is entered as published with its publication time and the type sizes the
  other article pages use (visual-editor settings for its page). An article with the same address that is already
  published is left alone; an unpublished draft of it is backed up and replaced.
- Deploy: rebuild the frontend and restart the backend, before 5 January. If the release is deployed after one of the
  days, that article is public at once, dated on its day.
- After each day: open the article, request indexing in Search Console and Bing, and send the address to the client.
  The client's own reviews of articles 3 to 6 were with the client on 29 Dec 2026; a wording change goes in through
  the admin before the article's day.
- Unit tests: `cd backend && python -m pytest tests/test_scheduled_articles.py tests/test_content_updates.py -n 0`.
