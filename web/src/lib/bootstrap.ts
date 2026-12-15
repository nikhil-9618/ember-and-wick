import { randomId } from "./crypto";
import { hashPassword } from "./password";
import type { Store } from "./db";
import seed from "./seed-data.json";

const INDEX_VERSION = "mongo-7";

let bootstrapPromise: Promise<void> | null = null;

export function ensureDatabaseReady(store: Store): Promise<void> {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = run(store).catch((error) => {
    bootstrapPromise = null;
    throw error;
  });
  return bootstrapPromise;
}

async function run(store: Store): Promise<void> {
  await ensureIndexes(store);
  await ensureOwnerSetup(store);
  await cleanupSeedReviews(store);
  if ((process.env.BOOTSTRAP_DB ?? "") === "1") await seedCatalogue(store);
  await seedDemoAccounts(store);
}

/** Every role that can open the staff panel. */
const STAFF_ROLES = [
  "super_admin",
  "admin",
  "product_manager",
  "inventory_manager",
  "fulfilment_manager",
  "finance_manager",
  "support_agent",
  "marketing_manager",
];

/**
 * One-time owner handover for a live deployment.
 *
 * `OWNER_SETUP_EMAIL` and `OWNER_SETUP_PASSWORD` create or update one Super
 * Admin account, return every other staff account to a customer and close
 * their sessions. A marker in `settings` makes it run once, so the environment
 * values can be removed after the first request. Without both values the
 * function does nothing.
 */
async function ensureOwnerSetup(store: Store): Promise<void> {
  const email = (process.env.OWNER_SETUP_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.OWNER_SETUP_PASSWORD ?? "";
  if (!email || !password) return;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
  if (password.length < 10 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) return;

  const markerValue = `owner-setup-2026-12:${email}`;
  const marker = await store.settings.findOne({ _id: "owner_setup_version" });
  if (marker?.value === markerValue) return;

  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password);
  const existing = await store.users.findOne({ email });
  let userId: string;
  if (existing) {
    userId = existing._id;
    await store.users.updateOne(
      { _id: userId },
      {
        $set: {
          password_hash: passwordHash,
          role: "super_admin",
          email_verified_at: now,
          totp_secret: null,
          totp_enabled_at: null,
          totp_recovery_hashes: [],
          updated_at: now,
        },
        $unset: { staff_invite_token_hash: "", staff_invite_expires_at: "" },
      } as any,
    );
  } else {
    userId = randomId("usr");
    await store.users.insertOne({
      _id: userId,
      email,
      password_hash: passwordHash,
      name: "Ember & Wick Owner",
      phone: null,
      role: "super_admin",
      created_at: now,
      updated_at: now,
      email_verified_at: now,
      totp_secret: null,
      totp_enabled_at: null,
      totp_recovery_hashes: [],
    } as any);
  }

  const others = (await store.users
    .find({ _id: { $ne: userId }, role: { $in: STAFF_ROLES } } as any)
    .toArray()) as any[];
  if (others.length > 0) {
    const ids = others.map((row) => row._id);
    await store.users.updateMany(
      { _id: { $in: ids } } as any,
      { $set: { role: "customer", updated_at: now } } as any,
    );
    await store.sessions.updateMany(
      { user_id: { $in: ids }, revoked_at: null } as any,
      { $set: { revoked_at: now } } as any,
    );
  }
  await store.sessions.updateMany(
    { user_id: userId, revoked_at: null } as any,
    { $set: { revoked_at: now } } as any,
  );
  await store.staff_grants.updateMany(
    { status: "pending" } as any,
    { $set: { status: "rejected", decided_at: now } } as any,
  );

  await store.admin_audit_log.insertOne({
    _id: randomId("aud"),
    actor_id: userId,
    actor_email: email,
    action: "staff.owner_setup",
    entity_type: "user",
    entity_id: userId,
    summary: `Set ${email} as the only Super Admin and removed access from ${others.length} other staff account(s)`,
    detail_json: JSON.stringify({ demoted: others.map((row) => row.email) }),
    created_at: now,
  } as any);

  await store.settings.updateOne(
    { _id: "owner_setup_version" },
    { $set: { value: markerValue } },
    { upsert: true },
  );
}

