# API Inventory

Base path: `/api/v1`. 61 route handler files. All responses are JSON (media delivery returns the
image bytes); all money values are integer **paise**.

Authentication: `Authorization: Bearer <token>` (mobile) or the `emberwick_session` HttpOnly cookie
(web). `SameSite=Lax` cookies mean cookie-authenticated mutations must also pass the same-origin
check.

Error shape: `{ "error": { "code": "…", "message": "…" } }` with codes such as `validation_error`,
`unauthorized`, `forbidden`, `not_found`, `conflict`, `rate_limited`, `internal_error`.

## Public

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Liveness + version |
| GET | `/products` | Catalogue list; `q`, `category`, `minPrice`, `maxPrice`, `scent`, `sort`, `page`, `perPage` |
| GET | `/products/[slug]` | Product detail with variants, images, rating |
| GET | `/products/[slug]/reviews` | Published reviews for a product |
| GET | `/categories` | Categories with product counts |
| POST | `/auth/register` | Create an unverified account and email a 6-digit code (no session yet) |
| POST | `/auth/register/verify` | Verify the emailed code: activates the account and starts its session |
| POST | `/auth/login` | Password sign-in for a verified account; a staff account with TOTP gets a challenge instead of a session |
| POST | `/auth/login/totp` | Second step: authenticator or recovery code plus the challenge → session |
| POST | `/auth/logout` | Revoke the current session |
| POST | `/contact` | Contact form (rate limited) |
| POST | `/careers/apply` | Job application for an open role (rate limited, one per email per role) |
| GET | `/media/[id]` | Public image from the media library |

## Customer (session required)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/auth/me` | Current profile |
| PATCH | `/auth/me` | Update name / phone |
| POST | `/auth/password` | Change password (current + new) |
| GET / POST | `/cart` | Read cart / add item (`variantId`, `quantity`) |
| PATCH / DELETE | `/cart` | Update quantity / remove item |
| GET / POST / DELETE | `/wishlist` | List / add / remove |
| GET / POST | `/addresses` | List / create address |
| PATCH / DELETE | `/addresses/[id]` | Update / delete address |
| POST | `/checkout/quote` | Server-priced totals for the cart (`couponCode`) |
| GET / POST | `/orders` | List orders / place an order (address + optional coupon, idempotency key) |
| GET | `/orders/[number]` | Order detail with items, payments, status history |
| POST | `/orders/[number]/cancel` | Cancel; restores stock and coupon usage |
| POST | `/orders/[number]/retry-payment` | Create/reuse a payment intent for an unpaid order |
| POST | `/payments/verify` | Verify a Razorpay signature and settle the order |
| POST | `/payments/test-confirm` | Test-mode settlement (refused in production) |
| POST | `/payments/webhook` | Razorpay webhook (HMAC verified, deduplicated, no session) |
| GET | `/notifications` | In-app notification feed |
| PATCH | `/notifications` | Mark notifications read |
| POST / DELETE | `/devices` | Register / remove an Expo push token |

## Admin (role `admin` enforced server-side)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/admin/stats` | Revenue, order counts, low-stock alerts |
| GET / POST | `/admin/products` | List / create product |
| PATCH / DELETE | `/admin/products/[id]` | Update / archive product |
| POST | `/admin/products/[id]/variants` | Add a variant |
| PATCH / DELETE | `/admin/variants/[id]` | Update price/stock (writes the stock ledger + audit) / remove variant |
| GET | `/admin/variants/[id]/movements` | Signed stock ledger for one variant |
| GET / PATCH | `/admin/orders` | List orders / update status |
| GET / PATCH | `/admin/orders/[number]` | Order detail / status transition (`note` becomes the history reason) |
| GET | `/admin/customers` | Customer list with order counts |
| GET / POST | `/admin/coupons` | List / create coupon |
| PATCH / DELETE | `/admin/coupons/[id]` | Update / deactivate coupon |
| GET / POST | `/admin/refunds` | List (with `refundPolicy.approvalThresholdPaise`) / request a refund; `202` when held for approval |
| POST | `/admin/refunds/[id]/approve` | Second admin executes a held refund; `403` self-approval, `409` already processed |
| GET / PATCH | `/admin/reviews` | Moderation queue / publish or hide |
| GET | `/admin/audit` | Append-only audit log; `entityType`, `entityId`, `action`, `limit` |
| GET / POST / DELETE | `/admin/media` | List media; upload an image (≤2 MB, image bytes checked) or add a video link; delete with `?id=` |

## Notes

- `POST /orders` accepts either `addressId` or an inline `address`; amounts are always recomputed.
- `idempotencyKey` on `POST /orders` makes a double submission return the original order.
- The webhook is the only endpoint without a session; it authenticates with an HMAC signature.
- `POST /payments/test-confirm` returns `403` whenever `NODE_ENV=production`.
