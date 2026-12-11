# Architecture — source of truth

Last verified: 11 December 2026, from the executable source, not from older design notes.

Several documents in this repository still describe D1, Turso, libSQL or an Express server. Those
notes are out of date. The application in `web/` is the only running system, and this file describes
what it actually does.

## Runtime

| Layer | What runs today | Evidence |
| --- | --- | --- |
| Framework | Next.js 16.4.6 App Router, React 19.2, TypeScript 5.9 | `web/package.json` |
| Styling | Tailwind CSS 4 with design tokens in `web/src/app/globals.css` | `@theme` block |
| Data | MongoDB 7 driver (`mongodb@^7.9.1`), one shared database | `web/src/lib/db.ts` |
| Payments | Razorpay (orders, checkout, HMAC verification, webhooks) | `web/src/lib/payments/`, `web/src/app/api/v1/payments/` |
| Email | Resend or Brevo over HTTPS, chosen by environment | `web/src/lib/services/email.ts` |
| Hosting | Vercel, project root `web/`, production domain `https://www.emberandwick.cv` | `DEPLOYMENT.md`, live site |
| Mobile | Expo/React Native client in `mobile/`, same `/api/v1` contract | `mobile/` |

An OpenNext/Cloudflare build script still exists (`npm run cf:build`), but it is not the production
path. Do not treat it as one without a deployment that proves it.

## Data model

MongoDB is the only store. There is no SQL layer, no D1 binding and no Turso client in the running
code. Collections are declared in `web/src/lib/documents.ts` and exposed through the typed `Store`
in `web/src/lib/db.ts`:

`users`, `sessions`, `addresses`, `categories`, `products`, `product_variants`, `product_images`,
`carts`, `cart_items`, `wishlist_items`, `coupons`, `coupon_redemptions`, `orders`, `order_items`,
`order_status_history`, `payments`, `refunds`, `claims`, `reviews`, `inventory_movements`,
`production_batches`, `shipments`, `settings`, `audit_log`, `notifications`, `device_tokens`,
`contact_messages`, `pages`, `faqs`, `banners`, `campaigns`, `login_challenges`,
`password_reset_challenges`, `signup_otp_challenges`, `rate_limits`, `webhook_events`,
`idempotency_keys`, `staff_grants`.

Rules that the code relies on:

- Money is integer paise. Formatting lives in `web/src/lib/money.ts`.
- Timestamps are ISO-8601 strings, so they sort lexicographically.
- Ids are application-generated strings in `_id` (for example `prd_…`, `ord_…`).
- Multi-document invariants (stock, orders, payments, refunds) use MongoDB transactions, so the
  database must be a replica set. Atlas always is; local development must start one.

### Configuration

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Connection string. Required in production; defaults to `mongodb://127.0.0.1:27017/emberandwick` outside production. |
| `MONGODB_DB` | Optional database name override. |
| `BOOTSTRAP_DB=1` | Seeds the catalogue once on an empty database. Idempotent. |
| `NEXT_PUBLIC_APP_URL` | Canonical origin for metadata, sitemap and links. Defaults to `https://www.emberandwick.cv`. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Payment provider. |
| `EMAIL_PROVIDER`, `RESEND_API_KEY` / `BREVO_API_KEY`, `OTP_FROM_EMAIL` | Transactional email and sign-up codes. |
| `SEED_DEMO_ACCOUNTS` | Development-only demo users. Must stay off in production. |

Indexes are created by `web/src/lib/bootstrap.ts` on first connection and versioned by the
`settings.indexes_version` marker.

## Application surfaces

- `/` storefront, `/shop`, `/products/[slug]`, `/cart`, `/checkout`, `/pay/[number]`, `/account/*`
- `/experience` — the separate cinematic landing page (see `EXPERIENCE_LANDING_PAGE.md`)
- `/admin/login` — staff-only sign-in, outside the panel guard
- `/admin/(panel)/*` — staff dashboard. URLs are unchanged; the route group only keeps the login
  page outside the guard.
- `/api/v1/*` — the shared JSON API used by the web app and the mobile client
- `/api/v1/health` — deployment health probe

## Authentication and authorisation

- Two session cookies: `ew_session` for customers and `ew_admin_session` for staff. Sessions store a
  `scope`; sessions created before scopes existed count as customer sessions.
- Mobile clients use bearer tokens against the same session records.
- Staff sign-in is separate: `/admin/login` refuses customer accounts, and `/login` refuses staff.
  Every staff account must complete a TOTP challenge; first sign-in enrols the authenticator and
  shows recovery codes once.
- Roles and capabilities are defined in `web/src/lib/permissions.ts` and enforced on the server with
  `requireCapability`. The UI hides actions; the API is the authority.
- Password hashing and verification live in `web/src/lib/password.ts`; behaviour is covered by
  `web/src/lib/password.test.ts`.

## Payments

Order creation, signature verification and webhook settlement are in
`web/src/lib/payments/razorpay.ts` and `web/src/app/api/v1/payments/`. Amounts are always recomputed
on the server from the cart and catalogue. Webhook events are deduplicated in `webhook_events`.
Live Razorpay has not been exercised with real credentials; see `KNOWN_ISSUES.md`.

## Verification commands

```bash
cd web
npm ci --no-audit --no-fund
npx tsc --noEmit
npx vitest run
npm run build
```

`npm run build` is the gate for route and type correctness. A build does not prove that a page
renders with data; run the app against a seeded MongoDB for that.
