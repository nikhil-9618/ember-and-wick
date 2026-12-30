# API Documentation

Base URL: `https://<origin>/api/v1`

Conventions:

- JSON in, JSON out. `Content-Type: application/json` required on bodies.
- Money is **integer paise** (`89900` = ₹899.00). Never floats.
- Success responses are wrapped (`{ "order": … }`, `{ "items": […] }`); errors use
  `{ "error": { "code": "…", "message": "…" } }` with an appropriate HTTP status.
- Auth: `Authorization: Bearer <token>` or the `emberwick_session` cookie. Mutations require a
  same-origin `Origin` header when using cookies.

---

## 1. Register

`POST /auth/register`

```json
{ "name": "Aarav Menon", "email": "aarav@example.com", "password": "Candle123", "phone": "+919845011223" }
```

Password rules: 8–128 chars, at least one letter and one number. `phone` is optional.

`201`:

```json
{ "token": "<opaque session token>", "user": { "id": "usr_…", "email": "aarav@example.com", "name": "Aarav Menon", "role": "customer" } }
```

Errors: `409 conflict` when the email is taken, `422 validation_error` with a message per field.

## 2. Sign-up verification, login, logout / me

`POST /auth/register` with `{ "name", "email", "password", "phone?" }` creates the account
**unverified** and emails a single-use six-digit code to that address:

```json
{ "verificationRequired": true, "challengeId": "sotp_…", "email": "aarav@example.com",
  "expiresAt": "2026-11-24T04:02:11.000Z", "expiresInSeconds": 600 }
```

No session exists at this point. Without a mail provider the call fails with `503
email_not_configured` rather than creating an account nobody can verify; there is deliberately no
on-screen fallback.

`POST /auth/register/verify` with `{ "challengeId", "code" }` → `201 { "user", "token",
"expiresAt" }` plus a Set-Cookie header. This is the only place a new account becomes usable. Codes
expire after 10 minutes, allow five attempts, are single use, and requesting a new code revokes the
previous one. Wrong codes return `401`.

`POST /auth/login` with `{ "email", "password" }` → `{ "user", "token", "expiresAt" }` and a
session cookie. Sign-in is password only, because the address was verified once at sign-up. An
unverified account is refused with `403 email_unverified`; registering the same address again
replaces its details and sends a fresh code.

Staff sign in at `/api/v1/auth/admin/login` with email and password only; no authenticator step is
used for staff accounts. For a customer account that already has an authenticator enabled from an
older build, `POST /auth/login` answers `200 { "secondFactorRequired": true, "challenge",
"expiresAt" }`, and `POST /auth/login/totp` with `{ "challenge", "code" }` returns the usual
`{ "user", "token", "expiresAt" }` plus the cookie. The challenge lasts five minutes, allows five
wrong codes and works once; `code` is the 6-digit app code or one unused recovery code. New customer
accounts cannot enrol, and the staff enrolment endpoint has been removed.

`POST /auth/logout` revokes the session. `GET /auth/me` returns `{ "user": … }`;
`PATCH /auth/me` accepts `{ name?, phone? }`; `POST /auth/password` accepts
`{ currentPassword, newPassword }`.

## 3. Catalogue

`GET /products?q=cedar&category=signature&sort=price_asc&page=1&perPage=12`

```json
{ "items": [ { "id": "prd_…", "slug": "cedar-smoked-vanilla", "name": "Cedar & Smoked Vanilla",
  "basePrice": 89900, "compareAtPrice": 109900, "ratingAvg": 5, "ratingCount": 1,
  "image": "/images/products/cedar.jpg", "category": { "slug": "signature", "name": "Signature Blends" } } ],
  "total": 6, "page": 1, "perPage": 12 }
```

`GET /products/[slug]` adds `description`, `waxType`, `wickType`, `burnTimeHours`, `scentNotes`,
`images[]`, `variants[]` (`id`, `sku`, `name`, `price`, `stock`, `inStock`).

## 4. Cart

`POST /cart` `{ "variantId": "var_cedar_200", "quantity": 2 }`
`PATCH /cart` `{ "variantId": "var_cedar_200", "quantity": 3 }` (0 removes)
`DELETE /cart?variantId=…` · `GET /cart` → `{ "items": [...], "count": 2, "subtotal": 179800 }`

Adding more than the available stock returns `409 conflict`.

## 5. Checkout quote

