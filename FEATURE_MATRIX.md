# Feature Matrix — Ember & Wick vs. the 50-Section Master Prompt

Audit date: 23 November 2026. Repository state: branch `freebuff/19d7b39d7883762c647077a0`,
8 commits including this audit pass, working tree clean.

This file answers one question per requirement: **is it built, and what is the evidence?** A row is
only marked `Existing` when there is a file, route, schema object or test that proves it. Nothing
here is marked complete because a page renders. Where the implementation exists but does not meet
the specification, the row is `Repair`, not `Existing`.

## Status legend

| Status | Meaning |
| --- | --- |
| `Existing` | Implemented, reachable, and exercised by an automated test or a real request during this build |
| `Repair` | Implemented in part; the stated requirement is not fully met, or the gap is a correctness/consistency risk |
| `New` | Not built at all |
| `Future` | Deliberately deferred beyond the launch scope; design notes only |
| `Out of scope` | A process instruction in the master prompt, not a software requirement |

## Scoreboard

| Status | Sections |
| --- | --- |
| `Existing` | **8** — 02, 04, 06, 20, 22, 23, 42, 45 |
| `Repair` | **33** |
| `New` | **7** — 10, 18, 28, 30, 32, 34, 36 |
| `Future` | **1** — 33 |
| `Out of scope` | **1** — 01 |

The storefront purchase journey (discover → cart → order → pay → track) is the strongest part of the
system and is tested end to end up to the payment-provider boundary. The **administration
platform** described by sections 03 and 07–39 is where the majority of `Repair` and `New` rows sit:
the app has a working admin *dashboard* with seven screens, not yet the 25-area operations
control centre the prompt specifies.

## Part A — requirement matrix

### Platform foundations (01–06)

| § | Requirement | Status | Evidence | Gap / owner decision |
| --- | --- | --- | --- | --- |
| 01 | Master brief: audit, implement, test, deploy | Out of scope | Process instruction | Delivered as this audit set plus the existing implementation |
| 02 | Business outcomes: what sold, in stock, to ship, paid, needs attention | Existing | `web/src/lib/services/analytics.ts`, `/admin` dashboard | "To ship" and "needs attention" are derived views only; no fulfilment queue |
| 03 | Eight roles, resource-action permissions, deny-by-default, dual approval | Repair | `web/src/lib/permissions.ts` (20×7 matrix, `requireCapability`/`requireCapabilityPage`), `/admin/staff`; the `claims` row now has a real submit/decide workflow (`/admin/claims`, `web/src/lib/services/claims.ts`) | Shipped: role matrix, deny-by-default, staff management, claims submission and second-admin decision. Staff sign-in is email and password only by owner decision; the unused staff second-factor panel and `/api/v1/auth/totp` route were removed. Open: per-role 403 HTTP suite and per-role value limits |
| 04 | Launch-critical vs follow-on scope | Existing | Deferred list in Part C | Follow-on items are named, not silently omitted |
| 05 | Express + MongoDB + React/Vite admin, one shared API | Repair (documented deviation) | Next.js 16 App Router route handlers on Workers + D1; `PROJECT_AUDIT.md` | MongoDB/Express cannot run on the only available runtime. Deviation is documented, not accidental; owner must confirm |
| 06 | Read-only audit with eight named deliverables | Existing | `PROJECT_AUDIT.md`, `FEATURE_MATRIX.md`, `ROUTE_MAP.md`, `API_INVENTORY.md`, `DATA_MODEL_MAP.md`, `SECURITY_FINDINGS.md`, `BUG_REGISTER.md`, `RELEASE_PLAN.md` | — |

### Admin experience (07–08)

| § | Requirement | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 07 | 25-area sidebar (Overview, Catalogue, Operations, Sales, Customers, Growth, Content, Service, Business, Administration) with badges and per-page states | Repair | `web/src/app/admin/layout.tsx:6` — 8 links: Dashboard, Products, Orders, Customers, Coupons, Refunds, Reviews, Audit log | 17 specified areas have no page: Analytics, Variants, Inventory, Batches, Stock Movements, Returns, Payments, Shipments, Campaigns, Banners, Pages, FAQs, Support, Reports, Expenses, Staff & Roles, Store Settings. No badge counts, no breadcrumbs |
| 08 | Design tokens + reusable AppShell/DataTable/FilterBar/DateRangePicker/StatusBadge/ConfirmDialog/Drawer/ImageUploader/EmptyState/ErrorState/Skeleton/Toast/Pagination | Repair | Tailwind token set in `web/src/app/globals.css`; tables hand-rolled per page | No shared component library. Tables, filters and empty states are duplicated per page; no dialog, drawer, toast, skeleton or pagination component |

