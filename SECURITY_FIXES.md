# Security Fixes — Ember & Wick

Branch: `security/hardening`. Every entry lists the files changed and the behaviour before and after.

## 1. Zod advisory (GHSA-mrhx-c7xc-m3w5 / CVE-2023-54404)

**Files:** `web/src/lib/http.ts`, `web/src/lib/security.test.ts`

**Before:** `readJson` checked the byte length and parsed the JSON, then handed the result straight to a Zod schema. A small but very wide or very deep document could still reach `schema.parse`.

**After:** after `JSON.parse`, the parser walks the value and rejects it with `Request body is too complex.` above 5,000 nodes or `Request body is nested too deeply.` above 12 levels. The walk stops at the first violation, so the rejection is cheap. The byte cap stays at 100 KB.

**Rationale:** the advisory's only precondition — an unbounded array reaching a schema with no size limit — is removed twice: by the existing `.max()` on every array schema, and by the new node budget, which is independent of the schema.

**Compatibility:** valid bodies of the existing routes are far below both limits (the largest is a product with 10 variants and 6 images). The error is the existing `validation_error` code with HTTP 422, so clients handle it with the same branch they already use.

**Dependency status (updated 12 December 2026):** `zod` is upgraded to 4.6.7, the first fixed release, so the advisory no longer applies. No route or schema needed a code change; the type check and all 162 tests pass on Zod 4. `npm audit --omit=dev` in `web/` now reports `found 0 vulnerabilities`. The depth and node limits stay in place as defense in depth.

## 2. Health endpoint information disclosure

**Files:** `web/src/app/api/v1/health/route.ts`, `web/src/app/api/v1/admin/diagnostics/route.ts`

**Before:** anonymous `GET /api/v1/health` returned `{status, database, latencyMs, time}`.

**After:** it returns `{ "status": "ok" }` on success or `{ "status": "unavailable" }` with HTTP 503 on failure. The operational detail moved to the new `GET /api/v1/admin/diagnostics`, guarded by `requireAdminCapability(request, "settings")`, which is Super Admin only. That endpoint returns database state, latency, server time and presence flags for the payment mode, webhook secret, `MONGODB_URI`, Resend key and sender mailbox. It returns no value and no connection string.

**Rationale:** a probe must answer "is it up" and no more. The existing monitoring contract (`200` vs `503`, `status`) is preserved, so a monitor that reads `status` keeps working.

**Compatibility:** the removed fields were not documented as part of the mobile contract; the mobile client does not call the health route.

## 3. Content Security Policy and headers

**Files:** `web/next.config.ts`

**Before:** `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and `Strict-Transport-Security` were set. There was no CSP.

**After (updated 31 December 2026):** the middleware in `web/src/middleware.ts` generates a per-request nonce, sets it on the `x-nonce` request header and on a `Content-Security-Policy` request header. Next.js reads the nonce from the request `Content-Security-Policy` header and stamps its framework and inline scripts with it. The middleware also sends one enforced `Content-Security-Policy` response header:

`default-src 'self'; script-src 'self' 'nonce-…' https://checkout.razorpay.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com; frame-src https://api.razorpay.com https://checkout.razorpay.com; worker-src 'self' blob:; manifest-src 'self'; media-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'`, plus `frame-ancestors 'self'` on real deployments.

The three JSON-LD blocks (product page, FAQ page, experience landing) carry the same nonce. The old Report-Only header and the build-time CSP function in `web/next.config.ts` are removed, so only one policy exists. `web/next.config.ts` now sets only the non-CSP security headers.

The preview host is served inside another origin's iframe, so `frame-ancestors` and `X-Frame-Options` are omitted when `PREVIEW_HOST` is set — the same rule the existing frame header used.

**Rationale:** an enforced nonce policy blocks an injected inline script, while `'self'` and the Razorpay host keep the checkout working. `checkout.razorpay.com` stays in `script-src`, `frame-src` and `connect-src`.

**Compatibility:** checked on the built app — every inline and framework script carries the header nonce, the product page and shop page load, and the Razorpay script source is allowed. A real payment still needs a live-key rehearsal (WP-2).

## 4. Regression tests

**File:** `web/src/lib/security.test.ts`

New tests, all against a real MongoDB replica set and the real route handlers:

- Public health returns exactly `{status:"ok"}`.
- Diagnostics: 401 anonymous, 403 customer and 403 product manager, 200 Super Admin, and the body contains no URI or key pattern.
- Authorization: 401 without a session; 403 for every role/capability/need the matrix withholds (looped over the full matrix); Super Admin passes the same guard.
- Expired session and revoked session each return 401.
- Body limits: over 100 KB rejected; malformed JSON returns the controlled 422; deep nesting rejected; a 2,000-element invalid array rejected before Zod.
- Sign-in rate limit returns 429 once the per-account window is full.

## 5. Separate staff sign-in with a mandatory second factor

