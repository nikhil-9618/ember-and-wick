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
- [ ] Response headers include the single enforced `Content-Security-Policy` with a
      `script-src` nonce (no `Content-Security-Policy-Report-Only`), `X-Content-Type-Options`,
      `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` and
      `X-Frame-Options: SAMEORIGIN` (no `PREVIEW_HOST` on production).
- [ ] The nonce in the CSP header matches the `nonce` on the inline and framework scripts, and
      the product, FAQ and experience JSON-LD blocks load without a CSP violation.
- [ ] `GET /api/v1/admin/diagnostics` returns 401 without a session.
- [ ] Sign in as each staff role and confirm the areas the matrix withholds are refused
      (403), not hidden only in the UI.
- [ ] Sign in as a customer and confirm `/admin/*` is refused.
- [ ] Sign out, then replay the old cookie: it must be refused (401).
- [ ] Run one test-mode checkout and confirm the Razorpay modal still opens.
- [ ] Sign up with a real mailbox and confirm the OTP arrives.
- [ ] Open the browser console on the storefront, shop and checkout pages and collect any
      `Content-Security-Policy-Report-Only` violation messages.

## 5. CSP: current state and follow-up

`script-src` is enforced with a per-request nonce (SEC-3 is closed). `web/src/middleware.ts` is
the single source of the policy, and the JSON-LD blocks on the product, FAQ and experience
pages carry the nonce.

Before a live launch:

1. Rehearse one Razorpay checkout with test keys and watch the browser console for CSP reports.
2. Confirm no `Content-Security-Policy-Report-Only` header is present; a second, weaker policy
   must not shadow the enforced one.
3. If Razorpay adds a host, add it to `script-src`, `frame-src` and `connect-src` together.

## 6. Secret rotation

Every production secret lives only in the hosting secret manager. Never put a value in this
file, a commit, a log or a chat. Preview and Production must use different values for
`MONGODB_URI`, the Razorpay keys and the email key.

| Secret | When to rotate | Steps |
| --- | --- | --- |
| `RAZORPAY_KEY_SECRET` | Suspected leak, staff departure, or every 90 days | Create a new key pair in the Razorpay dashboard, set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in Vercel, redeploy, then disable the old key |
| `RAZORPAY_WEBHOOK_SECRET` | Same events | Create a new webhook secret, update the webhook in Razorpay, set the value in Vercel, redeploy, then replay one signed test event |
| Email provider key (`RESEND_API_KEY`, `BREVO_API_KEY` or `MAILERSEND_API_KEY`) | Leak, or when the provider prompts | Create a new key in the provider, set it in Vercel, redeploy, revoke the old key, send one sign-up code |
| `CRON_SECRET` | Leak or staff departure | Generate a new random value, set it in Vercel and in the cron caller, redeploy, call the job with the new secret |
| `MONGODB_URI` | Leak, staff departure, or database user change | Create a database user with the same least-privilege roles, set the new URI in Vercel, redeploy, check `/api/v1/health`, then remove the old user |
| `DEMO_*_PASSWORD` | Never set in Production | Remove the variable if it appears; it only creates local demo accounts |

Rules:

- Rotate one secret at a time, redeploy, and verify before the next.
- After any rotation, sign out staff and review the audit log for unexpected sign-ins.
- Record the date and the reason in `KNOWN_ISSUES.md`, never the value.

## 7. Rollback procedure

1. Vercel → Deployments → select the last known-good deployment → **Promote to Production**.
   This restores the previous build and headers without a code change.
2. If the fault is a configuration change, revert only that variable and redeploy.
3. Do not delete the `webhook_events` or `rate_limits` collections during a rollback; they
   are additive and safe for the older build.
4. Record the incident and the failed deployment id in `KNOWN_ISSUES.md`.

## 8. Known limitations at this revision

- The mobile project is on Expo SDK 58 on branch `mobile/sdk-58` and reports 3 moderate
  advisories (0 high, 0 critical): `expo`, `@expo/fingerprint` and `minimatch`, all in Expo
  tooling with no non-breaking fix. SDK 58 cleared the earlier five high items. A native build
  and a device test are still required before the app can ship.
- No automated end-to-end security test runs against the deployed site; the checks above are
  manual and read-only.
- Live payments, email delivery, staff recovery and the mobile app still need a rehearsal with
  real keys and devices.