### Identity, access and accountability (09–10, 39)

| § | Requirement | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 09 | Secure admin auth: strong hashing, no public staff registration, reset tokens, session invalidation, MFA, sign-in event log | Repair | `web/src/lib/password.ts` (PBKDF2-SHA256, 100k — the Workers ceiling), `web/src/lib/auth.ts` (opaque token, SHA-256 at rest, HttpOnly+Secure+Samesite=Lax cookie, bearer for mobile), revoke on logout; asserted in `scripts/api-test.mjs` | PBKDF2 instead of Argon2id/bcrypt (Web Crypto constraint, documented). `/auth/register` is public and can create only `customer`. No password-reset flow, no MFA, no sign-in audit events, no session invalidation on password change |
| 10 | Staff management: invite, roles, deactivate, revoke sessions, last activity, permission matrix, 403 tests per role | New | None | Needs `staff`/`roles`/`permissions`/`role_permissions` tables, an authorization middleware, and one API test per role |
| 39 | Append-only audit log of sensitive actions with actor, entity, before/after, correlation id, filters | Repair | `admin_audit_log` (`0003_consistency.sql`), `auditStatement()` batched with the change it describes, `recordAudit()` for the rest (`web/src/lib/services/audit.ts`); written for order status/tracking/cancel, refund request/approve/complete/fail, product create/update/archive, variant price/stock/active changes, coupon create/activate, review moderation. Read via `GET /api/v1/admin/audit` (filters: `entityType`, `entityId`, `action`, `limit`) and `/admin/audit` | No `before/after` diff for every field (stored as a `detail_json` blob), no correlation/request id, no export, no retention policy |

### Catalogue and inventory (13–19)

| § | Requirement | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 13 | Product CRUD with SEO, ingredients, wax, wick, fragrance, care, safety, draft/published/archived, preview, slug redirects | Repair | `products` + `product_images` tables; `/admin/products`, `/admin/products/new`, `/admin/products/[id]`; `adminProductSchema` | Has wax/wick/burn/scent/price/status/featured/images. Missing SEO title/description, ingredient disclosure, care instructions, safety warnings, customer-view preview, slug-history redirect, per-field change history |
| 14 | Variants: unique SKU, paise integers, MRP, cost basis, dimensions, bulk edit with preview, price audit, immutable order snapshots | Repair | `product_variants` (UNIQUE sku, `CHECK price >= 0`), `order_items` snapshot columns, `PATCH /admin/variants/[id]` | No cost basis, no weight/dimension-driven shipping, no bulk edit, no before/after price audit. `compare_at_price` lives on the product, not the variant |
| 15 | Media: signed uploads, MIME/signature/size validation, ordering, alt text, primary image, orphan cleanup | Repair | `product_images(url, alt, position)`; up to 6 image URLs per product; ordering by array index | No upload endpoint or provider. Admins paste URLs, so server-side file validation and orphan cleanup do not exist. Provider choice is an owner decision |
| 16 | Categories with slug, description, image, order, active state, delete guard, collections | Repair | `categories` table, `GET /api/v1/categories`, storefront category pages | No admin category CRUD, no ordering UI, no delete guard, no collections model |
| 17 | Inventory: on_hand / reserved / available, controlled movements with reason+actor, reservation expiry, per-variant thresholds | Repair | `product_variants.stock` with `CHECK (stock >= 0)`, `low_stock_threshold`; every stock change now writes an `inventory_movements` row with a reason and actor | Single `stock` column: reserved stock is still indistinguishable from sold stock. No reservation expiry, no available-vs-on-hand split, no reconciliation report |
| 18 | Batch/lot traceability, quarantine, recall flags | New (deferred) | None | Owner decision: does the brand record production batches at launch? |
| 19 | Immutable stock movement ledger with filters, export, reconciliation | Repair | `inventory_movements` (`0003_consistency.sql`, `CHECK (delta <> 0)`, reason CHECK, reference + actor columns), written in the same D1 batch as every stock change (`web/src/lib/services/inventory.ts`); `GET /api/v1/admin/variants/[id]/movements` (admin only, 403 asserted in `scripts/api-test.mjs`) | No stock-movement admin screen, no filters by date/reason, no CSV export, no opening/closing balance reconciliation |

