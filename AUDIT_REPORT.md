# Audit Session — 29 November 2026

Scope: `web/` (Next.js storefront, customer panel, admin panel, API) on the Vercel deployment
`https://ember-and-wick.vercel.app`, plus the shared MongoDB data layer.

## 1. Reported issue: `/api/v1` did not open

**Symptom.** Opening `https://ember-and-wick.vercel.app/api/v1` returned the storefront's HTML
"not found" page (and `/api` a plain 404), which looks like the backend is down. Every real
resource below it (`/api/v1/health`, `/api/v1/products`, …) answered correctly.

**Root cause.** Next.js only routes concrete route files. There was no `route.ts` at
`src/app/api/v1/`, so the path fell through to the app's 404 page instead of the API.

**Fix.** Added `web/src/app/api/v1/route.ts`, a public JSON index that describes the service,
authentication and every resource group. It is served with `Cache-Control: public, max-age=30`.

**Verification.** `next start` on 127.0.0.1:3100 → `GET /api/v1` returned `200` with
`{"service":"Ember & Wick API","version":"v1","status":"ok", …}`.

## 2. Duplicate payment could report itself as new

**Issue.** `markOrderPaid` returned `{ changed: true }` even when its conditional
`payment_status: { $ne: "paid" }` update matched zero rows (a verify call racing the webhook, or a
replayed event). `confirmPayment` then answered `alreadyProcessed: false` and the webhook logged
`order_marked_paid` for a payment that had already been captured.

**Root cause.** The transaction returned early on `modifiedCount === 0`, but the function's return
value was hardcoded.

**Fix.** `web/src/lib/services/payments.ts` now tracks whether this call actually transitioned the
order and returns that flag. No money movement changed: the transaction and its guards are intact.

## 3. Order creation had no throttle

**Issue.** An authenticated client could loop `POST /api/v1/orders`, creating orders and reserving
stock each time (cancellation releases it, but the loop still writes rows and holds inventory).

**Fix.** `web/src/app/api/v1/orders/route.ts` adds two fixed-window limits before `createOrder`:
30 per 15 minutes per user and 60 per 15 minutes per IP (the existing MongoDB-backed limiter).
Normal checkout never reaches either limit.

## 4. Documentation correction

`SECURITY_FINDINGS.md` claimed PBKDF2-SHA256 with 210,000 iterations. The shipped code uses
**100,000**, the maximum Cloudflare Workers accepts; the stored hash records the count, so older
hashes still verify. The document now matches the code.

## Security review performed (no changes needed)

- **Authorization / IDOR.** All 21 admin route files call `requireAdmin` (38 call sites). Orders,
  addresses, wishlist, cart and notifications are filtered by `user_id` taken from the session, never
  from the request. Cross-customer order reads return 404.
- **Payments.** Amounts are recomputed server-side; the client never sends prices. Razorpay
  `order_id|payment_id` signatures are checked with HMAC-SHA256 and a constant-time comparison, and
  the webhook verifies `RAZORPAY_WEBHOOK_SECRET` on the raw body. Replays are stopped by a unique
  `(provider, event_id)` index, and `payment_id`/`provider_order_id` are uniquely indexed. Test mode
  is refused when `NODE_ENV=production`.
- **Authentication.** PBKDF2-SHA256 with a per-password salt; sessions are 32 random bytes stored
  SHA-256 hashed; cookies are `HttpOnly`, `SameSite=Lax`, `Secure` in production. Login is rate
  limited per IP and per email, and unknown emails burn comparable hash time. Password reset codes
  are single-use, expire, lock after five attempts and revoke every other session.
- **CSRF / headers.** Every cookie-authenticated mutation calls `assertSameOrigin`. Responses carry
  `X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`,
  `Permissions-Policy` and HSTS. There is no permissive CORS header.
- **Input handling.** All mutation bodies are zod-validated (unknown fields stripped) and capped at
  100 KB before parsing. Search regexes are escaped; ids are generated server-side.

## Tests executed

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 73/73 across 9 files |
| `npm run build` | pass (route table includes `ƒ /api/v1`) |
| Local smoke of `GET /api/v1` and `/api/v1/health` | 200 JSON |
| `npm audit --omit=dev` | 1 high advisory in `zod` (see below) |

## Remaining work

