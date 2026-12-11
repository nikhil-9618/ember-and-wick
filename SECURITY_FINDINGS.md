# Security Audit

> **Superseded for the current stack.** This review was written when the data layer was D1/SQL and
the host was Cloudflare. The store now runs on Next.js 16, MongoDB Atlas and Vercel. The current,
source-backed review is `SECURITY_AUDIT.md` (10 December 2026); where this file says D1, SQL,
`rate_limits` on D1 or Cloudflare Workers, read MongoDB and Vercel. The authentication,
authorization, payment and input-handling claims below were re-checked and still hold.

Scope: `web/` (storefront, admin, API) and `mobile/`. Reviewed 22 November 2026.

## Authentication

- Passwords are hashed with **PBKDF2-SHA256, 100,000 iterations** (the highest count Cloudflare
  Workers accepts), 16-byte random salt, stored as
  `pbkdf2$sha256$<iterations>$<salt>$<hash>`. No plaintext or reversible storage anywhere.
- Unknown-email and wrong-password responses are identical, so the login endpoint is not a user
  enumeration oracle. Registration necessarily reveals that an email exists.
- Sessions are **32 random bytes, hex-encoded**, sent to the client, and stored **SHA-256 hashed** in
  `sessions`. A database leak does not yield usable tokens.
- Web clients receive an **HttpOnly, SameSite=Lax** cookie; mobile uses an `Authorization: Bearer`
  header stored in **Expo SecureStore**. Tokens are never written to `localStorage`.
- Logout revokes the session server-side; the test suite confirms a revoked token stops working.
- Password change requires the current password.

## Authorization

- Every admin route calls `requireAdmin`, which re-reads the role from the database rather than
  trusting a claim in the token. The integration suite asserts a customer token is rejected on all
  admin endpoints.
- Order, address, wishlist and cart queries are scoped by `user_id` from the session, never from a
  client-supplied id. Fetching another customer's order returns 404, not 403, to avoid confirming
  existence.
- Payment confirmation requires the order to belong to the caller and the signature to verify.

## Payments

- Order amounts are computed server-side; the checkout request carries no prices.
- Razorpay order creation happens on the server with the key secret. Only `key_id` reaches the
  browser (Razorpay requires it to open the modal).
- `payment_id|order_id` signatures are verified with HMAC-SHA256 and a constant-time comparison.
- Webhooks are verified against `RAZORPAY_WEBHOOK_SECRET`, with `crypto.subtle.timingSafeEqual`-style
  comparison after length checks, and are idempotent via a unique `webhook_events` row. An unsigned
  or mis-signed webhook is rejected (covered by tests).
- Replay protection: the provider event id is the primary key, so duplicates are ignored.
- `PAYMENT_PROVIDER=test` is refused when `NODE_ENV=production`, which blocks the fake-success path in
  production. The test-confirm endpoint exists only in that mode.
- Failed payments leave stock reserved and can be retried; only cancellation releases stock and
  coupon usage, and only once (guarded by order status).

## Input handling, injection, XSS

- All mutating endpoints validate bodies with **zod** schemas; unknown fields are stripped.
- Every D1 query uses **bound parameters**. No string concatenation of user input into SQL. (The
  bootstrap seeder builds DDL/DML constants from a bundled JSON file, not from request data.)
- React escapes rendered text; there is no `dangerouslySetInnerHTML` in the codebase. Product copy is
  rendered as plain text with paragraphs.
- Request bodies are size-limited and JSON-parsed defensively; empty bodies are rejected explicitly
  rather than silently accepted.

## CSRF, CORS, headers

- State-changing endpoints call `assertSameOrigin`, which compares the `Origin` header to the app
  origin, so cookie-authenticated cross-site form posts are rejected.
- The API is same-origin only; there is no permissive `Access-Control-Allow-Origin`. Mobile uses
  bearer tokens and is unaffected.
- Cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` in production.

## Rate limiting and abuse

- `/api/v1/auth/login`, `/register`, `/contact` and payment endpoints are rate limited per IP via a
  D1-backed counter (`rate_limits`), so limits survive isolate restarts.
- Cart quantity and coupon usage are constrained by the database as well as validation.

## Data exposure and logging

- No password, token, secret or full payment payload is logged. The error helper logs a message and
  an error class, not request bodies.
- Error responses return a stable code and a human message; stack traces are never sent to clients.
- `lib/config.ts` returns payment secrets only to server-side callers; no secret is imported by a
  client component. `RAZORPAY_KEY_SECRET` has no `NEXT_PUBLIC_` counterpart.
- Environment files are gitignored; `.secrets/` is gitignored; only `.env.example` is committed.

## Infrastructure

- Secrets are stored as Worker secrets in the Sites panel, injected at runtime.
- D1 enforces referential integrity and check constraints, so a bug cannot persist negative stock.
- The health endpoint exposes only status and version, no environment detail.

## Residual risks

| Risk | Severity | Mitigation / next step |
| --- | --- | --- |
| Live Razorpay path never executed | High | Rehearse with real keys and a real webhook before launch |
| Push tokens stored but delivery unconfigured | Low | Configure Expo/FCM/APNs; rotate credentials if exposed |
| Preview bootstrap can create a schema on any DB where `BOOTSTRAP_DB=1` is set | Low | Flag is off by default and only idempotent DDL/catalogue data is written; do not enable it on production |
| No WAF/bot protection in front of the API | Low | Cloudflare provides baseline DDoS protection; add rate-limit rules if abused |
| Admin UI has no 2FA | Closed (opt-in) | Staff can turn on a TOTP authenticator on `/admin/settings`; sign-in then needs the 6-digit code or a single-use recovery code, and a change to the factor ends the other sessions. It is not enforced, so a staff member can still leave it off — enforce it before scaling the team |

## Verdict

The application layer is sound for a controlled launch: no known critical or high-severity issues
remain open in the code. The single high-risk item is operational — the live payment integration has
not been exercised with real credentials.

## External scanner findings — 11 December 2026

Two external scans were run against the live domain (`https://www.emberandwick.cv/`): an API scan
(6 findings) and a light website scan (4 low, 2 info). Status of each in this repository:

| Finding | Status in code | Notes |
| --- | --- | --- |
| Content-Security-Policy header not set | Fixed in `web/next.config.ts` | An enforced policy (`object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'self'`) is sent on every response, plus the full policy as `Content-Security-Policy-Report-Only`. Enforcing `script-src` needs a nonce and a live Razorpay rehearsal, which is still open. |
| Strict-Transport-Security header not set | Fixed in `web/next.config.ts` | `max-age=63072000; includeSubDomains; preload` on every response, and repeated on `/_next/static`, `/_next/image`, `/robots.txt` and `/sitemap.xml`, which the platform otherwise serves without it. |
| X-Content-Type-Options not set | Fixed in `web/next.config.ts` | `nosniff` on every response. |
| Referrer-Policy not set | Fixed in `web/next.config.ts` | `strict-origin-when-cross-origin`. |
| Cross-domain misconfiguration (`Access-Control-Allow-Origin: *`) | Mitigated in `web/next.config.ts` | The wildcard on static files, images, `robots.txt` and `sitemap.xml` is replaced with the canonical origin and `Cross-Origin-Resource-Policy: same-origin`. The platform may also add its own wildcard; after a deploy, confirm with a header check that only one value is sent. |
| `security.txt` missing | Fixed | `web/public/.well-known/security.txt`. |
| TCP timestamps information disclosure | Not fixable in this repository | Set by the Vercel front end and the client's TCP stack, not by application code. The information exposed is uptime only, rated Low (2.6). |
| Open ports 80 and 443 | Expected | Both are required for HTTP→HTTPS redirect and HTTPS. No other ports were found open. |
| Server software and technology found | Partly mitigated | `poweredByHeader: false` already removes `X-Powered-By`. The framework version is still visible in static asset paths and is not worth breaking caching over. |

These headers exist in this branch. The live domain serves an older build, so a new scan will keep
reporting them until this branch is deployed.

## Staff accounts and email confirmation

Staff and customers are separate worlds:

- Customers sign in at `/login` and land on `/account`. The cookie is `ew_session`.
- Staff sign in at `/admin/login`, must pass an authenticator challenge, and land on `/admin`. The
  cookie is `ew_admin_session`. `loginWithPassword` refuses a staff account on the customer route and
  a customer account on the staff route with the same generic message.
- Staff accounts are created only from `/admin/staff` by someone who already has `staff:manage`.
  Creating a Super Admin needs a second Super Admin to approve it.
- A new staff account starts with `email_verified_at: null` and a one-time invitation token (stored as
  a SHA-256 hash, valid seven days). The person opens `/admin/verify?token=…` to confirm the address.
  Sign-in is refused until then. If the mail provider is not configured, the creating admin sees the
  link and passes it on through a trusted channel.
- Existing accounts that were created before this change keep their verified state.