### Orders, payments and fulfilment (20–26)

| § | Requirement | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 20 | Validated order state machine, transition service, status history with actor+reason, derived customer status | Existing | `web/src/lib/orders.ts:14` transition table, `canTransition`, `nextStatuses`, `releasesInventory`; enforced in `PATCH /admin/orders/[number]`; unit tests in `orders.test.ts` | `order_status_history` (`0003_consistency.sql`) records from/to state, actor type (customer/admin/system/webhook), actor label, reason and time; written in the same batch as each transition (`web/src/lib/history.ts`) and surfaced as `statusHistory` on the order API and admin detail page. API suite asserts customer, admin and refund transitions with actor and reason. Gap: return states still belong to §25/§26. |
| 21 | Order list with server pagination, date/status/payment filters, sort; detail with payment attempts, event history, notes, invoice/packing slip | Repair | `/admin/orders`, `/admin/orders/[number]`, `GET /admin/orders` (`status`, `q`, `limit`), `OrderView` with items/refunds/payment | Status timeline and admin notes (used as the transition reason) are implemented. Gap: no pagination (hard `LIMIT 100`, max 200), no date or payment-status filter, no sort control, notes are read-only on the form, no invoice or packing slip |
| 22 | Server-recalculated totals, transparent breakdown, audited manual adjustments | Existing | `quoteCheckout`/`createOrder` in `web/src/lib/services/checkout.ts`; API suite asserts client prices are ignored; `orders` stores subtotal/discount/shipping/tax/total with a CHECK | Admin abandoned-cart visibility is deferred (see §33) |
| 23 | Provider integration: server-created orders, signature verification, signed webhooks, attempts modelled separately, idempotency, no credentials client-side | Existing (code) / Untested (live) | `web/src/lib/payments/razorpay.ts`, `payments` table, `webhook_events` UNIQUE, `idempotency_keys`; 59-assertion API suite covers signed webhook + replay | Live Razorpay never executed — no keys. `PAYMENT_PROVIDER=test` is refused when `NODE_ENV=production` |
| 24 | Reconciliation view, conflict flagging, delayed/out-of-order events, safe retry | Repair | Webhook dedupe by `(provider, event_id)`; failed attempts recorded with error code; `/orders/[number]/retry-payment` | No reconciliation screen or export, no conflict flag when provider and internal state disagree, no test for out-of-order or delayed delivery |
| 25 | Separate cancellation / return / refund-request / approval / execution; partial refunds; idempotency; threshold approval; return inspection | Repair | `refunds` table + `approved_by`/`approved_at`/`request_key`; refunds at or above `REFUND_APPROVAL_THRESHOLD_PAISE` (default ₹5,000) are created as `requested` and need a different admin's `POST /admin/refunds/[id]/approve` (`web/src/lib/refunds.ts`, server-enforced); request-key replay returns the original refund; approve is a conditional status claim so a double click cannot pay twice; `provider_refund_id` and `request_key` are UNIQUE; `/admin/refunds` shows the approval queue; API suite covers hold, self-approval 403, approval, duplicate 409 and full refund | No `returns` table, no item-level refunds, no attachment upload, no restock inspection decision. One approval level only |
| 26 | Shipments: carrier, tracking, events, packing slip, exception states | Repair | `orders.carrier`, `tracking_number`, `shipped_at`, `delivered_at`; admin PATCH writes them | No `shipments` table, no shipment events, no packing slip, no lost/damaged/RTO states, no courier adapter (none selected) |

### Customers, growth and content (27–34)

