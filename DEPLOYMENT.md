# Deployment

## Environments

| Environment | URL | State |
| --- | --- | --- |
| Vercel production | https://ember-and-wick.vercel.app | Deployed from `main` (root directory `web`). App shell serves; **waiting on `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`** before pages can read data |
| Preview (Cloudflare demo) | https://ember-amp-wick-bw6y8l-preview.freebuff.site | Older build, Workers + D1, still has the removed demo payment switch. Do not treat as current |

Vercel project `ember-and-wick` (`prj_6yAVP5eB41YkYiFh2AS1rpEx5HwR`). Environment already set for production and
preview: `NEXT_PUBLIC_APP_URL`, `APP_ORIGIN`, `OTP_FROM_EMAIL=noreply@emberandwick.com`, `EMAIL_FROM_NAME`,
`EMAIL_REPLY_TO=hello@emberandwick.com`, `BOOTSTRAP_DB=1`. Still missing: the database pair, a mail provider key,
and the Razorpay keys.

Deployments are made with the Sites tooling (`sites_prepare_next` → `sites_deploy`), which builds the
Next app with OpenNext and uploads the Worker plus static assets. The Worker serves `/api/v1/*` first
and falls back to `env.ASSETS` for static files.

## 0. Web on Vercel (libSQL / Turso)

The data layer speaks plain SQLite and resolves its engine at runtime (`web/src/lib/db.ts`):

| Runtime | Engine | How it is selected |
| --- | --- | --- |
| Cloudflare Workers | D1 binding `DB` | Only when the Workers runtime is detected |
| Vercel / Node | libSQL over HTTPS (Turso) | `TURSO_DATABASE_URL` (+ `TURSO_AUTH_TOKEN`) |
| `next dev` | libSQL file at `web/.data/ember-wick.db` | Automatic outside production |

Every query, transaction (`batch`) and migration is unchanged between the three, so the behaviour
verified locally is the behaviour on Vercel.

```bash
cd web
npm ci
npm run build          # Vercel runs this automatically (root directory: web)
```

Vercel project settings: framework **Next.js**, root directory **web**, install `npm ci`.

### Required Vercel environment variables

| Name | Value |
| --- | --- |
| `TURSO_DATABASE_URL` | `libsql://<database>-<org>.turso.io` |
| `TURSO_AUTH_TOKEN` | database token from the Turso dashboard |
| `BOOTSTRAP_DB` | `1` for the first deploy: applies the bundled migrations and seeds the catalogue, then can be removed |
| `NEXT_PUBLIC_APP_URL` | the deployment URL (e.g. `https://ember-and-wick.vercel.app`) — inlined at build time, so set it before building |
| `APP_ORIGIN` | the same URL |
| `OTP_FROM_EMAIL` | `noreply@emberandwick.com` (a domain authenticated with Brevo or Resend) |
| `EMAIL_FROM_NAME` | `Ember & Wick` |
| `EMAIL_REPLY_TO` | `hello@emberandwick.com` |
| `BREVO_API_KEY` or `RESEND_API_KEY` | provider key; without it sign-up returns `503 email_not_configured` |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | live or test keys; while they are missing checkout is paused with an explicit message instead of taking a fake payment |

`PAYMENT_PROVIDER=test` is refused when `NODE_ENV=production`, so a Vercel deployment can never
simulate a paid order.

Creating the database (free tier): `npm i -g turso && turso auth signup && turso db create ember-and-wick`,
then `turso db show ember-and-wick --url` and `turso db tokens create ember-and-wick`.

## 1. Web (Cloudflare Workers)

Prerequisites: Node 22+, a Sites project with a D1 database bound as `DB`.

Local development no longer needs Wrangler: `npm run dev` uses the libSQL file database above.
`npm run db:migrate:local` (Wrangler) is only needed when you want to inspect the D1 copy.

```bash
cd web
npm ci
node scripts/gen-schema.mjs        # bundle migrations for the runtime bootstrap
# build + bundle (perform automatically by the deployment tool)
npx next build
```

Deployment produces `web/freebuff-sites-build/manifest.json`; the platform deploys that manifest. The
generated `web/freebuff.wrangler.jsonc` supplies local bindings for `next dev` and the bundle config
for Wrangler.

### Environment variables

Set these in the Sites panel (Preview and Production separately), never in the repository:

| Name | Required | Purpose |
| --- | --- | --- |
| `RAZORPAY_KEY_ID` | yes (live) | Razorpay key id; also used by the browser modal |
| `RAZORPAY_KEY_SECRET` | yes (live) | Server-side signing; never exposed |
| `RAZORPAY_WEBHOOK_SECRET` | yes | Webhook HMAC verification |
| `PAYMENT_PROVIDER` | no | `test` for the automated suite only. It is accepted only with `ALLOW_TEST_PAYMENTS=1` and `NODE_ENV=development`; anything else is refused, and the public health check no longer reports the mode |
| `ALLOW_TEST_PAYMENTS` | no | `1` is required for `PAYMENT_PROVIDER=test`. Unset means the test route does not exist |
| `SEED_DEMO_ACCOUNTS` | demo only | `1` creates demo accounts only when the three `DEMO_*_PASSWORD` variables are also set; it never runs in production |
| `TRUSTED_PROXY` | no | `cloudflare` makes `clientIp` trust `cf-connecting-ip`; otherwise only the platform-appended `x-forwarded-for` hop is used |
| `RESEND_API_KEY` or `BREVO_API_KEY` | yes | Free-tier email delivery for sign-up verification codes; without one, sign-up returns 503 |
| `OTP_FROM_EMAIL` | yes | Sender address **on the store's own domain**, e.g. `no-reply@emberandwick.com`, authenticated with the provider. Personal mailboxes (gmail/outlook/yahoo and friends) are rejected at runtime with `503 email_not_configured` |
| `EMAIL_FROM_NAME` | no | Display name on the envelope, defaults to `Ember & Wick` |
| `EMAIL_REPLY_TO` | no | Reply-To address, e.g. `hello@emberandwick.com` |
| `BOOTSTRAP_DB` | first deploy only | `1` applies migrations + catalogue to an empty database |
| `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` | first deploy only | Creates the first admin when bootstrapping |
| `NEXT_PUBLIC_APP_URL` / `APP_ORIGIN` | yes | Canonical URLs, sitemap, absolute links (build/runtime) |

