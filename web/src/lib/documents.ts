import type { Role } from "./permissions";

/**
 * The document shape of every collection.
 *
 * Ids stay application-generated strings (prefixed, e.g. `usr_...`) and live in
 * `_id`, because they appear in URLs, audit logs and provider receipts. Columns
 * that were booleans in the old schema are stored as 0 / 1, so all the existing
 * mapping code and filters keep their meaning.
 */
export interface UserDoc {
  _id: string;
  email: string;
  password_hash: string;
  name: string;
  phone: string | null;
  role: Role;
  created_at: string;
  updated_at: string;
  email_verified_at: string | null;
  /**
   * The shared secret of the authenticator app, in base32. It is null until a
   * staff member starts setup, and stays readable because future codes are
   * computed from it.
   */
  totp_secret?: string | null;
  /** Set only after a code from the app proved the secret works. */
  totp_enabled_at?: string | null;
  /** SHA-256 hashes of the unused recovery codes; a used code is removed. */
  totp_recovery_hashes?: string[] | null;
}

export interface SessionDoc {
  _id: string;
  user_id: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  user_agent: string | null;
}

/**
 * The short-lived ticket that a correct password earns when the account has a
 * second factor (PRD §5). The `_id` is a hash of the token the browser holds.
 */
export interface LoginChallengeDoc {
  _id: string;
  user_id: string;
  created_at: string;
  expires_at: string;
  attempts: number;
  consumed_at: string | null;
}

export interface AddressDoc {
  _id: string;
  user_id: string;
  label: string | null;
  full_name: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  is_default: number;
  created_at: string;
  updated_at: string;
}

export interface CategoryDoc {
  _id: string;
  slug: string;
  name: string;
  description: string | null;
  image_url: string | null;
  position: number;
  created_at: string;
}

export interface ProductDoc {
  _id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string;
  category_id: string | null;
  wax_type: string | null;
  wick_type: string | null;
  burn_time_hours: number | null;
  scent_notes: string | null;
  base_price: number;
  compare_at_price: number | null;
  currency: string;
  status: "draft" | "active" | "archived";
  is_featured: number;
  rating_avg: number;
  rating_count: number;
  created_at: string;
  updated_at: string;
}

export interface ProductImageDoc {
  _id: string;
  product_id: string;
  url: string;
  alt: string;
  position: number;
}

export interface ProductVariantDoc {
  _id: string;
  product_id: string;
  sku: string;
  name: string;
  price: number;
  weight_grams: number | null;
  stock: number;
  low_stock_threshold: number;
  is_active: number;
  position: number;
}