| § | Requirement | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 27 | Searchable customer directory, profile with addresses/orders/consent, masking by role, segmentation, suspend with reason | Repair | `/admin/customers` + `GET /admin/customers` with order count and spend | No customer detail page, no consent preferences, no suspend/deactivate, no segmentation rules, no role-based masking |
| 28 | Data minimization, access/correction/deletion workflows, export control and logging | New | Ownership scoping exists (`user_id` from session, 404 for other users) | No export, no deletion/anonymisation request workflow, no consent records, no export audit |
| 29 | Coupons: type, value, window, global + per-customer limits, eligibility, stacking, atomic redemption, audit | Repair | `coupons` table with `CHECK (used_count <= usage_limit)`, window/min/max fields; `POST /admin/coupons` caps percent at 90; eligibility enforced in `checkout.ts`; API test | Coupon create/activate/deactivate now write an `admin_audit_log` row. Gap: no per-customer redemption limit, no product/category eligibility, no documented stacking policy |
| 30 | CMS: hero, tiles, collections, featured products, brand story, FAQs, announcement bar with scheduling and versioning | New | None | Needs `content_blocks` (or typed tables) + admin screens + public API |
| 31 | Reviews with verified-purchase derivation, moderation reasons, abuse prevention | Repair | `reviews` table (`UNIQUE (product_id, user_id)`), `POST /admin/reviews`, `/admin/reviews`, public review submit | Moderation decisions are now in `admin_audit_log`. Gap: no order linkage, so a verified-purchase badge cannot be honestly derived; no reason codes, no report-abuse flow |
| 32 | Campaign workspace with consent, test-send, provider adapters, delivery metrics | New (deferred) | None | Provider undecided; consent model (§28) is a prerequisite |
| 33 | Abandoned cart segments and reminders | Future | `carts`/`cart_items` exist with `updated_at` | No segmentation, no consent, no attribution model — deliberately deferred |
| 34 | Support tickets: number, order link, priority, assignment, internal notes, attachments, SLA | New | Only `contact_messages` (`status new/read/archived`) | Needs `support_tickets` + `ticket_messages` tables, admin queue, and agent permission separate from refund rights |

### Communications, finance, settings (35–38)

| § | Requirement | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 35 | Admin alerts + customer notifications via adapters, idempotent, consent-aware, honest delivery status | Repair | `notifications` table, `notify()` in `web/src/lib/services/notify.ts`, `POST/DELETE /api/v1/devices`, in-app feed and mobile screen | In-app only. No email/SMS provider, no push delivery (no Expo projectId/FCM/APNs), no admin-role notifications, no delivery status or retry |
| 36 | Finance: revenue vs profit, cost of goods, expenses, settlement reconciliation, exports | New (deferred) | Paid revenue, refunds and 14-day series in `analytics.ts` | No cost basis, no expenses table, no settlement reconciliation. Reports must not be labelled profit — currently they are not |
| 37 | Configurable tax, immutable invoices with numbering, credit notes, legal declarations | Repair | Every order stores `tax` as an informational GST-inclusive breakdown (`0001_init.sql` comment + CHECK) | No invoice table or numbering, no credit notes, no legal/GST settings, no shipping-label declarations |
| 38 | Store settings: brand, contacts, address, currency, timezone, order numbering, shipping rules, feature flags, change history | Repair | `settings(key, value)` table exists and is unused | No settings API, no admin screen, no validation, no change history, no public/private split |

### API, data, quality and operations (40–50)

