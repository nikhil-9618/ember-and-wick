# Security Fixes — Ember & Wick

Branch: `security/hardening`. Every entry lists the files changed and the behaviour before and after.

## 1. Zod advisory (GHSA-mrhx-c7xc-m3w5 / CVE-2023-54404)

**Files:** `web/src/lib/http.ts`, `web/src/lib/security.test.ts`

**Before:** `readJson` checked the byte length and parsed the JSON, then handed the result straight to a Zod schema. A small but very wide or very deep document could still reach `schema.parse`.

**After:** after `JSON.parse`, the parser walks the value and rejects it with `Request body is too complex.` above 5,000 nodes or `Request body is nested too deeply.` above 12 levels. The walk stops at the first violation, so the rejection is cheap. The byte cap stays at 100 KB.

**Rationale:** the advisory's only precondition — an unbounded array reaching a schema with no size limit — is removed twice: by the existing `.max()` on every array schema, and by the new node budget, which is independent of the schema.

**Compatibility:** valid bodies of the existing routes are far below both limits (the largest is a product with 10 variants and 6 images). The error is the existing `validation_error` code with HTTP 422, so clients handle it with the same branch they already use.

**Dependency status:** `zod` stays at 3.25.76. Zod 4.6.6 is the patched release; migrating is a separate change because Zod 4 changes error shape, and all 50 routes and the test suite would need re-review. This is recorded as residual risk.

## 2. Health endpoint information disclosure

**Files:** `web/src/app/api/v1/health/route.ts`, `web/src/app/api/v1/admin/diagnostics/route.ts`

**Before:** anonymous `GET /api/v1/health` returned `{status, database, latencyMs, time}`.

**After:** it returns `{ "status": "ok" }` on success or `{ "status": "unavailable" }` with HTTP 503 on failure. The operational detail moved to the new `GET /api/v1/admin/diagnostics`, guarded by `requireAdminCapability(request, "settings")`, which is Super Admin only. That endpoint returns database state, latency, server time and presence flags for the payment mode, webhook secret, `MONGODB_URI`, Resend key and sender mailbox. It returns no value and no connection string.

**Rationale:** a probe must answer "is it up" and no more. The existing monitoring contract (`200` vs `503`, `status`) is preserved, so a monitor that reads `status` keeps working.

**Compatibility:** the removed fields were not documented as part of the mobile contract; the mobile client does not call the health route.

## 3. Content Security Policy and headers

**Files:** `web/next.config.ts`

**Before:** `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and `Strict-Transport-Security` were set. There was no CSP.

**After:** every response carries two CSP headers:

- `Content-Security-Policy` (enforced, narrow): `object-src 'none'; base-uri 'self'; form-action 'self'` and `frame-ancestors 'self'` on real deployments.
- `Content-Security-Policy-Report-Only` (full): `default-src 'self'`, `script-src 'self' 'unsafe-inline' https://checkout.razorpay.com`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob: https:`, `font-src 'self' data:`, `connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com`, `frame-src https://api.razorpay.com https://checkout.razorpay.com`, plus `worker-src`, `manifest-src` and `media-src`.

The preview host is served inside another origin's iframe, so `frame-ancestors` and `X-Frame-Options` are omitted when `PREVIEW_HOST` is set — the same rule the existing frame header used.

**Rationale:** the enforced half is safe on every page because it contains no fetch, script or style directive. The script directive is Report-Only until a real checkout run shows what Razorpay needs. `unsafe-inline` in the report-only `script-src` reflects Next.js's inline bootstrap; the next step replaces it with a nonce.

**Compatibility:** Report-Only breaks nothing. The enforced directives do not affect Next.js, the fonts or Razorpay.

## 4. Regression tests

**File:** `web/src/lib/security.test.ts`

New tests, all against a real MongoDB replica set and the real route handlers:

- Public health returns exactly `{status:"ok"}`.
- Diagnostics: 401 anonymous, 403 customer and 403 product manager, 200 Super Admin, and the body contains no URI or key pattern.
- Authorization: 401 without a session; 403 for every role/capability/need the matrix withholds (looped over the full matrix); Super Admin passes the same guard.
- Expired session and revoked session each return 401.
- Body limits: over 100 KB rejected; malformed JSON returns the controlled 422; deep nesting rejected; a 2,000-element invalid array rejected before Zod.
- Sign-in rate limit returns 429 once the per-account window is full.

## 5. Documentation

- `SECURITY_AUDIT.md`, `SECURITY_FIXES.md`, `SECURITY_TEST_RESULTS.md`, `SECURITY_DEPLOYMENT_CHECKLIST.md` added.
- `SECURITY_FINDINGS.md` points to the new audit and no longer describes the earlier storage layer.
