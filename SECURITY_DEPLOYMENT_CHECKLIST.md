# Security Deployment Checklist — Ember & Wick

Use this list for the `security/hardening` branch and for every later security release.
Never paste a secret value into this file, a commit, a log or a chat.

## 1. Before deployment

- [ ] `npx tsc --noEmit` passes.
- [ ] `npx vitest run` passes with no skipped security test.
- [ ] `npx next build` passes.
- [ ] `git diff` contains no `.env`, key, token or credential.
- [ ] The branch is `security/hardening`, not `main`.

## 2. Vercel configuration to verify

Set these in Vercel → Project → Settings → Environment Variables for **Production** (and
separately for Preview). Confirm presence only; do not print values.

| Variable | Purpose | Production | Preview |
| --- | --- | --- | --- |
| `MONGODB_URI` | Atlas connection string, least-privilege user | Required | Separate database |
| `MONGODB_DB` | Database name | Required | Test database |
| `APP_ORIGIN` / `NEXT_PUBLIC_APP_URL` | Origin used for links and redirects | Required | Preview URL |
| `RAZORPAY_KEY_ID` | Public key id | Required | Test key |
| `RAZORPAY_KEY_SECRET` | Server-only secret | Required | Test secret |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook HMAC key | Required | Test secret |
| `PAYMENT_PROVIDER` | `razorpay` in production | Must **not** be `test` | Optional |
| `ALLOW_TEST_PAYMENTS` | Enables simulated payments in development only | Must be unset | Unset |
| `RESEND_API_KEY` | OTP email | Required | Optional |
| `OTP_FROM_EMAIL` | Verified sender mailbox | Required | Optional |
| `EMAIL_PROVIDER` | `resend` or `brevo` | Optional | Optional |
| `TRUSTED_PROXY` | Set to `cloudflare` only if Cloudflare is in front | Usually unset | Unset |

Checks:

- [ ] No secret has a `NEXT_PUBLIC_` name.
- [ ] The Preview environment points at a different database from Production.
- [ ] The Atlas network access list is limited to what Vercel needs, and the database user
      has only the roles the app uses.
- [ ] `PAYMENT_PROVIDER=test` is absent in Production, so `getPaymentConfig` cannot fake a
      capture.

## 3. Deployment steps

1. Open the pull request from `security/hardening` to `main`. Review the diff.
2. Merge only with explicit approval.
3. Wait for the Vercel production deployment to report **Ready**.
4. Do not change environment variables during the same deployment.

## 4. Post-deployment verification

Run these read-only checks against the deployed URL:

- [ ] `GET /api/v1/health` returns HTTP 200 and exactly `{"status":"ok"}`.
- [ ] Response headers include the enforced CSP, the Report-Only CSP, `X-Content-Type-Options`,
      `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` and
      `X-Frame-Options: SAMEORIGIN` (no `PREVIEW_HOST` on production).
- [ ] `GET /api/v1/admin/diagnostics` returns 401 without a session.
- [ ] Sign in as each staff role and confirm the areas the matrix withholds are refused
      (403), not hidden only in the UI.
- [ ] Sign in as a customer and confirm `/admin/*` is refused.
- [ ] Sign out, then replay the old cookie: it must be refused (401).
- [ ] Run one test-mode checkout and confirm the Razorpay modal still opens.
- [ ] Sign up with a real mailbox and confirm the OTP arrives.
- [ ] Open the browser console on the storefront, shop and checkout pages and collect any
      `Content-Security-Policy-Report-Only` violation messages.

## 5. CSP follow-up (required before enforcing `script-src`)

1. Collect Report-Only violations from the storefront, product, cart, checkout and admin pages.
2. Resolve legitimate sources; add them to `connect-src`, `frame-src` or `img-src` as needed.
3. Add a middleware that generates a per-request nonce, puts it in `Content-Security-Policy`,
   and passes it to the two JSON-LD `<script>` tags in `app/products/[slug]/page.tsx` and
   `app/faq/page.tsx`.
4. Replace `'unsafe-inline'` in `script-src` with the nonce and `'strict-dynamic'`.
5. Rehearse one Razorpay checkout with test keys.
6. Only then move the policy from `Content-Security-Policy-Report-Only` to
   `Content-Security-Policy`.

## 6. Rollback procedure

1. Vercel → Deployments → select the last known-good deployment → **Promote to Production**.
   This restores the previous build and headers without a code change.
2. If the fault is a configuration change, revert only that variable and redeploy.
3. Do not delete the `webhook_events` or `rate_limits` collections during a rollback; they
   are additive and safe for the older build.
4. Record the incident and the failed deployment id in `KNOWN_ISSUES.md`.

## 7. Known limitations at this revision

- `zod` 3.25.76 is flagged by `npm audit` (see `SECURITY_AUDIT.md` F-1). The upgrade to
  Zod 4 is a separate, breaking change.
- `script-src` is Report-Only. The enforced CSP is limited to `object-src`, `base-uri`,
  `form-action` and `frame-ancestors`.
- No automated end-to-end security test runs against the deployed site; the checks above are
  manual and read-only.