| § | Requirement | Status | Evidence | Gap |
| --- | --- | --- | --- | --- |
| 40 | Consistent `/api/v1` contracts, standard error shape, pagination, correlation id, OpenAPI | Repair | 37 route handlers, `apiRoute`/`errorResponse` in `web/src/lib/http.ts` (stable `code`/`message`/`details`, no stack traces), zod on every mutation, `API_INVENTORY.md`, `API_DOCUMENTATION.md` | No correlation id in responses or logs, no pagination envelope, no OpenAPI document, admin route groups from the prompt are largely absent |
| 41 | Normalised data model, unique constraints, compound indexes, TTL, documented migrations | Repair | `DATA_MODEL_MAP.md`; 3 ordered migrations with a runner (`scripts/migrate-local.mjs`); UNIQUE on email/sku/slug/order number/provider ids/`(provider, event_id)`/refund request key/provider refund id; indexes on status, user, category, order items, history, ledger | Still missing staff/permissions, shipments, tickets, content and expenses collections. No TTL index, no rollback procedure |
| 42 | Checkout service: reload prices, validate coupon, atomic reservation, idempotent submission, no oversell, documented recovery | Existing | Single `db.batch()` in `web/src/lib/services/checkout.ts`; `CHECK (stock >= 0)` and `CHECK (used_count <= usage_limit)` abort the batch; `idempotency_keys`; `webhook_events` dedupe; failure keeps stock reserved and only cancel releases it | No last-unit concurrency test, no failure-injection test, no reservation-expiry job |
| 43 | TanStack Query for server state, URL-persisted filters, dirty-state warnings, no decorative controls | Repair | Server components + `web/src/lib/client/api.ts` fetch wrapper; no optimistic updates on risky actions | TanStack Query not used (deliberate: server components cover reads), filters are not URL-persisted, no unsaved-changes guard. Deviation must be accepted or the dependency added |
| 44 | Server pagination everywhere, projections, indexes, image optimisation, measured budgets | Repair | Catalogue `page`/`perPage`, aggregate queries in SQL, `LIMIT` on all lists | Admin lists return up to 100–200 rows unpaginated; no caching/invalidation layer; no performance measurement recorded |
| 45 | OWASP-aligned security: authz on every operation, injection/XSS/CSRF, rate limits, secrets, dependency audit | Existing (with residual risks) | `SECURITY_FINDINGS.md`; bound SQL parameters, zod stripping, `assertSameOrigin`, HttpOnly+Secure cookies, D1 rate limits on auth/contact, no `dangerouslySetInnerHTML` | No MFA, `npm audit` not run in this environment, no WAF rules, no correlation ids in the audit log |
| 46 | Unit + integration + authorization + E2E tests, acceptance criteria per feature | Repair | 50 unit tests (`npx vitest run`), 59 API assertions (`scripts/api-test.mjs`), `TESTING_REPORT.md` | No per-role authorization matrix (only admin vs customer), no browser E2E, no mobile tests, no concurrency/failure-injection |
| 47 | Structured logs with request id, monitoring, backups with tested restore, incident runbook | Repair | `GET /api/v1/health`; `errorResponse` logs message only (no bodies, no secrets); encrypted backup/restore tool with automated round-trip test (`web/src/lib/backup.test.ts`); daily GitHub Actions backup job with monthly GitHub Release copy and Resend failure alert (`.github/workflows/backup-mongo.yml`) and owner steps in `BACKUP_RECOVERY.md` | No request ids, no structured logging, no error-monitoring provider. Scheduled job needs owner secrets before its first production run; Atlas Cloud Backup and alerts need owner verification; no incident checklist |
| 48 | Separate local/staging/production, migrations in deployment, smoke test | Repair | Preview environment live (Workers + D1); `DEPLOYMENT.md`; immutable deploys | No staging environment, production not published, no scripted post-deploy smoke test |
| 49 | Release checklist, feature matrix, known issues, API + data-model docs, permission matrix, env template, backup guide, runbook | Repair | `RELEASE_CHECKLIST.md`, `FEATURE_MATRIX.md`, `KNOWN_ISSUES.md`, `API_DOCUMENTATION.md`, `DATA_MODEL_MAP.md`, `.env.example` | No permission matrix (no roles exist yet), no backup/restore guide, no support runbook |
| 50 | Phased execution with honest per-phase reporting; final acceptance across all admin workflows | Repair | Each phase reported with files, APIs, tests and limitations | §20 (history), §39 (audit), §19 (ledger) and §25 (refund approval) are now implemented. Final acceptance still cannot pass until §10 (RBAC), §34 (support) and §38 (settings) are built |

## Part B — verification evidence for what does exist