export interface CartDoc {
  _id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export interface CartItemDoc {
  _id: string;
  cart_id: string;
  variant_id: string;
  quantity: number;
  created_at: string;
}

export interface WishlistItemDoc {
  _id: string;
  user_id: string;
  product_id: string;
  created_at: string;
}

export interface CouponDoc {
  _id: string;
  code: string;
  description: string | null;
  type: "percent" | "fixed";
  value: number;
  min_subtotal: number;
  max_discount: number | null;
  usage_limit: number | null;
  used_count: number;
  /** How many times one customer may redeem this code; 1 by default. */
  per_customer_limit: number | null;
  starts_at: string | null;
  ends_at: string | null;
  is_active: number;
  created_at: string;
}

export interface OrderDoc {
  _id: string;
  number: string;
  user_id: string | null;
  email: string;
  status: string;
  payment_status: string;
  subtotal: number;
  discount: number;
  shipping_fee: number;
  tax: number;
  total: number;
  currency: string;
  coupon_code: string | null;
  shipping_address_json: string;
  notes: string | null;
  tracking_number: string | null;
  carrier: string | null;
  placed_at: string | null;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItemDoc {
  _id: string;
  order_id: string;
  variant_id: string;
  product_id: string;
  product_name: string;
  variant_name: string;
  sku: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface PaymentDoc {
  _id: string;
  order_id: string;
  provider: string;
  provider_order_id: string | null;
  provider_payment_id: string | null;
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "failed" | "refunded";
  method: string | null;
  error_code: string | null;
  error_description: string | null;
  created_at: string;
  updated_at: string;
}

export interface RefundDoc {
  _id: string;
  order_id: string;
  payment_id: string | null;
  amount: number;
  reason: string;
  status: "requested" | "processing" | "completed" | "failed";
  provider_refund_id: string | null;
  request_key: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
  processed_at: string | null;
}

export interface ClaimDoc {
  _id: string;
  reference: string;
  type: "damaged_stock" | "defective_product" | "short_shipment" | "customer_return";
  variant_id: string | null;
  order_number: string | null;
  quantity: number;
  amount: number;
  resolution: "replacement" | "credit" | "write_off";
  description: string;
  evidence_note: string | null;
  status: "submitted" | "approved" | "rejected";
  submitted_by: string;
  submitted_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  request_key: string | null;
  updated_at: string;
}

export interface ReviewDoc {
  _id: string;
  product_id: string;
  user_id: string;
  rating: number;
  title: string | null;
  body: string;
  status: "pending" | "published" | "rejected";
  created_at: string;
}

export interface NotificationDoc {
  _id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  data_json: string | null;
  read_at: string | null;
  created_at: string;
}

export interface ContactMessageDoc {
  _id: string;
  name: string;
  email: string;
  subject: string | null;
  message: string;
  status: "new" | "read" | "archived";
  created_at: string;
}

export interface WebhookEventDoc {
  _id: string;
  provider: string;
  event_id: string;
  event_type: string;
  status: "received" | "processed" | "ignored" | "failed";
  error: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface IdempotencyKeyDoc {
  _id: string;
  user_id: string | null;
  scope: string;
  request_hash: string;
  response_json: string | null;
  created_at: string;
}

export interface RateLimitDoc {
  _id: string;
  count: number;
  window_start: number;
}

export interface SettingDoc {
  _id: string;
  value: string;
}

/** One customer's redemption counter for one coupon (EW-10). */
export interface CouponRedemptionDoc {
  _id: string;
  coupon_id: string;
  user_id: string;
  used: number;
  created_at: string;
  updated_at: string;
}

/**
 * A second-person approval for granting Super Admin (EW-03). The temporary
 * password is stored only as its hash and is applied when another Super Admin
 * approves the request.
 */
export interface StaffGrantDoc {
  _id: string;
  kind: "create" | "role";
  email: string;
  target_user_id: string | null;
  name: string | null;
  password_hash: string | null;
  role: "super_admin";
  status: "pending" | "approved" | "rejected";
  requested_by: string;
  approved_by: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface DeviceTokenDoc {
  _id: string;
  user_id: string;
  token: string;
  platform: "ios" | "android";
  created_at: string;
  last_seen_at: string;
}

export interface OrderStatusHistoryDoc {
  _id: string;
  order_id: string;
  from_status: string | null;
  to_status: string;
  actor_type: "customer" | "admin" | "system" | "webhook";
  actor_id: string | null;
  actor_label: string | null;
  reason: string | null;
  created_at: string;
}

export interface AuditLogDoc {
  _id: string;
  actor_id: string | null;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  detail_json: string | null;
  created_at: string;
}

export interface InventoryMovementDoc {
  _id: string;
  variant_id: string;
  delta: number;
  reason: "order_reserved" | "order_released" | "admin_adjustment" | "restock";
  reference_type: string | null;
  reference_id: string | null;
  actor_type: "customer" | "admin" | "system";
  actor_id: string | null;
  note: string | null;
  created_at: string;
}

export interface SignupOtpChallengeDoc {
  _id: string;
  user_id: string;
  email: string;
  code_hash: string;
  attempts: number;
  ip: string | null;
  issued_at: string;
  expires_at: string;
  consumed_at: string | null;
}

export interface BannerDoc {
  _id: string;
  title: string;
  message: string;
  href: string | null;
  position: number;
  is_active: number;
  created_at: string;
}

export interface FaqDoc {
  _id: string;
  question: string;
  answer: string;
  category: string | null;
  position: number;
  is_published: number;
  created_at: string;
  updated_at: string;
}

export interface PageDoc {
  _id: string;
  slug: string;
  title: string;
  summary: string | null;
  body: string;
  updated_at: string;
}

export interface CampaignDoc {
  _id: string;
  name: string;
  subject: string;
  body: string;
  segment: "all_customers" | "buyers" | "non_buyers";
  status: "draft" | "sending" | "sent" | "failed";
  sent_count: number;
  failed_count: number;
  error: string | null;
  sent_at: string | null;
  created_at: string;
}

export interface ProductionBatchDoc {
  _id: string;
  code: string;
  product_id: string;
  variant_id: string;
  quantity: number;
  poured_on: string;
  cure_until: string;
  status: "curing" | "ready" | "released";
  notes: string | null;
  released_at: string | null;
  created_at: string;
}

export interface PasswordResetChallengeDoc {
  _id: string;
  user_id: string | null;
  email: string;
  code_hash: string;
  attempts: number;
  ip: string | null;
  issued_at: string;
  expires_at: string;
  consumed_at: string | null;
}

export interface BlogPostDoc {
  _id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  cover_image_url: string | null;
  author: string;
  category: string | null;
  status: "draft" | "published";
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobOpeningDoc {
  _id: string;
  slug: string;
  title: string;
  department: string | null;
  location: string;
  employment_type: "full_time" | "part_time" | "internship" | "contract";
  description: string;
  responsibilities: string | null;
  requirements: string | null;
  status: "open" | "closed";
  created_at: string;
  updated_at: string;
}

export interface JobApplicationDoc {
  _id: string;
  job_id: string;
  job_title: string;
  name: string;
  email: string;
  phone: string;
  portfolio_url: string | null;
  cover_letter: string;
  status: "new" | "reviewed" | "shortlisted" | "rejected";
  created_at: string;
  updated_at: string;
}

export interface PartnerDoc {
  _id: string;
  name: string;
  kind: "client" | "partner" | "alliance";
  logo_url: string | null;
  website_url: string | null;
  description: string | null;
  position: number;
  is_published: number;
  created_at: string;
  updated_at: string;
}

export interface TestimonialDoc {
  _id: string;
  author_name: string;
  author_role: string | null;
  company: string | null;
  quote: string;
  rating: number;
  avatar_url: string | null;
  position: number;
  is_published: number;
  created_at: string;
  updated_at: string;
}

export interface MediaAssetDoc {
  _id: string;
  name: string;
  kind: "image" | "video";
  mime_type: string | null;
  url: string | null;
  data: Buffer | null;
  alt: string | null;
  size_bytes: number;
  created_by: string | null;
  created_at: string;
}