1. **Payments are unconfigured on Vercel** — `health.payments = "unconfigured"`. Checkout pauses
   instead of charging. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`
   in Vercel (and point the Razorpay webhook at `/api/v1/payments/webhook`).
2. **Email delivery on Vercel is unverified** — sign-up OTP and password reset need one of
   `BREVO_API_KEY` / `MAILERSEND_API_KEY` / `RESEND_API_KEY` plus `OTP_FROM_EMAIL`.
3. **`zod` advisory GHSA-mrhx-c7xc-m3w5** (high). Fixed only in zod 4.6.6+, a breaking major
   upgrade. Exposure here is bounded by the 100 KB request cap, so it was not upgraded in this
   session; plan the v4 migration separately.
4. **Account enumeration on sign-up** — registration answers 409 when a verified address exists.
   Accepted trade-off for a clear UX; login and password reset are not enumeration oracles.
5. **No Content-Security-Policy header** — adding one safely needs a nonce/hash pass over the
   rendered pages; left for a dedicated change.
6. **Demo accounts remain seeded** (`usr_admin`, `usr_manager`, `usr_demo`). Change or remove them
   before taking real orders, and unset `BOOTSTRAP_DB`.

## RBAC and staff management (PRD §5)

Implemented in this pass. The PRD §5 matrix is now the single source of authorization
truth and is enforced on the server, not by hiding links.

| Area | Change |
| --- | --- |
| Role catalogue | `web/src/lib/permissions.ts` — Guest/Customer plus the seven staff roles (Super Admin, Product Manager, Inventory Manager, Fulfilment Manager, Finance Manager, Support Agent, Marketing/Content Manager). `admin` is accepted as the legacy name of Super Admin, so existing accounts keep working. |
| Matrix | 20 capability rows × 7 roles, transcribed cell for cell from PRD §5 (F/R/L/N), with F/R/L/N mapped to `full` / `read` / `limited` / `none` and `read` < `write` < `manage`. |
| HTTP | `requireCapability(request, capability, need)` in `web/src/lib/auth.ts`; 16 admin route handlers now ask for their own capability (orders view, order status, refunds `manage`, products, inventory movements, audit, reports, CMS, customers, coupons, dashboard). Price and stock were split: the variant PATCH checks `products` for price/publication and `stock_adjust` for stock, so neither role can move the other's number. |
| Pages and actions | `requireCapabilityPage(capability, need)` guards every admin page and every server action (the layout admits any staff role, then each page re-checks). The sidebar renders only areas the role can read. |
| Staff management | `/admin/staff` now lists role, last activity, active sessions, and supports create with role, change role (ends that person's sessions), end sessions, and remove access. Guards: nobody changes their own role, the store keeps at least one Super Admin, and a role change revokes sessions. |
| Accountability | Role change, session revocation and access removal write `staff.*` audit entries; every permission denial writes `authz.denied` with actor, capability, need, method and path (a failing audit write never masks the 403). |
| Tests | `web/src/lib/permissions.test.ts` — 14 matrix tests (94 assertions) covering legacy alias, customer denial, price/stock split, claims limited approval, refund request vs issue, audit read for finance, marketing limits and page-path mapping. |

Checks: `npx tsc --noEmit` exit 0, `npx vitest run` 87/87 in 10 files, `npx next build` exit 0.

Still open in this area: API-level 403 test per role (the suite talks HTTP only and needs a
staff-management API or seeded role accounts), and per-role value limits for cancellation and
refund requests (marked `L` in the matrix).

## Claims workflow (PRD §5 `claims` row)

The claims capability was a matrix row with no workflow behind it. It now has one, enforced in the
same layers as everything else: the API checks the capability, the page checks it again, and the
service enforces the state rules.

| Area | Change |
| --- | --- |
| Record | `claims` collection (`web/src/lib/documents.ts`, `web/src/lib/db.ts`): dated `CLM-YYMMDD-XXXX` reference, type (damaged stock / defective product / short shipment / customer return), optional variant and order number, quantity, optional credit amount, resolution (replacement / credit / write-off), description, evidence note, submitter and decision fields. |
| Submission | `submitClaim` in `web/src/lib/services/claims.ts`; a claim is always created `submitted`. A variant or order number that does not exist is a 404, not a dangling reference. A repeated `requestKey` returns the original claim (`duplicate: true`) instead of creating a second one, backed by a unique partial index. |
| Decision | `decideClaim` + `checkClaimDecision` (`web/src/lib/claims.ts`): only `manage` may decide (Super Admin), the submitter never decides their own claim (403), and the status change is a conditional update on `status: "submitted"` so a double click or two racing admins leave exactly one decision (409 for the loser). |
| Value rule | A credit claim requires an amount; replacement and write-off claims must not carry one. |
| Audit | `claim.submitted`, `claim.approved` and `claim.rejected` entries carry the reference, quantity, amount, resolution and note. |
| API | `GET/POST /api/v1/admin/claims`, `POST /api/v1/admin/claims/[id]/decision`; both mutations are same-origin only. |
| UI | `/admin/claims` lists the queue, marks claims awaiting a decision, offers approve/reject with an optional note to Super Admins, disables self-decision, and shows the submission form only to roles with write access. |
| Tests | `web/src/lib/claims.test.ts` — 12 service-level tests against a real MongoDB replica set: submission + audit, request-key replay, missing variant/order refusal, amount rule, dated reference, approval/rejection with audit, self-decision 403, second decision 409, two admins racing (exactly one decision), matrix assertions and the queue ordering/filter. |

Checks for this pass: `npx tsc --noEmit` exit 0, `npx vitest run` 114/114 in 14 files, `npx next
build` exit 0.

Not built: file/photo upload for evidence (only a note field), automatic stock movement or credit on
approval (that is the inventory capability, deliberately a separate step), and multi-level approval.

## Security fixes for the ten problems (2 December report)

| ID | Fix | Files |
| --- | --- | --- |
| EW-01 | Demo accounts are no longer seeded implicitly or in production; every password must come from `DEMO_*_PASSWORD` (no fallback in source); documented passwords removed from README/DEPLOYMENT; `scripts/purge-demo-accounts.mjs` deletes the accounts and their sessions. | `web/src/lib/bootstrap.ts`, `README.md`, `DEPLOYMENT.md`, `web/.env.example`, `web/scripts/purge-demo-accounts.mjs` |
| EW-02 | Test payments now require `PAYMENT_PROVIDER=test` **and** `ALLOW_TEST_PAYMENTS=1` and `NODE_ENV=development`; the test route returns 404 unless that mode resolved; `/api/v1/health` no longer reports the payment mode. | `web/src/lib/config.ts`, `web/src/app/api/v1/payments/test-confirm/route.ts`, `web/src/app/api/v1/health/route.ts`, `.env.example` |
| EW-03 | Creating a Super Admin, or promoting anyone to Super Admin, is stored as a pending grant and applied only when a *different* Super Admin approves it; requesting and approving are audited. | `web/src/app/admin/staff/actions.ts`, `web/src/app/admin/staff/page.tsx`, `web/src/lib/documents.ts`, `web/src/lib/db.ts` |
| EW-04 | The refund threshold is applied to everything already refunded on the order plus this request, so splitting a refund no longer avoids approval; the cumulative amount is audited. The read, the decision and the record now live in `createRefundRecord`, so the route cannot compute a different total. | `web/src/lib/services/refunds.ts`, `web/src/app/api/v1/admin/refunds/route.ts` |
| EW-05 | A webhook row that failed (or never settled) is retried on provider retry instead of being answered `duplicate_ignored`; attempts are counted. | `web/src/lib/services/payments.ts` |
| EW-06 | OTP attempts are reserved atomically before the code is compared, single use and expiry are in the same filter, and an address-scoped bucket is added for sign-up and reset; `clientIp` trusts `cf-connecting-ip` only with `TRUSTED_PROXY=cloudflare` and otherwise uses the proxy-appended hop. | `web/src/lib/services/signup-otp.ts`, `web/src/lib/services/password-reset.ts`, `web/src/lib/http.ts` |
| EW-07 | The `next` parameter is validated as an in-app path in all four places; `//host`, `/\host`, schemes and other origins fall back to `/account`. | `web/src/lib/redirect.ts`, `web/src/app/login/page.tsx`, `web/src/app/register/page.tsx`, `web/src/components/auth/auth-form.tsx` |
| EW-08 | Staff sessions now last 12 hours (customers keep 30 days); staff roles come from the PRD §5 matrix. Staff can turn on a TOTP authenticator (opt-in, RFC 6238, 8 single-use recovery codes, five-minute single-use login challenge, other sessions ended on change); a hardware key is still open. | `web/src/lib/auth.ts`, `web/src/lib/totp.ts`, `web/src/lib/services/totp.ts` |
| EW-09 | Unpaid orders are released after 30 minutes by a lazy sweep on checkout and by a protected job (`/api/v1/jobs/expire-orders`, `CRON_SECRET`, daily Vercel cron), returning stock and coupon usage. | `web/src/lib/services/checkout.ts`, `web/src/app/api/v1/jobs/expire-orders/route.ts`, `web/vercel.json` |
| EW-10 | Coupons carry `per_customer_limit` (default 1), checked before checkout and enforced with an atomic per-customer counter inside the order transaction; cancellation releases the counter. A coupon stored with an explicit `null` means "no per-customer cap" and is now read back as `null` instead of being coerced to 1. | `web/src/lib/documents.ts`, `web/src/lib/db.ts`, `web/src/lib/services/cart.ts`, `web/src/lib/services/checkout.ts`, `web/src/lib/validation.ts`, `web/src/app/api/v1/admin/coupons/route.ts`, `web/src/lib/bootstrap.ts` |