async function ensureIndexes(store: Store): Promise<void> {
  const marker = await store.settings.findOne({ _id: "indexes_version" });
  if (marker?.value === INDEX_VERSION) return;

  await store.users.createIndex({ email: 1 }, { unique: true });
  await store.sessions.createIndex({ user_id: 1 });
  await store.login_challenges.createIndex({ user_id: 1, created_at: 1 });
  await store.login_challenges.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });
  await store.addresses.createIndex({ user_id: 1 });
  await store.categories.createIndex({ slug: 1 }, { unique: true });
  await store.products.createIndex({ slug: 1 }, { unique: true });
  await store.products.createIndex({ category_id: 1 });
  await store.product_images.createIndex({ product_id: 1 });
  await store.product_variants.createIndex({ sku: 1 }, { unique: true });
  await store.product_variants.createIndex({ product_id: 1 });
  await store.carts.createIndex({ user_id: 1 }, { unique: true });
  await store.cart_items.createIndex({ cart_id: 1, variant_id: 1 }, { unique: true });
  await store.wishlist_items.createIndex({ user_id: 1, product_id: 1 }, { unique: true });
  await store.coupons.createIndex({ code: 1 }, { unique: true });
  await store.orders.createIndex({ number: 1 }, { unique: true });
  await store.orders.createIndex({ user_id: 1 });
  await store.order_items.createIndex({ order_id: 1 });
  await store.payments.createIndex({ provider_order_id: 1 }, { unique: true, partialFilterExpression: { provider_order_id: { $type: "string" } } });
  await store.payments.createIndex({ provider_payment_id: 1 }, { unique: true, partialFilterExpression: { provider_payment_id: { $type: "string" } } });
  await store.payments.createIndex({ order_id: 1 });
  await store.refunds.createIndex({ request_key: 1 }, { unique: true, partialFilterExpression: { request_key: { $type: "string" } } });
  await store.refunds.createIndex({ provider_refund_id: 1 }, { unique: true, partialFilterExpression: { provider_refund_id: { $type: "string" } } });
  await store.refunds.createIndex({ order_id: 1 });
  await store.refunds.createIndex({ status: 1, created_at: 1 });
  await store.claims.createIndex({ request_key: 1 }, { unique: true, partialFilterExpression: { request_key: { $type: "string" } } });
  await store.claims.createIndex({ status: 1, submitted_at: 1 });
  await store.claims.createIndex({ reference: 1 }, { unique: true });
  await store.reviews.createIndex({ product_id: 1, user_id: 1 }, { unique: true });
  await store.reviews.createIndex({ product_id: 1, status: 1 });
  await store.notifications.createIndex({ user_id: 1, created_at: 1 });
  await store.contact_messages.createIndex({ created_at: 1 });
  await store.webhook_events.createIndex({ provider: 1, event_id: 1 }, { unique: true });
  await store.idempotency_keys.createIndex({ _id: 1 });
  await store.order_status_history.createIndex({ order_id: 1, created_at: 1 });
  await store.admin_audit_log.createIndex({ created_at: -1, _id: -1 });
  await store.admin_audit_log.createIndex({ entity_type: 1, entity_id: 1 });
  await store.inventory_movements.createIndex({ variant_id: 1, created_at: 1 });
  await store.inventory_movements.createIndex({ reference_type: 1, reference_id: 1 });
  await store.signup_otp_challenges.createIndex({ user_id: 1, issued_at: 1 });
  await store.signup_otp_challenges.createIndex({ email: 1, issued_at: 1 });
  await store.password_reset_challenges.createIndex({ user_id: 1, issued_at: 1 });
  await store.password_reset_challenges.createIndex({ email: 1, issued_at: 1 });
  await store.device_tokens.createIndex({ token: 1 }, { unique: true });
  await store.device_tokens.createIndex({ user_id: 1 });
  await store.rate_limits.createIndex({ window_start: 1 });
  await store.banners.createIndex({ position: 1, created_at: -1 });
  await store.faqs.createIndex({ position: 1, created_at: -1 });
  await store.faqs.createIndex({ is_published: 1, position: 1, created_at: -1 });
  await store.pages.createIndex({ slug: 1 }, { unique: true });
  await store.campaigns.createIndex({ created_at: 1 });
  await store.production_batches.createIndex({ created_at: -1 });
  await store.production_batches.createIndex({ poured_on: 1, created_at: -1 });
  await store.production_batches.createIndex({ variant_id: 1 });

  // Admin list indexes: each one matches a `status`/`role`/flag equality and the
  // date range the list filters on, in the order the list sorts by. Without
  // them a filtered count and page have to scan the whole collection.
  await store.users.createIndex({ role: 1, created_at: 1 });
  await store.users.createIndex({ created_at: 1 });
  await store.orders.createIndex({ status: 1, created_at: 1 });
  await store.orders.createIndex({ created_at: 1 });
  await store.products.createIndex({ status: 1, created_at: 1 });
  await store.products.createIndex({ created_at: 1 });
  await store.categories.createIndex({ position: 1, name: 1 });
  await store.refunds.createIndex({ created_at: 1 });
  await store.claims.createIndex({ submitted_at: 1 });
  await store.reviews.createIndex({ status: 1, created_at: 1 });
  await store.reviews.createIndex({ created_at: 1 });
  await store.coupons.createIndex({ is_active: 1, created_at: 1 });
  await store.coupons.createIndex({ created_at: 1 });
  await store.payments.createIndex({ status: 1, created_at: 1 });
  await store.payments.createIndex({ created_at: 1 });
  await store.contact_messages.createIndex({ status: 1, created_at: 1 });
  await store.inventory_movements.createIndex({ created_at: -1, _id: -1 });
  await store.webhook_events.createIndex({ created_at: 1 });

  // The compound indexes above now cover these older single-field ones, so
  // drop them from databases created by earlier versions. dropIndex throws when
  // an index is already gone, so each drop is guarded.
  const dropIfPresent = async (name: string, spec: any) => {
    try {
      await store.db.collection(name).dropIndex(spec);
    } catch {
      // Index already absent (or never created by this version). Nothing to do.
    }
  };
  await dropIfPresent("products", { status: 1 });
  await dropIfPresent("orders", { status: 1 });
  await dropIfPresent("banners", { position: 1 });
  await dropIfPresent("faqs", { position: 1 });
  await dropIfPresent("admin_audit_log", { created_at: 1 });
  await dropIfPresent("inventory_movements", { created_at: 1 });

  await store.settings.updateOne(
    { _id: "indexes_version" },
    { $set: { value: INDEX_VERSION } },
    { upsert: true },
  );
}

