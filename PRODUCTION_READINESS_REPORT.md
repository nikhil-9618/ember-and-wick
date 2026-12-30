# Production Readiness Report — 22 December 2026 (updated 30 December 2026)

Audit scope: live site `https://www.emberandwick.cv`, repository `nikhil-9618/ember-and-wick`,
`web/` (Next.js 16 App Router, API routes, MongoDB driver, Vercel) and `mobile/` review notes.
Each statement below is tied to a command that was run or is marked **not verified**.

## 1. Architecture inspected

- Single Next.js app in `web/` serves storefront, customer account, admin panel and `/api/v1/*`.
- MongoDB is the only data store (`web/src/lib/db.ts`), with transactions for checkout, payment,
  refund and claim invariants. This is a documented deviation from the MERN brief (Next.js route
  handlers instead of Express, hosted on Vercel instead of a separate Node server).
- Current production deployment is Vercel project `prj_6yAVP5eB41YkYiFh2AS1rpEx5HwR`, served at
  `https://www.emberandwick.cv`.
- Admin areas present as of this audit: dashboard, analytics, reports, orders, products, inventory,
  production batches, shipping, payments, refunds, claims, customers, support, coupons, campaigns,
  gifting, reviews, homepage, banners, collections, pages, FAQs, staff, audit log, settings.
- Public pages present: home, shop, product pages, cart, checkout, pay, account, addresses, orders,
  wishlist, login, register, forgot/reset password, contact, FAQ, privacy, terms, refund policy.

## 2. Changes made in this pass

| Change | Files | Reason |
| --- | --- | --- |
| Clear the stale email failure after a later send succeeds | `web/src/lib/services/email.ts`, `web/src/lib/email-delivery.test.ts` | Live admin pages showed "Email is not working" from a 10 December failure even though mail settings were fixed. Success now removes the old `email_last_failure` record. |
| Remove the staff second-factor panel and its API route | `web/src/app/admin/(panel)/settings/page.tsx`, `web/src/components/admin/totp-panel.tsx` (deleted), `web/src/app/api/v1/auth/totp/route.ts` (deleted) | Staff sign-in is email and password only. Letting staff "turn on" a factor that login no longer checks was misleading. |
| Correct the customer sign-in second-step comment | `web/src/app/api/v1/auth/login/totp/route.ts` | The route is for legacy customer authenticators, not staff. |
| Encrypted backup, verify and restore tool | `web/scripts/backup-lib.mjs`, `web/scripts/backup-mongo.mjs`, `web/src/lib/backup.test.ts`, `.gitignore`, `BACKUP_RECOVERY.md` | Backup and recovery is a named deliverable. AES-256-GCM, scrypt key, 0600 files, integrity check, confirmation guard, automated restore test. |
| Read-only production smoke test | `web/scripts/smoke-prod.mjs` | Repeatable post-deploy check of pages, API, headers and HTTPS. |
| Daily encrypted MongoDB backup job and failure alert | `.github/workflows/backup-mongo.yml`, `web/scripts/send-backup-alert.mjs`, `BACKUP_RECOVERY.md` | Runs daily at 20:30 UTC, verifies the encrypted `.ewbk` file, keeps the artifact for 90 days, copies a monthly asset to GitHub Release `backup-YYYY-MM` (no 90-day expiry), and emails the owner through Resend on failure or cancellation. |
| Documentation updates | this file, `BACKUP_RECOVERY.md`, `API_DOCUMENTATION.md`, `ROUTE_MAP.md`, `KNOWN_ISSUES.md`, `FEATURE_MATRIX.md` | Keep docs aligned with code and current live state. |

## 3. Verification evidence

### 3.1 Typecheck and tests (before deploy, after changes)

- `cd web && npx tsc --noEmit` → exit 0.
- `cd web && npx vitest run` → see the final count in section 7. Suites cover authentication,
  permissions, checkout/coupons, refunds, webhooks, OTP/reset, TOTP service, email delivery,
  claims, money, validation, redirects, Razorpay signatures, admin indexes and backup/restore.
- `npx vitest run src/lib/email-delivery.test.ts src/lib/totp-login.test.ts src/lib/owner-alerts.test.ts`
  → 48 passed after the first two code changes.
- `npx vitest run src/lib/backup.test.ts` → 2 passed (real MongoDB replica set round trip).

### 3.2 Production smoke test (`node scripts/smoke-prod.mjs https://www.emberandwick.cv`)

All 20 checks passed before the deploy of this pass:

- Pages 200 with real content: `/`, `/shop`, `/login`, `/admin/login`, `/privacy`, `/terms`,
  `/refund-policy`, `/contact`, `/faq`.