| Surface | State | Evidence |
| --- | --- | --- |
| Shared backend | Verified | 41 handlers; 86 assertions against `next dev` |
| Database schema | Verified | 3 migrations applied locally in order; bootstrap applies pending migrations from an empty database |
| Order status history | Verified | `statusHistory` asserted for customer, admin and refund transitions |
| Admin audit log | Verified | refund request → approval → completion, and order status changes, read back through `GET /admin/audit` |
| Inventory ledger | Verified | `order_reserved` movement created with the checkout batch; customer gets 403 |
| Refund approval threshold | Verified | held at threshold, self-approval 403, second-admin approval, duplicate approval 409, request-key replay |
| Auth lifecycle | Verified | register, duplicate email, wrong password, revocation all asserted |
| Catalogue read path | Verified | `/`, `/shop`, `/products/cedar-smoked-vanilla` render live data on the preview |
| Cart / wishlist / addresses | Verified | API suite |
| Checkout quote + order creation | Verified | Server-price authority, coupon limits, atomic stock |
| Order cancel + stock release | Verified | API suite |
| Payments (test provider) | Verified | Signed webhook accepted, replay deduplicated |
| Refunds | Verified | Rejects unknown order; approval threshold; duplicate guards (see §25) |
| Admin authorization | Verified | Customer tokens rejected on admin endpoints |
| Admin UI | Implemented, not clicked through | 10 admin pages rendered; no browser pass |
| Mobile app | Implemented, never launched | 18 screens, `tsc --noEmit` clean |
| Live payments, push, native build, production publish | **Unverified** | See `KNOWN_ISSUES.md` |

## Part C — prioritized repair queue

**P0 — blocks the "administration platform" acceptance test in §50**

1. Roles and permissions (§03, §10): staff, roles, resource-action permissions, server enforcement, 403 tests.
2. Reserved/available stock split and reservation expiry (§17) — the ledger now explains a movement, but stock is still one number.

**Done in this pass** — order status history (§20), audit log (§39), inventory movement ledger (§19), refund approval threshold with duplicate-execution guards (§25).

**P1 — required by named launch-critical scope**

6. Admin areas missing entirely: Inventory, Stock Movements, Shipments, Returns, Payments, Reports, Store Settings, Staff, Audit Logs (§07).
7. Server-side pagination and date filters on every admin list (§21, §44).
8. Support tickets (§34) — customer service is launch-critical per §04.
9. Shipments with packing slip and exception states (§26).
10. Store settings API + screen (§38).

**P2 — follow-on, explicitly not launch-blocking**

11. CMS content blocks (§30), campaigns (§32), batch traceability (§18), finance/expenses (§36), customer data-rights workflows (§28), abandoned carts (§33).
12. Design-system extraction, TanStack Query adoption, E2E suite, correlation ids, monitoring, staging environment.

## Part D — decisions only the owner can make

| # | Decision | Why it blocks work |
| --- | --- | --- |
| 1 | Confirm the runtime deviation: Next.js + D1 on Workers instead of Express + MongoDB | §05 is the one architectural departure; reversing it means a rebuild |
| 2 | Which staff roles actually exist at launch, and whether one person may hold several | Drives the permission matrix and every 403 test |
| 3 | Confirm the refund approval threshold (shipped default ₹5,000 via `REFUND_APPROVAL_THRESHOLD_PAISE`; `0` disables approval) | The mechanism is built; the number is a policy choice |
| 4 | Whether production batches are recorded (§18) | Determines whether allocation/recall tables are needed |
| 5 | Media strategy: Cloudinary account, or keep URL-based images | §15 cannot be completed without a provider |
| 6 | Email/SMS/push providers and consent wording | Blocks §32 and §35 beyond in-app |
| 7 | GST registration, invoice fields, Legal Metrology declarations | §37 must not be guessed |
| 8 | Return window and damaged-item evidence policy | §25 eligibility rules |
| 9 | Timezone and order-number format | §11 date boundaries, §38 settings |
| 10 | Whether backorders are permitted | §17 negative-stock policy |

## Addendum — cinematic landing page (11 December 2026)

| Requirement | Status | Evidence |
| --- | --- | --- |
| Separate `/experience` route, storefront untouched | Existing | `web/src/app/experience/page.tsx`; route present in `next build` |
| Cinematic hero with 3D candle, flame, embers, parallax | Existing | `web/src/components/experience/candle-scene.tsx`; rendered in a production build and checked in a browser |
| Scroll-driven rotation and pointer lean | Existing | Same file; scroll progress drives group rotation and camera |
| Ingredients, mood discovery, product showcase, story, gifting, trust, closing CTA | Existing | `page.tsx`; all data from `listProducts`, `listCategories`, `listPublishedReviews` |
| Cart integration | Existing | `quick-add.tsx` posts to `/api/v1/cart`; not exercised while signed in |
| Reduced motion and no-WebGL fallback | Existing | `prefers-reduced-motion` branch and poster fallback in `candle-scene.tsx` |
| SEO metadata, canonical, JSON-LD, sitemap entry | Existing | `metadata` export in `page.tsx`; `sitemap.ts` |
| Brand logo system (symbol, lockup, monogram, mono, reversed, email header) | Existing | `web/public/brand/*.svg`, `web/src/components/brand/brand-mark.tsx` |
| PNG email header | Blocked | No SVG rasteriser in the environment; export `email-header.svg` at 2× before use in Gmail |
| Live payment from the experience page | Not started | Reuses checkout; no live Razorpay credentials |