Checks: `npx tsc --noEmit` exit 0, `npx vitest run` 102/102 in 13 files. `npx next build` was
not rerun in this pass (no client-side change); its last recorded run exited 0.

The four decision-logic tests for EW-04, EW-05, EW-06 and EW-10 are now service-level tests that
run through the real transaction paths against a MongoDB replica set. `web/src/lib/test/mongo.ts`
starts a single-node `wiredTiger` replica set with `mongodb-memory-server` and points `MONGODB_URI`
and `MONGODB_DB` at it before the first `getDb()`, so `withTransaction`, the bootstrap indexes and
the same collections production uses are all exercised; nothing is stubbed at the database layer.

| Suite | Path exercised | Proves |
| --- | --- | --- |
| `webhooks.test.ts` | `handleRazorpayWebhook` → `markOrderPaid` | Real HMAC verification, the unique `provider+event_id` ledger, one `paid` transition per capture; a replay of a settled event is `duplicate_ignored` with `attempts` unchanged, a `failed` row is retried (attempts 2) and settles, and a delivery that throws mid-transaction is recorded `failed` then succeeds on the provider's retry. |
| `refunds.test.ts` | `createRefundRecord` / `executeRefund` | The approval threshold is compared with the total actually reserved on the order (an aggregation over `refunds`), so 300 000 + 300 000 + 10 000 paise crosses it and a later 290 000 slice still needs a second admin; `requested` holds the balance, `failed` does not; over-refunding is refused; a full refund moves the order to `refunded`; a duplicate `request_key` is a conflict. |
| `coupons.test.ts` | `createOrder` / `releaseOrder` | A one-use coupon is accepted once and refused on the next order inside the checkout transaction (stock untouched, counters unchanged); cancelling the unpaid order releases the customer's allowance; a `null` limit is uncapped; two customers racing for the last global use produce exactly one order. |
| `totp.test.ts` | `totpAt`, `verifyTotpCode`, `base32*` | The RFC 6238 SHA-1 vectors match at six digits; a code is accepted one 30-second step either side and refused outside that window; malformed codes never verify; the generated key is 20 base32 bytes and unique; recovery codes are eight unique readable values. |
| `totp-login.test.ts` | `startTotpEnrollment`, `confirmTotpEnrollment`, `loginWithPassword`, `completeLoginChallenge`, `disableTotp` | Setup alone enforces nothing; a correct code turns the factor on and returns eight recovery codes while only their hashes are stored; a customer account is refused; sign-in with the factor on returns a challenge and no session; five wrong codes close the challenge and audit it; one recovery code works once; an expired challenge is refused; the factor needs a valid code to turn off and ends the other sessions. |
| `otp.test.ts` | `verifySignupOtp`, `resetPassword` | The attempt is reserved atomically before comparison: a wrong code reports the remaining count, five wrong guesses stop the *correct* code, ten parallel guesses leave `attempts` at exactly 5, a correct code verifies the account, opens one session and cannot be replayed, and an expired code never verifies. The password-reset path shares the ceiling. |

Live cleanup done on 6 December: the three published demo passwords were rotated through
`/api/v1/auth/password`, which also ended every other session for those accounts. All three old
passwords now return 401. The accounts still exist in the production database, so deletion (not
just credential rotation) still needs `node scripts/purge-demo-accounts.mjs` with its
`MONGODB_URI`; per-role value limits remain open. The staff TOTP second factor is shipped but must
stay opt-in until every operator has enrolled.