**Files:** `web/src/app/admin/login/page.tsx`, `web/src/components/auth/admin-login-form.tsx`, `web/src/app/api/v1/auth/admin/login/route.ts`, `web/src/app/api/v1/auth/admin/login/totp/route.ts`, `web/src/app/admin/(panel)/layout.tsx`, `web/src/app/account/layout.tsx`, `web/src/lib/auth.ts`, `web/src/lib/admin-guard.ts`, `web/src/lib/services/login.ts`, `web/src/lib/services/totp.ts`, `web/src/lib/errors.ts`, `web/src/app/api/v1/auth/logout/route.ts`

**Before:** staff and customers used one page (`/login`) and one endpoint (`POST /api/v1/auth/login`). A staff account without an authenticator received a full session from its password alone. The panel and the account area shared the `ew_session` cookie.

**After:**

- The staff panel has its own page at `/admin/login`. No storefront page links to it, it is `noindex`, and robots.txt disallows `/admin`. It has no sign-up form and no link to customer sign-up.
- `POST /api/v1/auth/admin/login` accepts staff accounts only. A customer account gets the same generic 401 as a wrong password.
- Every staff sign-in needs a second factor. An account with an authenticator gets a five-minute challenge; an account without one gets an enrolment challenge that carries a new key and turns the authenticator on only after the app returns a correct code.
- Staff sessions are stored with `scope: "admin"` and use the `ew_admin_session` cookie. Storefront sessions use `ew_session` with `scope: "customer"`. `getStaffUser()` reads only the staff cookie; `getCurrentUser()` reads only the customer cookie. The admin layout and every admin guard now use `getStaffUser()`.
- `POST /api/v1/auth/login` refuses a staff account with `403 use_admin_login`, so a staff password cannot create a storefront session. `POST /api/v1/auth/login/totp` refuses an admin challenge.
- Sign-out revokes both sessions and clears both cookies.
- `/admin` pages moved into the `(panel)` route group so `/admin/login` sits outside the panel guard. URLs do not change.
- A staff account that opens `/account` is sent to `/admin`; a customer that opens `/admin` is sent to `/account`.

**Staff accounts are not self-service:** the public registration route still creates customers only. A Super Admin creates staff accounts inside the panel, and the two-person approval for a new Super Admin is unchanged.

**Compatibility:** existing staff sessions (no scope field) count as customer sessions and are refused by the panel, so staff must sign in again once. Staff API clients that use a bearer token keep their existing contract; the scope check applies to browser cookies.

**Residual risk:** a staff member who loses both the phone and the recovery codes needs another Super Admin to remove and re-create the account. Record this in the runbook.

## 6. Sliding-window rate limiting (SEC-8, EW-R16)

**Files:** `web/src/lib/rate-limit.ts`

**Before:** a fixed window reset the counter at a boundary, so a client could send a full burst just before and just after the reset.

**After:** each key keeps a list of request timestamps. One atomic pipeline update appends the current time and drops hits older than the window, then the count and the retry time are read from the result. The list is capped at 500 entries. `pruneRateLimits` deletes keys whose newest hit is older than a day.

**Per-account lockout:** sign-in already limits each email to 10 attempts per 15 minutes as well as 30 per IP, and returns 429 with a retry time. With a sliding window that limit now also covers a burst across a window boundary, so the account lockout behaves as intended.

**Compatibility:** the function signature and result shape are unchanged, so every caller keeps working. The security rate-limit test passes.

## 7. Security event logging (SEC-9)

**Files:** `web/src/lib/services/login.ts`, `web/src/lib/services/totp.ts`

**Before:** the audit log recorded successful staff sign-in, second-factor lockout, role changes and refund decisions, but a failed password or a single wrong second-factor code left no trace.

**After:** every failed sign-in writes `auth.login_failed` with the email, the client IP and a reason (unknown email, wrong password, rate limited). Every wrong second-factor code writes `auth.second_factor_failed` with the attempt number. The existing `auth.second_factor_locked`, `auth.admin_login`, `authz.denied`, role-change and refund audit rows continue. API errors already carry an `x-request-id` from the middleware and are logged with it.

**Note:** the audit write is best-effort and never replaces the response the caller sees, so a log failure cannot leak that an account exists or turn a 401 into a 500.

## 8. Secret handling and rotation (SEC-10)

**Files:** `SECURITY_DEPLOYMENT_CHECKLIST.md`

**After:** the checklist now lists every production secret, states that values live only in the hosting secret manager, and gives a rotation procedure for the Razorpay keys and webhook secret, the email key, `CRON_SECRET` and `MONGODB_URI`, including the redeploy and verification steps and the rule that Preview and Production must not share secrets.

## 9. Documentation

- `SECURITY_AUDIT.md`, `SECURITY_FIXES.md`, `SECURITY_TEST_RESULTS.md`, `SECURITY_DEPLOYMENT_CHECKLIST.md` added.
- `SECURITY_FINDINGS.md` points to the new audit and no longer describes the earlier storage layer.