## Addendum — website pages and CMS (30 December 2026)

Ten public pages backed by MongoDB and an admin CMS. Full owner guide: `WEBSITE_CMS.md`.

| Requirement | Status | Evidence |
| --- | --- | --- |
| Home page with company intro, vision, offerings and USPs | Existing | `web/src/components/experience/experience-landing.tsx` reads the `homepage_content` setting (hero, introduction, USPs); editor at `/admin/homepage` |
| About Us: background, mission, vision, team, achievements, journey | Existing | `web/src/app/about/page.tsx`; `about_content` setting; editor at `/admin/about` |
| Services / Products: details, features, pricing | Existing | `web/src/app/services/page.tsx` (CMS intro + live categories and featured products); `/shop`, `/products/[slug]`; catalogue editors `/admin/products`, `/admin/collections` |
| Blog / Insights | Existing | `web/src/app/blog/`; `blog_posts` with draft/published; editor `/admin/blog` |
| Careers: openings, internships, online application form | Existing | `web/src/app/careers/`; `job_openings`, `job_applications`; `POST /api/v1/careers/apply`; editor `/admin/careers` |
| Contact Us: details, form, address, support info | Existing | `web/src/app/contact/page.tsx`; `store_settings` (email, phone, address, hours); editor `/admin/settings` + Pages & Policies |
| Clients / Partners | Existing | `web/src/app/partners/page.tsx`; `partners` grouped by client/partner/alliance; editor `/admin/partners` |
| Testimonials / Reviews | Existing | `web/src/app/testimonials/page.tsx`; `testimonials` + published product `reviews`; editors `/admin/testimonials`, `/admin/reviews` |
| FAQs | Existing | `web/src/app/faq/page.tsx`; `faqs`; editor `/admin/faqs` |
| Privacy Policy and Terms of Service | Existing | `web/src/app/privacy/page.tsx`, `web/src/app/terms/page.tsx`; `pages` overrides edited in `/admin/pages` |
| All pages linked in navigation | Existing | `site-header.tsx`, `site-footer.tsx`, experience landing header/footer, `sitemap.ts` |
| Admin can add, edit, delete and publish content | Existing | Server actions in `admin/(panel)/{homepage,about,blog,careers,partners,testimonials,faqs,pages,media,settings}/actions.ts`; service layer `web/src/lib/services/cms.ts`; tests in `web/src/lib/cms.test.ts`; browser verification in `WEBSITE_CMS.md` |
| Images, video links and media library | Existing | `/admin/media`; `POST/GET/DELETE /api/v1/admin/media`; public `GET /api/v1/media/[id]`; `media_assets` |
| Changes show on the live page | Existing | Public pages read MongoDB per request and write actions call `revalidatePath`; browser run showed each change on the public page |
| Role-based access | Existing | `cms` capability in `web/src/lib/permissions.ts` (Super Admin, Marketing/Content Manager); every page and action re-checks it server-side; `TRUSTED_ORIGINS`/`PREVIEW_HOST` are preview-only |
| Validation before publish | Existing | Zod schemas in `web/src/lib/validation.ts` (`blogPostSchema`, `jobOpeningSchema`, `jobApplicationSchema`, `partnerSchema`, `testimonialSchema`, `mediaLinkSchema`) plus server-action field checks |
| Browser verification against a real database | Existing | 30 Dec 2026: production build + disk-backed MongoDB replica set; add/edit/delete passed for blog, careers, partners, testimonials, FAQs, media, about, homepage, settings and Pages & Policies (see `WEBSITE_CMS.md`) |
| Deployed to production | Existing | Commit `bc00717` is live on `https://www.emberandwick.cv`; live blog and job opening add, edit and delete passed on 30 Dec 2026 (see `WEBSITE_CMS.md`) |