`POST /checkout/quote` `{ "couponCode": "WELCOME10" }`

```json
{ "items": [ { "variantId": "var_cedar_200", "name": "Cedar & Smoked Vanilla", "unitPrice": 89900, "quantity": 1, "lineTotal": 89900 } ],
  "totals": { "subtotal": 89900, "discount": 8990, "shippingFee": 0, "total": 80910 },
  "couponApplied": { "code": "WELCOME10", "description": "10% off your first order" } }
```

Prices come from the database. Anything price-like sent by a client is ignored.

## 6. Place an order

`POST /orders`

```json
{ "addressId": "adr_…", "couponCode": "WELCOME10", "idempotencyKey": "6f1c…-uuid", "notes": "Gift wrap please" }
```

Either `addressId` or an inline `address` object (`fullName`, `phone`, `line1`, `line2?`, `city`,
`state`, `postalCode`, `country`) is required.

`201`:

```json
{ "order": { "number": "EW-2026-000123", "status": "pending_payment", "paymentStatus": "pending",
  "total": 80910, "currency": "INR", "items": [ … ] } }
```

Guarantees:

- Stock is decremented and coupon usage incremented **in the same batch** as the order insert.
- Over-sell aborts the batch (`CHECK (stock >= 0)`), returning `409`.
- Repeating the same `idempotencyKey` returns the original order instead of creating a second one.
- Stock stays reserved if payment fails; it is released only by cancellation.

## 7. Pay

`POST /orders/[number]/retry-payment` → `{ "payment": { "provider": "razorpay", "keyId": "rzp_…", "providerOrderId": "order_…", "amount": 80910, "currency": "INR" } }`

In test mode the provider is `test` and settlement uses `POST /payments/test-confirm`
`{ "orderNumber": "EW-2026-000123" }` (refused when `NODE_ENV=production`).

`POST /payments/verify`

```json
{ "orderNumber": "EW-2026-000123", "razorpayOrderId": "order_…", "razorpayPaymentId": "pay_…", "razorpaySignature": "<hmac hex>" }
```

`200` → `{ "order": { "status": "paid", "paymentStatus": "paid", … } }`. An invalid signature returns
`400` and leaves the order payable; a mismatched order/payment pair returns `404`.

## 8. Webhook

`POST /payments/webhook`, header `X-Razorpay-Signature: <hmac sha256 of raw body>`.

- Verified against `RAZORPAY_WEBHOOK_SECRET` over the raw body.
- Each provider event id is stored once, so replays are acknowledged but not reprocessed.
- Handles `payment.captured` (settles the order), `payment.failed` (marks the attempt failed, keeps
  the order payable) and refund events.

## 9. Orders and tracking

`GET /orders` → `{ "orders": [ { "number", "status", "paymentStatus", "total", "placedAt", "items" } ] }`
`GET /orders/[number]` adds the full timeline, `statusHistory` (from/to status, actor type and label,
reason, timestamp), shipping address, payments and refunds.
`POST /orders/[number]/cancel` is allowed before shipment and restores stock and coupon usage once.

Statuses: `pending_payment` → `paid` → `processing` → `shipped` → `delivered`, with `cancelled` and
`refunded` as terminal alternatives.

## 10. Admin examples

`GET /admin/stats` → `{ "revenue": …, "orders": { "paid": …, "pending": … }, "lowStock": [ { "sku", "name", "stock" } ] }`
`PATCH /admin/orders/[number]` `{ "status": "shipped", "trackingNumber"?: …, "carrier"?: …, "note"?: … }`
— `note` is stored as the transition reason in the order history.
`POST /admin/refunds` `{ "orderId": "EW-261122-AB12C", "amount": 80910, "reason": "Damaged in transit", "requestKey"?: … }`
— returns `202 { id, status: "requested", requiresApproval: true }` when the amount is at or above the
approval threshold, otherwise `201 { id, status, providerRefundId }`. A repeated `requestKey` returns the
original refund with `duplicate: true`.
`POST /admin/refunds/[id]/approve` — second admin only (403 for the requester, 409 if already processed).
`GET /admin/refunds?status=requested` — includes `approved_by_email` and `refundPolicy.approvalThresholdPaise`.
`POST /admin/claims` `{ "type": "damaged_stock", "quantity": 2, "resolution": "replacement", "description": "Two candles arrived cracked at the rim.", "orderNumber"?: …, "variantId"?: …, "amount"?: 0, "requestKey"?: … }`
— always returns `201 { id, reference, status: "submitted" }`. A credit resolution requires `amount`
(paise); replacement and write-off claims must omit it. A repeated `requestKey` returns the original
claim with `duplicate: true`. A variant id or order number that does not exist is `404`.
`POST /admin/claims/[id]/decision` `{ "decision": "approve" | "reject", "note"?: … }` — Super Admin
only (`manage`); `403` when the submitter decides their own claim, `409` when it was already decided.
`GET /admin/claims?status=submitted` — queue with submitter and decider emails.
`GET /admin/audit?entityType=order&action=order.status_changed&limit=100` — append-only admin audit log.
`GET /admin/variants/[id]/movements` — signed stock ledger for one variant (`delta`, `reason`, `referenceId`, actor).