- `GET /api/v1/health` → `{ "status": "ok" }`, 200.
- `GET /api/v1/products` → 200 with 6 products.
- Headers present: enforced nonce `Content-Security-Policy`, HSTS
  (`max-age=63072000; includeSubDomains; preload`), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`,
  `X-Request-Id`.
- `http://` → `308` to `https://`.
- `POST /api/v1/payments/webhook` without a signature → `401`.
- `GET /api/v1/admin/stats` without a session → `401`.

### 3.3 Live admin diagnostics (owner account, read-only)

`GET /api/v1/admin/diagnostics` on production returned: database `ok`, payments mode `razorpay`,
Razorpay webhook secret `configured`, MongoDB URI `configured`, Resend key `configured`,
`OTP_FROM_EMAIL` `configured`. Before the fix, `/admin/orders` still rendered the stale
"Email is not working" banner; the fix above clears it on the next successful send. Confirming the
banner is gone after a real send needs a send plus inbox delivery, which this environment cannot
observe.

### 3.4 Authorization and CSRF scan

Every mutating route under `web/src/app/api/v1` was inspected with a script:

- Each admin mutation uses `requireAdminCapability` / `requireCapability` / `requireStaff` plus the
  fine-grained price/stock checks in the variant route.
- Every cookie-authenticated mutation calls `assertSameOrigin`. The only exceptions are the signed
  Razorpay webhook (signature check instead) and the cron endpoint (bearer `CRON_SECRET`).
- All mutation bodies go through `readJson` with a Zod schema except routes with no body
  (logout, cancel, approve, delete).

### 3.5 Scheduled backup job checks (23 Dec 2026)

- `.github/workflows/backup-mongo.yml`: parsed with the `yaml` package; checked that the
  schedule is `30 20 * * *`, only `schedule` and `workflow_dispatch` trigger it, permissions are
  `contents: read`, every action is pinned to a 40-character commit SHA, and checkout keeps no
  credentials. All four `run` blocks pass `bash -n`.
- `web/scripts/send-backup-alert.mjs` and `web/scripts/backup-mongo.mjs`: pass `node --check`.
- Alert script against a local mock Resend endpoint: sends the failure mail to the owner with
  the run link, does not include the API key, exits 0 with a warning when `RESEND_API_KEY` is
  missing, and exits 1 when the provider rejects the request.
- Monthly release step: tested with a fake `gh` command. A manual run creates
  `backup-YYYY-MM` with `ew-YYYY-MM.ewbk`; a second run uploads with `--clobber` to replace the
  asset; a scheduled run on a day other than the first UTC day skips with exit 0.
- `npx vitest run src/lib/backup.test.ts` → 2 passed (encrypted round trip, wrong passphrase,
  damaged byte, refused unconfirmed restore).
- **Not verified:** no run against the production database. GitHub repository secrets are
  empty, so the owner must add `MONGODB_URI`, `BACKUP_PASSPHRASE` and `RESEND_API_KEY`, then run
  the workflow by hand and verify the downloaded artifact (`BACKUP_RECOVERY.md`). Atlas Cloud
  Backup and its alert settings also need owner verification in the Atlas UI; no Atlas login is
  available here.

### 3.6 Performance measurements (production, warm requests, 22 Dec 2026)

| Endpoint | Result | Notes |
| --- | --- | --- |
| `GET /api/v1/products` | 141 / 177 / 148 ms | 3 runs |
| `GET /api/v1/health` | 431 / 444 / 394 ms | 3 runs |
| `GET /shop` | 1.18 / 1.18 / 1.18 s | 3 runs, server-rendered page |
| `GET /` | 7.6 s cold, then normal | First request after cache expiry was slow; needs repeat profiling |

No Lighthouse, PageSpeed Insights, WebPageTest or k6 run was made in this environment, so
LCP/INP/CLS/FCP/TTFB and concurrent-user behaviour are **not measured**. The production smoke test
records timing per run for future comparison.

## 4. Security audit summary

Already implemented and re-checked in code and live headers:

- Passwords: PBKDF2-SHA256 with per-password salt and rehash on sign-in; no plaintext storage.
- Sessions: random token, SHA-256 at rest, `HttpOnly`, `SameSite=Lax`, `Secure` in production,
  12-hour staff expiry, customer 30-day expiry, revocation on logout/password reset.
- Authorization: role read from the database on every request; 20×7 capability matrix; denials
  audited as `authz.denied`.
- CSRF: same-origin checks on cookie-authenticated writes.
- Payments: server-side totals, HMAC verification, signed webhook on the raw body, replay-safe
  `webhook_events`, test mode refused in production.