`NEXT_PUBLIC_APP_URL` is inlined at build time, so set it before building for a real domain.

### Email troubleshooting

`/admin/settings` (Super Admin) shows one line on the cause of the last rejected send and one line
with the fix: the setting to change, or the DNS records to add at the DNS host. The provider's raw
response is kept in a collapsed "Provider detail" block under those lines. A customer never sees
that text: sign-up and password reset return a plain message that says to retry or contact support.

### Database

Migrations live in `web/migrations/` and are applied either:

- **Hosted bootstrap (no shell needed):** set `BOOTSTRAP_DB=1`, apply the migrations' bundled form on
  the first request, then unset it. Idempotent; records `schema_version` in `settings` and refuses to
  run again.
- **Wrangler (preferred for production):**

```bash
cd web
npx wrangler d1 execute DB --remote --config freebuff.wrangler.jsonc --file=migrations/0001_init.sql
npx wrangler d1 execute DB --remote --config freebuff.wrangler.jsonc --file=migrations/0002_device_tokens.sql
```

The preview database was bootstrapped this way and contains the six catalogue products, four
categories and two coupons. On the public demo deployment it also holds the demo accounts below.

### Demo deployment (preview)

Sign-in is password only. A new account must confirm its email address with a six-digit code before
it can sign in; the code is delivered by Resend or Brevo as `OTP_FROM_EMAIL`, which must be an
address on the store's own domain. There is no on-screen code fallback and no personal-mailbox
sender. Payments have no simulated path outside `test` mode: an order is marked paid only by a
verified Razorpay capture, so without live keys checkout pauses with a clear message instead of
pretending to charge.

There are no published demo credentials. A local or preview database can create the demo accounts
only when `SEED_DEMO_ACCOUNTS=1` is set together with your own `DEMO_ADMIN_PASSWORD`,
`DEMO_MANAGER_PASSWORD` and `DEMO_CUSTOMER_PASSWORD`; the source contains no fallback password,
and a production runtime refuses to create them. `node scripts/purge-demo-accounts.mjs` deletes the
three accounts and their sessions. The live store currently still has demo accounts created by an
older build: purge them there once you have the database URI, and rotate any password that was
published before this change.

### Going live

1. Add live `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`, and unset
   `PAYMENT_PROVIDER` and `SEED_DEMO_ACCOUNTS`.
2. Authenticate the store domain with the email provider (Brevo → Senders → Domains, which publishes
   the DKIM/SPF records), then set `BREVO_API_KEY` and `OTP_FROM_EMAIL=no-reply@<store-domain>`.
   Without a domain sender, sign-up is refused with a clear message.
3. Delete the demo users (`node scripts/purge-demo-accounts.mjs`) and rotate
   `BOOTSTRAP_ADMIN_PASSWORD`.
4. Point the Razorpay webhook at `https://<domain>/api/v1/payments/webhook`.

### Verification after deploy

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://<origin>/                     # 200
curl -s https://<origin>/api/v1/products | head -c 200                          # JSON catalogue
curl -s -o /dev/null -w '%{http_code}\n' https://<origin>/api/v1/health         # 200
```

## 2. Domain and HTTPS

Add the custom domain in the Sites panel, then set `NEXT_PUBLIC_APP_URL` and `APP_ORIGIN` to it and
rebuild. HTTPS is provisioned automatically. Point the Razorpay webhook at
`https://<domain>/api/v1/payments/webhook` and subscribe to `payment.captured` and `payment.failed`.

## 3. Mobile (Expo / EAS)

```bash
cd mobile
npm install
cp .env.example .env               # EXPO_PUBLIC_API_URL=https://<production domain>
npx eas build --profile preview --platform android
npx eas build --profile production --platform all
```

Requirements not available in this environment: an Expo account with EAS access, Android/iOS
toolchains, and push credentials. `app.json` already declares the icon, splash, scheme and
notification plugin.

Before a store submission:

1. Set `EXPO_PUBLIC_API_URL` to the production origin (no localhost).
2. Replace `extra.eas.projectId` with the real project id so push tokens can reach Expo.
3. Upload FCM (`google-services.json`) and APNs credentials for delivery.
4. Confirm the consent/support URLs and privacy policy links point at the live site.

## 4. Operations

| Concern | Approach |
| --- | --- |
| Health check | `GET /api/v1/health` returns status and version; monitor it externally |
| Logs | Worker logs via the Sites panel; application errors are logged without secrets |
| Backups | Schedule `wrangler d1 export` (or the Sites snapshot) before each production deploy |
| Rollback | Re-publish the previous deployment; schema changes are additive |
| Migrations | Add a numbered file in `web/migrations/`, run `node scripts/gen-schema.mjs`, apply with Wrangler |

## 5. Local development notes

- `next dev` reads bindings from `web/freebuff.wrangler.jsonc` (via `initOpenNextCloudflareForDev`).
  If you change bindings, restart the dev server.
- After a production build, delete `.next` before starting `next dev`, otherwise the dev server can
  fail with a missing `required-server-files.json`.
- Never commit `.env.local`, `.secrets/` or `*.wrangler` credentials.