async function seedCatalogue(store: Store): Promise<void> {
  // Never seed demo catalogue, coupons or content into a production database.
  if ((process.env.NODE_ENV ?? "").toLowerCase() === "production") return;
  const now = new Date().toISOString();
  const productCount = await store.products.countDocuments({});
  if (productCount > 0) return;

  // categories
  for (const category of seed.categories) {
    await store.categories.insertOne({
      _id: category.id,
      slug: category.slug,
      name: category.name,
      description: category.description ?? null,
      image_url: category.imageUrl ?? null,
      position: category.position,
      created_at: now,
    } as any);
  }

  for (const product of seed.products) {
    await store.products.insertOne({
      _id: product.id,
      slug: product.slug,
      name: product.name,
      tagline: product.tagline ?? null,
      description: product.description,
      category_id: product.categoryId ?? null,
      wax_type: product.waxType ?? null,
      wick_type: product.wickType ?? null,
      burn_time_hours: product.burnTimeHours ?? null,
      scent_notes: product.scentNotes ?? null,
      base_price: product.basePrice,
      compare_at_price: product.compareAtPrice ?? null,
      currency: "INR",
      status: "active",
      is_featured: product.isFeatured ? 1 : 0,
      rating_avg: 0,
      rating_count: 0,
      created_at: now,
      updated_at: now,
    } as any);
    await store.product_images.insertOne({
      _id: `img_${product.id}`,
      product_id: product.id,
      url: product.image,
      alt: product.imageAlt,
      position: 0,
    } as any);
    for (const [index, variant] of product.variants.entries()) {
      await store.product_variants.insertOne({
        _id: variant.id,
        product_id: product.id,
        sku: variant.sku,
        name: variant.name,
        price: variant.price,
        weight_grams: variant.weightGrams ?? null,
        stock: variant.stock,
        low_stock_threshold: variant.lowStockThreshold ?? 5,
        is_active: 1,
        position: index,
      } as any);
    }
  }

  for (const coupon of seed.coupons) {
    await store.coupons.insertOne({
      _id: coupon.id,
      code: coupon.code,
      description: coupon.description ?? null,
      type: coupon.type,
      value: coupon.value,
      min_subtotal: coupon.minSubtotal,
      max_discount: coupon.maxDiscount ?? null,
      usage_limit: coupon.usageLimit ?? null,
      per_customer_limit: (coupon as any).perCustomerLimit ?? 1,
      used_count: 0,
      starts_at: null,
      ends_at: null,
      is_active: 1,
      created_at: now,
    } as any);
  }

  // No seeded reviews: ratings come only from real verified purchases.

  // refresh ratings
  for (const product of seed.products) {
    const agg = await store.reviews
      .aggregate<{ avg: number; count: number }>([
        { $match: { product_id: product.id, status: "published" } },
        { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
      ])
      .toArray();
    const row = agg[0];
    await store.products.updateOne(
      { _id: product.id },
      { $set: { rating_avg: row?.avg ?? 0, rating_count: row?.count ?? 0 } },
    );
  }

  const adminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL;
  const adminPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    const hash = await hashPassword(adminPassword);
    await store.users.insertOne({
      _id: randomId("usr"),
      email: adminEmail.toLowerCase(),
      password_hash: hash,
      name: "Studio Admin",
      phone: null,
      role: "super_admin",
      created_at: now,
      updated_at: now,
      email_verified_at: now,
    } as any);
  }

  await store.settings.updateOne(
    { _id: "schema_version" },
    { $set: { value: "mongodb" } },
    { upsert: true },
  );
}