- Input: Zod validation on mutations, 100 KB body cap, JSON depth/node cap, escaped search regex.
- Headers: enforced nonce CSP, HSTS, nosniff, frame options, referrer policy, permissions policy.
- Error responses: stable `{ error: { code, message } }`, no stack traces; server logs carry the
  request id.
- Dependencies: `zod` updated to the patched 4.6.7; `npm audit --omit=dev` previously reported zero.

No new critical or high-severity code issue was found in this pass. The open items are operational
or by owner decision (section 5).

## 5. Honest gaps and owner actions

| Item | State | What is needed |
| --- | --- | --- |
| Staff MFA | Not present by owner decision | Staff sign-in is email and password only; re-add MFA only if the owner changes that decision |
| Live Razorpay capture | Configured, not rehearsed by this pass | Make one low-value live payment and confirm the order turns paid, then refund it |
| Email delivery receipt | Configured; a live reset request was made in the prior pass but the owner inbox is not readable here | Open the owner inbox after requesting a reset and confirm the code arrives; verify the admin banner clears after the fix deploys |
| Scheduled off-site backups | Daily workflow, monthly release-asset step and alert script written; restore test passes; production run not yet verified | Owner must add GitHub secrets `MONGODB_URI`, `BACKUP_PASSPHRASE` and `RESEND_API_KEY`, run the workflow by hand once, and verify the downloaded artifact and monthly release asset with `backup-mongo.mjs verify` (steps in `BACKUP_RECOVERY.md`). Enable Atlas Cloud Backup and backup alerts in Atlas; that UI state was not readable from this environment |
| Uptime and error monitoring | Health endpoint exists; no external monitor configured | Add an uptime monitor on `/api/v1/health` and alerting for 503 responses; add an error-monitoring service if desired |
| Browser E2E and responsive checks | Not run in this environment | Run Playwright journeys (register → verify → login → cart → checkout; forgot → reset → login; admin add/update/order) on desktop and mobile viewports |
| Mobile app | Typechecks only | Build and walk through on Android and iOS; push delivery still needs Expo/FCM/APNs credentials |
| Shipment tracking | Internal statuses and tracking fields only | Add a courier integration if live AWB tracking is required |
| Load / performance testing | Basic timing only | Run Lighthouse and k6 against staging or production with care |

## 6. Deployment

Production is deployed from `main` on Vercel. After this pass is pushed, verify the deployment by
running `node scripts/smoke-prod.mjs https://www.emberandwick.cv` and checking that the deployed
build includes the new commit. Rollback is Vercel's "Promote previous deployment"; data changes in
this pass are code and docs only, with no schema migration.

## 7. Final check results

Run on 22 December 2026 before deploy:

- `npx tsc --noEmit` → exit 0.
- `npx vitest run` → 23 files, 265 tests passed (0 failed).
- `npm run build` → exit 0.
- `node scripts/smoke-prod.mjs https://www.emberandwick.cv` before deploy → 20 checks, 0 failed.
- Post-deploy (commit `bd89a18` live on `https://www.emberandwick.cv`):
  `node scripts/smoke-prod.mjs` → 20 checks, 0 failed.
- Post-deploy live admin check after one staff password-reset request (202, email accepted by the
  provider): `/admin/orders` and `/admin/settings` show the "Email is not working" banner 0 times
  (it was 2 times before the fix), and `/admin/settings` shows "Second factor" 0 times. The reset
  code still has to be confirmed in the owner inbox, which this environment cannot read.

## 8. Website pages and CMS (30 December 2026)

### 8.1 What changed

| Change | Files |
| --- | --- |
| New public pages: About (rewritten as CMS), Services, Blog list and article, Careers list and role, Partners, Testimonials; Contact now reads CMS intro and store settings | `web/src/app/{about,services,blog,careers,partners,testimonials,contact}/` |
| New admin CMS: Homepage intro + USPs, About page, Insights (Blog), Careers (openings + applications), Clients & Partners, Testimonials, Media Library | `web/src/app/admin/(panel)/{homepage,about,blog,careers,partners,testimonials,media}/` |
| CMS service, documents, collections and indexes | `web/src/lib/services/cms.ts`, `documents.ts`, `db.ts`, `bootstrap.ts` (`mongo-8`) |
| Validation schemas | `web/src/lib/validation.ts` (`blogPostSchema`, `jobOpeningSchema`, `jobApplicationSchema`, `partnerSchema`, `testimonialSchema`, `mediaLinkSchema`) |
| New endpoints: public job application, public media image, admin media upload/list/delete | `web/src/app/api/v1/careers/apply/`, `web/src/app/api/v1/media/[id]/`, `web/src/app/api/v1/admin/media/` |
| Permissions and navigation | `web/src/lib/permissions.ts` (`cms` paths), `web/src/components/admin/admin-nav.tsx`, header/footer/landing links, `sitemap.ts` |
| Job application owner alert | `web/src/lib/services/owner-alerts.ts` (`alertJobApplication`) |
| Preview-proxy support (empty in production) | `web/src/lib/http.ts` (`TRUSTED_ORIGINS`), `web/next.config.ts` (`PREVIEW_HOST` → `experimental.serverActions.allowedOrigins`) |
| Tests and docs | `web/src/lib/cms.test.ts`, `WEBSITE_CMS.md`, `README.md`, `ROUTE_MAP.md`, `API_INVENTORY.md`, `API_DOCUMENTATION.md`, `DATA_MODEL_MAP.md`, `FEATURE_MATRIX.md`, this report |

