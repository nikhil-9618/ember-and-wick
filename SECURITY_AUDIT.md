# Security Audit — Ember & Wick

Scope: `web/` (Next.js 16 storefront, admin and API) and the API contract used by `mobile/`.
Reviewed 10 December 2026 against the current `main` source, not against earlier reports.

Status labels used below:

- **Confirmed** — the code shows the weakness and it can be reached.
- **Potential** — the code shows a risk but reachability depends on deployment or configuration.
- **Defense-in-depth** — the control is adequate; the item makes it stronger.
- **Not tested** — no way to exercise it in this environment.

## 1. Inventory

| Area | Files inspected | Risk | Evidence |
| --- | --- | --- | --- |
| Authentication | `web/src/lib/auth.ts`, `web/src/lib/password.ts`, `web/src/lib/crypto.ts`, `web/src/lib/services/login.ts`, `web/src/lib/services/totp.ts`, `web/src/lib/totp.ts`, `web/src/app/api/v1/auth/**` | Low | PBKDF2-SHA256 (600k with rehash on sign-in, random salt); 32-byte session token stored as SHA-256; `HttpOnly`, `SameSite=Lax`, `Secure` in production (`sessionCookie`); identical error for unknown email and wrong password plus `fakeVerify()`; TOTP RFC 6238 with ±1 step, hashed single-use recovery codes, 5-attempt login challenge |
| Authorization | `web/src/lib/permissions.ts`, `web/src/lib/auth.ts` (`requireCapability`), every route under `web/src/app/api/v1/admin/` | Low | Role is re-read from the database per request, never taken from the token; a denial writes `authz.denied` to the audit log; matrix tested for every role, capability and need |
| Payments | `web/src/lib/services/payments.ts`, `web/src/lib/services/checkout.ts`, `web/src/lib/payments/razorpay.ts`, `web/src/app/api/v1/payments/**` | Medium (live path unverified) | Amounts come from the order row; HMAC-SHA256 over `order_id|payment_id` with constant-time compare; webhook HMAC over the raw body; `webhook_events` unique `event_id` makes delivery idempotent; `PAYMENT_PROVIDER=test` is refused unless `NODE_ENV=development` and `ALLOW_TEST_PAYMENTS=1` |
| API validation | `web/src/lib/http.ts`, `web/src/lib/validation.ts` | Low | Every mutating route parses a Zod schema; unknown keys are stripped; 100 KB byte cap; new depth/node cap before `schema.parse` |
| Database | `web/src/lib/db.ts`, `web/src/lib/documents.ts`, `web/src/lib/bootstrap.ts`, `web/src/lib/services/*` | Low | Driver queries take structured filters, never a client object; user-scoped reads filter by `user_id` from the session; unique indexes on `users.email`, `sessions._id`, `webhook_events(provider,event_id)` |
| Deployment | `web/next.config.ts`, `VERCEL` project, GitHub repository | Medium | Security headers set once in `next.config.ts`; no secret in the repository; Vercel integration returns 403 from this environment, so the environment variables could not be read |

## 2. Confirmed findings

### F-1 — Zod 3.25.76 is in the affected range of GHSA-mrhx-c7xc-m3w5

- **Severity:** Low in this application (advisory scores it High in general).
- **Affected files:** `web/package.json`, `web/package-lock.json`, `web/src/lib/http.ts`, `web/src/lib/validation.ts`.
- **What the advisory says:** Zod before 4.6.6 accumulates one validation issue per failing array element, so a large array can allocate memory without limit. The fixed release is 4.6.6, a Zod 4 major.
- **Reachability here:** the advisory's precondition is an array schema with no length limit and no request-size limit. This app caps the body at 100 KB (`MAX_BODY_BYTES`) and gives every array schema an explicit `.max()` (`variants` 10, `images` 6). No route accepts a client array without a limit, and `JSON.parse` of at most 100 KB bounds the work before Zod runs.
- **Note on the CVE:** CVE-2023-54404 was rejected by its CNA on 28 October 2026 for this same reason. The GitHub advisory is still open and scanners still flag the package.
- **Mitigation:** the request parser rejects deeply nested and oversized JSON shapes before Zod sees them, and every array schema has an explicit limit.
- **Status:** Fixed on 12 December 2026. `zod` is upgraded to 4.6.7, the first patched release; the type check, all 162 tests and the production build pass, and `npm audit --omit=dev` in `web/` reports no vulnerabilities. The request shape limits stay as defense in depth.

### F-2 — The public health endpoint disclosed operational detail

- **Severity:** Low.
- **Affected file:** `web/src/app/api/v1/health/route.ts`.
- **Evidence before the fix:** the anonymous response contained `database`, `latencyMs` and `time`.
- **Impact:** an unauthenticated caller could measure database latency and confirm deployment times, which helps time a load attempt and fingerprints the environment. No credential or host name was exposed.
- **Status:** Confirmed and fixed.

## 3. Potential findings

### P-1 — Content Security Policy was absent

- **Severity:** Medium.
- **Affected file:** `web/next.config.ts`.
- **Impact:** with no `script-src`, an injected inline script would execute. React escaping and the absence of user-controlled `dangerouslySetInnerHTML` reduce the likelihood, but this is the main missing header layer.
- **Status:** Fixed on 12 December 2026. One enforced policy comes from `web/src/middleware.ts` with a per-request nonce, which Next.js applies to its framework scripts; `checkout.razorpay.com` is allowed and the JSON-LD blocks carry the nonce. The Report-Only header is removed.

### P-2 — `strict-dynamic`/nonce enforcement of `script-src` is not in place

- **Severity:** Low (until `script-src` is enforced).
- **Reason:** the Razorpay checkout script builds its own DOM and iframes. Enforcing `script-src` without a live payment rehearsal risks breaking checkout, which the review rules forbid. The policy is sent in Report-Only so violations can be collected first.
- **Status:** Closed. Enforced nonce-based `script-src`; the only third-party source is `https://checkout.razorpay.com`. A live-key Razorpay rehearsal is still needed before launch (WP-2).

### P-3 — No WAF or bot layer in front of the API

- **Severity:** Low.
- **Impact:** credential stuffing and scraping rely on the application rate limits only.
- **Status:** Not changed. Vercel provides platform DDoS protection; a WAF is a separate decision.

## 4. Defense-in-depth improvements made

| Item | Change |
| --- | --- |
| Request shape budget | `readJson` now rejects JSON deeper than 12 levels or larger than 5,000 nodes before schema validation |
| Operator diagnostics | New Super-Admin-only `/api/v1/admin/diagnostics` carries the detail removed from the public probe |
| Header duplication | CSP, `frame-ancestors` and `X-Frame-Options` are set in one place and agree with each other |

## 5. Not tested

| Area | Why |
| --- | --- |
| Live Razorpay capture and webhook | No production keys in this environment; sending real payments is out of scope |
| Vercel environment variables and preview/production split | The Vercel integration returns 403 for every call |
| Mobile app behaviour | The Expo client was not built or run; the API contract was reviewed only |
| Production CSP violations | Needs a browser session on the deployed app with Razorpay loaded |

## 6. Verdict

The application layer is sound for a controlled launch. No confirmed critical or high-severity issue is open in the code. The two items that need action are operational: rehearse the live payment path, and finish the CSP from Report-Only to enforced with a nonce.
