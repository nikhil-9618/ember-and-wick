# Security Test Results — Ember & Wick

Run on 10 December 2026 in the project workspace (`web/`) on branch `security/hardening`,
Node from `npm ci` against `web/package-lock.json`.

> **Latest run: 12 December 2026.** Sections 1 to 8 record the earlier run and stay as
> history. The current results are in section 9.

## 1. Summary

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | Pass (exit 0) |
| Unit and integration tests | `npx vitest run` | Pass — 17 files, 159 tests |
| Production build | `npx next build` | Pass (exit 0) |
| Dependency audit | `npm audit --omit=dev` | 1 high — `zod <4.6.6`, no non-breaking fix |
| Header probe (local production server) | `curl -D - http://127.0.0.1:3111/api/v1/health` | Pass — headers present, body minimal |

## 2. New security tests (`web/src/lib/security.test.ts`)

All 15 tests run against a real single-node MongoDB replica set through the production
`getDb`, session lookup, authorization guard and body parser.

| Test | Expected | Result |
| --- | --- | --- |
| Public health endpoint | `{status:"ok"}`, HTTP 200 | Pass |
| Diagnostics, no session | 401 | Pass |
| Diagnostics, customer | 403 | Pass |
| Diagnostics, product manager | 403 | Pass |
| Diagnostics, Super Admin | 200, no URI/key in body | Pass |
| Authorization guard, no session | 401 | Pass |
| Full role matrix sweep (every role × 20 capabilities × 3 needs) | 403 wherever the matrix withholds the need | Pass |
| Super Admin through the same guard | Allowed | Pass |
| Expired session | 401 | Pass |
| Revoked session | 401 | Pass |
| Body over 100 KB | Rejected (422) | Pass |
| Malformed JSON | Controlled `validation_error` (422) | Pass |
| JSON nested more than 12 levels | Rejected before schema | Pass |
| 3,000-element invalid array | Rejected before Zod builds an issue per element | Pass |
| Valid body | Accepted | Pass |
| Sign-in past the per-account window | 429 | Pass |

## 2a. Staff sign-in change (10 December 2026)

Run again after the separate staff sign-in change, on branch `security/hardening`:

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | Pass (exit 0) |
| Targeted suite | `npx vitest run src/lib/totp-login.test.ts src/lib/security.test.ts` | Pass — 2 files, 27 tests |
| Production build | `npm run build` | Pass (exit 0) |
| Route manifest | `app-paths-manifest.json` | `/admin/(panel)/…` and `/admin/login/page` present; API routes `/api/v1/auth/admin/login` and `/api/v1/auth/admin/login/totp` present |
| Staff page render | `curl http://127.0.0.1:3000/admin/login` | HTTP 200, the page contains “Staff sign-in” and the staff-only notice |

New tests in `src/lib/totp-login.test.ts`:

| Test | Expected | Result |
| --- | --- | --- |
| Staff with an authenticator signs in with scope `admin` | Challenge first, session scope `admin` after the code | Pass |
| Staff with no authenticator signs in with scope `admin` | Enrolment challenge, no session until the code; 8 recovery codes; authenticator on | Pass |
| Staff password at the customer sign-in | 403 `use_admin_login`, no session | Pass |
| Customer password at the staff sign-in | 401, no session | Pass |

Not run this session: the full 17-file suite, the dependency audit and the live deployment probe.
The full suite and audit results in sections 1–3 are from the earlier run of the same branch.
The panel UI was rendered but not exercised end-to-end against a real database in this workspace.

## 3. Existing suite

The pre-existing 144 tests still pass, including the payment webhook HMAC, replay and
idempotency tests, the TOTP flow, the email failure classification and the redirect guard.
No test was skipped, weakened or deleted.

## 4. Live header check (local production build)

`next start` was run locally without `MONGODB_URI`, so the probe correctly reported the
database as unavailable. The response was:

```
HTTP/1.1 503 Service Unavailable
Content-Security-Policy: object-src 'none'; base-uri 'self'; form-action 'self'
Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self' 'unsafe-inline'
  https://checkout.razorpay.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:;
  font-src 'self' data:; connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com;
  frame-src https://api.razorpay.com https://checkout.razorpay.com; worker-src 'self' blob:;
  manifest-src 'self'; media-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload

{"status":"unavailable"}
```

No `X-Frame-Options` line is present on this run because the workspace sets `PREVIEW_HOST`,
which is the documented preview rule. A real deployment gets `frame-ancestors 'self'` and
`X-Frame-Options: SAMEORIGIN`.

## 5. Dependency audit

```
zod  <4.6.6
Severity: high
Zod can exhaust memory while validating oversized constrained collections
- https://github.com/advisories/GHSA-mrhx-c7xc-m3w5
fix available via `npm audit fix --force`  (will install zod@4.6.7, a breaking change)
1 high severity vulnerability
```

Not fixed in this branch by design: Zod 4 changes error and type semantics across all 50
routes. Reachability in this application is blocked by the 100 KB body cap, the explicit
`.max()` on every array schema and the new node/depth budget. See `SECURITY_AUDIT.md` F-1.