Every admin route returns `403 forbidden` for a customer token — covered by the integration suite.

## 11. Errors and limits

| Status | Code | When |
| --- | --- | --- |
| 400 | `validation_error` | Body fails schema validation |
| 401 | `unauthorized` | Missing/revoked session |
| 403 | `forbidden` | Wrong role, or cross-origin mutation |
| 404 | `not_found` | Unknown or another user's resource |
| 409 | `conflict` | Duplicate email, stock/coupon limits, illegal state change |
| 422 | `validation_error` | Field-level messages |
| 429 | `rate_limited` | Login, register, contact, payment retries |
| 503 | `payment_unavailable` | No payment provider configured |

## 12. Health

`GET /health` → `{ "status": "ok", "version": "…", "time": "…" }`

## 13. Careers and website content (added 30 December 2026)

### Apply for a role

`POST /api/v1/careers/apply` — public; requires `Origin` (same-origin check). Rate limited to 5 per
hour per IP. Body (Zod `jobApplicationSchema`):

```json
{
  "jobId": "job_…",
  "name": "Anita Sharma",
  "email": "anita@example.com",
  "phone": "+91 98450 11111",
  "portfolioUrl": "https://example.com/work",
  "coverLetter": "At least 20 characters about why this role fits."
}
```

- `201` → `{ "ok": true, "message": "Thank you for applying. We reply within five business days." }`.
- `400`/`422` → validation error, unknown role, closed role (`That role is no longer open.`), or a
  second application from the same email for the same role.
- `429` → too many applications from one IP.
- Applications are stored in `job_applications` and shown in the admin **Careers** page with a
  status selector: `new`, `reviewed`, `shortlisted`, `rejected`.
- The owner is alerted through the existing Resend owner-alert path (`alertJobApplication`).

### Public image from the media library

`GET /api/v1/media/[id]` — public. Returns the uploaded image bytes with the stored
`Content-Type`, `Cache-Control: public, max-age=31536000, immutable` and `X-Content-Type-Options:
application/octet-stream`-style safety headers. `404` after deletion.

### Admin media library

All three require a staff session with `cms` read/write and pass the same-origin check on writes.

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/media` | — | `{ assets: [{ id, name, kind, mimeType, url, alt, sizeBytes, createdAt }] }` |
| POST | `/api/v1/admin/media` | multipart `file` (≤2 MB), optional `name`, `alt` | `201 { ok, asset }`; the image type is read from the file bytes, only JPEG, PNG, WebP and GIF are accepted |
| POST | `/api/v1/admin/media` | JSON `{ name, kind: "video", url, alt? }` | `201 { ok, asset }`; stores an external video link |
| DELETE | `/api/v1/admin/media?id=med_…` | — | `200 { ok: true }`; `404` when the item is gone |

## 14. Additional website examples

- `GET /blog` and `GET /blog/[slug]` read published `blog_posts`; drafts are visible only in the
  admin **Insights (Blog)** page. Cover images, partner logos, testimonial photos and the About
  image accept any `/api/v1/media/…` link or an external `https://` link.
- The Homepage editor saves the hero, the introduction block and up to six USPs to the
  `homepage_content` setting; the About editor saves to `about_content`; both are plain JSON in the
  `settings` collection and are validated in the server action before saving.
- Contact details on `/contact` and in the site footer come from the `store_settings` document
  (Super Admin → Settings): `supportEmail`, `supportPhone`, `supportAddress`, `supportHours`, plus
  the storefront announcement and gift note template.