/**
 * Remove fake reviews that older versions of the seed inserted, and recompute
 * the affected product ratings so no fabricated testimonial remains.
 */
async function cleanupSeedReviews(store: Store): Promise<void> {
  const ids = ["rev_seed_1", "rev_seed_2", "rev_seed_3"];
  const existing = await store.reviews.find({ _id: { $in: ids } }).toArray();
  if (existing.length === 0) return;
  const productIds = [...new Set(existing.map((row: any) => row.product_id))];
  await store.reviews.deleteMany({ _id: { $in: ids } } as any);
  for (const productId of productIds) {
    const agg = await store.reviews
      .aggregate<{ avg: number; count: number }>([
        { $match: { product_id: productId, status: "published" } },
        { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
      ])
      .toArray();
    const row = agg[0];
    await store.products.updateOne(
      { _id: productId },
      { $set: { rating_avg: row?.avg ?? 0, rating_count: row?.count ?? 0 } },
    );
  }
}

/**
 * Demo accounts exist for local development and the automated suite only.
 *
 * They are never created implicitly (EW-01): `SEED_DEMO_ACCOUNTS=1` must be set,
 * every password must come from its environment variable, and a production
 * runtime refuses to create them at all. No password has a default in the
 * source, so reading this repository does not reveal a working login.
 */
const DEMO_ACCOUNTS = [
  { id: "usr_admin", email: "admin@emberandwick.in", name: "Studio Admin", phone: "+91 80 4718 2200", role: "super_admin", passwordEnv: "DEMO_ADMIN_PASSWORD" },
  { id: "usr_manager", email: "manager@emberandwick.in", name: "Studio Manager", phone: "+91 80 4718 2201", role: "super_admin", passwordEnv: "DEMO_MANAGER_PASSWORD" },
  { id: "usr_demo", email: "customer@example.com", name: "Aarav Menon", phone: "+91 98450 11223", role: "customer", passwordEnv: "DEMO_CUSTOMER_PASSWORD" },
] as const;

async function seedDemoAccounts(store: Store): Promise<void> {
  if ((process.env.SEED_DEMO_ACCOUNTS ?? "") !== "1") return;
  if ((process.env.NODE_ENV ?? "production") === "production") return;
  const schema = await store.settings.findOne({ _id: "schema_version" });
  if (!schema?.value) return;
  const now = new Date().toISOString();
  for (const account of DEMO_ACCOUNTS) {
    const existing = await store.users.findOne({ _id: account.id });
    if (existing) continue;
    const password = process.env[account.passwordEnv];
    // No fallback password: a missing or weak variable skips the account.
    if (!password || password.length < 8) continue;
    const hash = await hashPassword(password);
    await store.users.insertOne({
      _id: account.id,
      email: account.email,
      password_hash: hash,
      name: account.name,
      phone: account.phone,
      role: account.role,
      created_at: now,
      updated_at: now,
      email_verified_at: now,
    } as any);
  }
}
