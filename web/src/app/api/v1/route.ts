import { apiRoute, json } from "@/lib/http";

/**
 * API root.
 *
 * `/api/v1` is the documented entry point that clients (and anyone checking the
 * deployment) open first. Without this handler Next answers it with the
 * storefront's HTML 404 page, which looks like the backend is down. Keep this
 * list in sync with the route files under `src/app/api/v1`.
 */
const RESOURCES = {
  public: [
    { method: "GET", path: "/api/v1/health", description: "Service, database and payment-mode health." },
    { method: "GET", path: "/api/v1/products", description: "Catalogue with search, filters and paging." },
    { method: "GET", path: "/api/v1/products/{slug}", description: "One product with variants, images and reviews." },
    { method: "GET", path: "/api/v1/products/{slug}/reviews", description: "Published reviews for a product." },
    { method: "GET", path: "/api/v1/categories", description: "Product categories." },
    { method: "POST", path: "/api/v1/contact", description: "Contact form (rate limited)." },
    { method: "POST", path: "/api/v1/careers/apply", description: "Job application for an open role (rate limited)." },
    { method: "GET", path: "/api/v1/media/{id}", description: "Public image from the media library." },
  ],
  auth: [
    { method: "POST", path: "/api/v1/auth/register", description: "Start sign-up; emails a six-digit code." },
    { method: "POST", path: "/api/v1/auth/register/verify", description: "Verify the code and open a session." },
    { method: "POST", path: "/api/v1/auth/login", description: "Sign in with email and password." },
    { method: "POST", path: "/api/v1/auth/logout", description: "Revoke the current session." },
    { method: "GET", path: "/api/v1/auth/me", description: "The signed-in user." },
    { method: "PATCH", path: "/api/v1/auth/me", description: "Update name and phone." },
    { method: "POST", path: "/api/v1/auth/password", description: "Change the password." },
    { method: "POST", path: "/api/v1/auth/forgot-password", description: "Start a password reset." },
    { method: "POST", path: "/api/v1/auth/reset-password", description: "Reset the password with a code." },
  ],
  customer: [
    { method: "GET|POST|PATCH|DELETE", path: "/api/v1/cart", description: "Read and change the cart." },
    { method: "POST", path: "/api/v1/checkout/quote", description: "Server-priced totals, optionally with a coupon." },
    { method: "GET|POST", path: "/api/v1/orders", description: "List orders / place a new order." },
    { method: "GET", path: "/api/v1/orders/{number}", description: "One order belonging to the caller." },
    { method: "POST", path: "/api/v1/orders/{number}/cancel", description: "Cancel an unpaid order." },
    { method: "POST", path: "/api/v1/orders/{number}/retry-payment", description: "Start a fresh payment intent." },
    { method: "POST", path: "/api/v1/payments/verify", description: "Verify a Razorpay signature server-side." },
    { method: "GET|POST", path: "/api/v1/addresses", description: "List and create addresses." },
    { method: "PATCH|DELETE", path: "/api/v1/addresses/{id}", description: "Update or delete one of the caller's addresses." },
    { method: "GET|POST|DELETE", path: "/api/v1/wishlist", description: "Read and change the wishlist." },
    { method: "GET|POST", path: "/api/v1/notifications", description: "Read and mark notifications." },
    { method: "POST|DELETE", path: "/api/v1/devices", description: "Register or remove a push token." },
  ],
  webhooks: [
    { method: "POST", path: "/api/v1/payments/webhook", description: "Razorpay webhook; HMAC signature required." },
  ],
  admin: [
    { method: "*", path: "/api/v1/admin/*", description: "Admin endpoints. Every route requires an admin session." },
  ],
} as const;

export const GET = apiRoute(async () =>
  json(
    {
      service: "Ember & Wick API",
      version: "v1",
      status: "ok",
      authentication:
        "Cookie session (website) or `Authorization: Bearer <token>` (mobile). Send `Origin` on browser mutations.",
      health: "/api/v1/health",
      resources: RESOURCES,
    },
    { cache: "public" },
  ),
);