## 6. Failed tests

None.

## 7. Unverified areas

| Area | Why it was not tested |
| --- | --- |
| Razorpay checkout under the Report-Only CSP | No test-mode keys in this environment and no browser session; a real checkout must be run before enforcing `script-src` |
| Vercel production headers and environment variables | The Vercel integration returns 403 for every call from this environment |
| Mobile app sign-in and API compatibility | The Expo client was not built or run |
| MongoDB Atlas network access and least-privilege user | No access to the Atlas console |
| COVID/OS-level dependency scanning beyond `npm audit` | No other scanner installed |

## 8. Remaining risks (10 December run)

1. `zod` 3.25.76 is flagged by scanners until the Zod 4 migration is done. *(Closed — see section 9.)*
2. `script-src` is Report-Only; an inline-script injection would still run. *(Closed — see section 9.)*
3. The live payment path remains unexercised with real credentials.
4. Rate limiting is per IP/account and depends on `TRUSTED_PROXY` being set correctly.

## 9. Hardening follow-up — 12 December 2026

Branch `security/hardening`, workspace `web/`, MongoDB memory replica set for the suite.

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | Pass (exit 0), Zod 4.6.7 |
| Unit and integration tests | `npm test` | Pass — 17 files, 162 tests |
| Production build | `npm run build` | Pass (exit 0) |
| Web dependency audit | `npm audit --omit=dev` | `found 0 vulnerabilities` |
| Mobile dependency audit | `npm audit --omit=dev` | 23 findings (0 critical, 5 high), all in Expo build tooling; see section 10 |

What changed since the earlier run:

- **Zod 4.6.7** replaces 3.25.76. The depth and node limits in `readJson` stay.
- **Enforced CSP with a nonce** in `web/src/middleware.ts`; the Report-Only header is gone and
  the three JSON-LD blocks carry the nonce.
- **Sliding-window rate limiting** replaces the fixed window, so a burst across a window
  boundary is counted once. The sign-in rate-limit test still returns 429.
- **Failed sign-in and wrong second-factor codes** now write `auth.login_failed` and
  `auth.second_factor_failed` audit rows.
- **Secrets rotation** procedure added to `SECURITY_DEPLOYMENT_CHECKLIST.md`.

Still unverified: live Razorpay capture, live email delivery, staff recovery, the mobile build
and the deployed headers.

## 10. Mobile dependency pass — 12 December 2026

| Step | Command | Result |
| --- | --- | --- |
| Install | `npm ci` | Blocked by a peer conflict: `react-dom` resolved to 19.3.1 against `react` 19.1.0 |
| Align SDK 54 | `expo install --fix` | Pass — `react-native` 0.81.4 → 0.81.5; `react-dom` 19.1.0 added |
| Audit fix | `npm audit fix` | Removed the critical `cross-spawn` item and `node-forge`; 27 → 25 |
| Safe override | `postcss` 8.5.23 in `package.json` | 25 → 23 |
| Type check | `npx tsc --noEmit` | Pass (exit 0) |
| Config load | `npx expo config --type public` | Pass (exit 0) |

Remaining: 18 moderate and 5 high, all transitive build tooling with no in-range fix on SDK 54.
The five high items are `tar` (needs 8), `image-size` (needs 2), `query-string` (needs 9),
`decode-uri-component` (needs 0.5) and the `expo-router` advisory; each needs a major upgrade
that only Expo SDK 58 offers. Re-run this pass after the SDK upgrade and a device build.

## 11. Expo SDK 58 upgrade — 12 December 2026

Branch `mobile/sdk-58`, workspace `mobile/`.

| Check | Command | Result |
| --- | --- | --- |
| Package alignment | `npx expo install expo@^58.0.0 --fix` | Pass — Expo 58.1.3, React Native 0.88.2, React 19.3.0, Expo Router 58.1.0 |
| Project checks | `npx expo-doctor` | Pass — 20 of 20 checks |
| Type check | `npx tsc --noEmit` | Pass (exit 0) after the Strict TypeScript API fixes |
| Export | `npx expo export` | Pass (exit 0) for iOS, Android and web with `EXPO_PUBLIC_API_URL` set |
| Dependency audit | `npm audit --omit=dev` | **3 moderate, 0 high, 0 critical** (was 23 with 5 high) |

The five high advisories are gone because SDK 58 ships `tar` 8, `image-size` 2,
`query-string` 9, `decode-uri-component` 0.5 and `expo-router` 58.1. The three remaining
moderate items are `expo`, `@expo/fingerprint` and `minimatch`; npm offers only a downgrade to
Expo 52, so they are left for the next SDK release.

Code changes needed by the upgrade: replace `StyleSheet.absoluteFillObject` in two screens,
pass `undefined` instead of `null` to `FlatList` header and footer props, import `BackHandler`
directly, remove the `newArchEnabled` and top-level `splash` fields the SDK 58 schema rejects,
add `react-native-web` for web export and drop the `postcss` override.

No native build or device run was done. Payment, push, deep links, secure storage, Android back,
iOS 27 layout, keyboard, offline banner and the full purchase journey still need a device test.