### 8.2 Checks run

- `cd web && npx tsc --noEmit` → exit 0.
- `cd web && npx vitest run` → 24 files, 271 tests passed, including 6 new CMS tests against a real
  MongoDB replica set (blog drafts and publishing, duplicate slug, jobs and applications, partner
  and testimonial visibility, About save, media round trip).
- `cd web && npm run build` → exit 0, both without preview settings (default) and with
  `PREVIEW_HOST` set for the local preview build.
- Browser checks (production build served with `next start` on port 3000, disk-backed MongoDB
  replica set on port 27018, signed in as Super Admin through `/admin/login`):

| Area | Result |
| --- | --- |
| Insights (Blog) | Add, edit, delete passed; public article appeared, then returned 404 after delete |
| Careers | Opening add, edit, delete passed; public role page appeared, then 404 after delete |
| Careers application | Public browser form returned 201 and showed the thank-you state; application visible in admin; status changed to Shortlisted in the browser and confirmed in MongoDB |
| Clients & Partners | Add, edit, delete passed; public `/partners` updated each time and removed after delete |
| Testimonials | Add, edit, delete passed; public `/testimonials` updated each time and removed after delete |
| About page | Edit saved, public `/about` updated, defaults restored |
| Homepage | Intro title and USP edit saved, public `/` updated, restored |
| Settings | Contact hours and studio address saved, `/contact` updated, restored |
| FAQs | Add, edit, delete passed; public `/faq` updated and removed |
| Pages & Policies | `/services` intro saved, public page updated, reset to built-in content |
| Media Library | PNG upload via browser file input returned 201; public URL served `image/png` (68 bytes); delete removed it and the public URL returned 404 (browser fetch showed a cached 200, curl showed 404) |
| Anonymous access | `/admin/*` redirects to login; admin media API returns 401 without a session |

- Live production check (30 December 2026, commit `bc00717` on `https://www.emberandwick.cv`,
signed in as the owner admin through `/admin/login` in the browser):

| Area | Result |
| --- | --- |
| Insights (Blog) | Live add, edit, delete passed with real clicks; public `/blog` and `/blog/[slug]` showed the add and edit, then returned 404 after delete |
| Careers | Live job opening add, edit, delete passed with real clicks; public `/careers` and `/careers/[slug]` showed the add and edit, then returned 404 after delete |
| Sign-out | Real Sign out button worked; `/api/v1/auth/logout` returned 200, then `/admin` redirected to `/admin/login` |

  The test records were deleted after the check, so no test data remains in production.

### 8.3 Notes and gaps

- Two preview-only env settings were added so the admin forms work behind the hosted preview proxy,
  which rewrites the Host header: `TRUSTED_ORIGINS` for the API same-origin check and `PREVIEW_HOST`
  for Next.js Server Actions and dev resources. Both are empty in production; the normal Host check
  still applies there. `web/.env.example` is untouched in this step (it already had unrelated
  changes).
- In the browser run, blog edit and delete were sent with the form's `requestSubmit()` because the
  test driver's auto-scroll put the button under the sticky site header; the real server action
  ran. All other forms were driven with real mouse or keyboard input.
- Not verified: live production add, edit and delete for the other CMS areas (About, Homepage,
  Settings, FAQs, Pages & Policies, Partners, Testimonials, Media Library), mobile viewport
  layout, visual review of the admin screens, and actual delivery of the job-application owner
  email (Resend path, owner inbox not readable).
- The preview database is a local MongoDB (`/tmp/ew-mongo-data`, port 27018) with seed data; it is
  not production data.
- Deployed: commit `bc00717` is live on `https://www.emberandwick.cv` (Vercel deployment READY
  and promoted).
- `POST /api/v1/auth/totp` is no longer an API route; the path falls through to the site's
  not-found response. `/admin/settings` without a session redirects (307) to `/admin/login`.
