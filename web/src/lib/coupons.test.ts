import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Store } from "./db";
import { ApiError } from "./errors";
import { addToCart } from "./services/cart";
import { createOrder, releaseOrder } from "./services/checkout";
import { clearTestDatabase, restoreEnv, startTestDatabase, stopTestDatabase } from "./test/mongo";

/**
 * EW-10 through the real checkout transaction.
 *
 * `createOrder` is the service the checkout route calls. It re-checks the coupon
 * inside the order transaction and increments the per-customer counter in the
 * same atomic write, so these tests prove the limit holds on the write path and
 * not just in the read-time quote. Payment mode is the explicit `test` provider
 * (EW-02), so no provider call is made.
 */

const ADDRESS = {
  fullName: "Aarav Menon",
  phone: "+91 98450 11223",
  line1: "14 Sankey Road",
  city: "Bengaluru",
  state: "Karnataka",
  postalCode: "560080",
};

const savedEnv: Record<string, string | undefined> = {};
let store: Store;
let sequence = 0;

beforeAll(async () => {
  for (const name of ["MONGODB_URI", "MONGODB_DB", "PAYMENT_PROVIDER", "ALLOW_TEST_PAYMENTS", "NODE_ENV", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"]) {
    savedEnv[name] = process.env[name];
  }
  store = await startTestDatabase();
  // `@types/node` marks NODE_ENV readonly; the explicit test payment mode needs
  // the documented `development` value (EW-02 fails closed otherwise).
  (process.env as Record<string, string | undefined>).NODE_ENV = "development";
  process.env.PAYMENT_PROVIDER = "test";
  process.env.ALLOW_TEST_PAYMENTS = "1";
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
}, 120_000);

afterAll(async () => {
  restoreEnv(savedEnv);
  await stopTestDatabase();
}, 60_000);

beforeEach(async () => {
  await clearTestDatabase(store);
});

async function seedCatalogue() {
  const now = new Date().toISOString();
  const id = `catalogue_${++sequence}`;
  const userId = `usr_${id}`;
  const productId = `prd_${id}`;
  const variantId = `var_${id}`;
  await store.users.insertOne({
    _id: userId,
    email: `buyer-${id}@example.com`,
    password_hash: "not-a-real-hash",
    name: "Aarav Menon",
    phone: null,
    role: "customer",
    created_at: now,
    updated_at: now,
    email_verified_at: now,
  } as any);
  await store.products.insertOne({
    _id: productId,
    slug: `candle-${id}`,
    name: "Cedar & Vanilla",
    tagline: null,
    description: "Coconut wax candle",
    category_id: null,
    wax_type: "coconut",
    wick_type: "wood",
    burn_time_hours: 45,
    scent_notes: "cedar, vanilla",
    base_price: 90_000,
    compare_at_price: null,
    currency: "INR",
    status: "active",
    is_featured: 0,
    rating_avg: 0,
    rating_count: 0,
    created_at: now,
    updated_at: now,
  } as any);
  await store.product_variants.insertOne({
    _id: variantId,
    product_id: productId,
    sku: `SKU-${id}`,
    name: "200g",
    price: 90_000,
    weight_grams: 200,
    stock: 50,
    low_stock_threshold: 5,
    is_active: 1,
    position: 0,
  } as any);
  return { userId, email: `buyer-${id}@example.com`, variantId };
}

async function seedCoupon(code: string, perCustomerLimit: number | null, usageLimit: number | null = null) {
  const now = new Date().toISOString();
  const id = `cpn_${code.toLowerCase()}_${++sequence}`;
  await store.coupons.insertOne({
    _id: id,
    code: code.toUpperCase(),
    description: "Ten percent off",
    type: "fixed",
    value: 10_000,
    min_subtotal: 0,
    max_discount: null,
    usage_limit: usageLimit,
    per_customer_limit: perCustomerLimit,
    starts_at: null,
    ends_at: null,
    is_active: 1,
    used_count: 0,
    created_at: now,
  } as any);
  return id;
}

async function placeOrder(fixture: { userId: string; email: string; variantId: string }, couponCode: string) {
  await addToCart(fixture.userId, fixture.variantId, 1);
  return createOrder(fixture.userId, fixture.email, { address: ADDRESS, couponCode });
}

describe("per-customer coupon limit", () => {
  test("a single-use coupon is accepted once and refused on the next order", async () => {
    const fixture = await seedCatalogue();
    await seedCoupon("WELCOME", 1);

    const first = await placeOrder(fixture, "WELCOME");
    expect(first.order.discount).toBe(10_000);
    expect(first.order.couponCode).toBe("WELCOME");
    expect(first.order.total).toBe(90_000 - 10_000 + 7_900);
    expect(first.payment.provider).toBe("test");

    const coupon = (await store.coupons.findOne({ code: "WELCOME" })) as any;
    expect(coupon.used_count).toBe(1);
    const redemption = (await store.coupon_redemptions.findOne({ coupon_id: coupon._id })) as any;
    expect(redemption.used).toBe(1);
    expect(redemption.user_id).toBe(fixture.userId);

    const error = await placeOrder(fixture, "WELCOME").catch((thrown) => thrown);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).message).toBe(
      "You have already used this coupon the maximum number of times.",
    );

    // The rejected attempt left no trace: one order, one use.
    expect(await store.orders.countDocuments({ user_id: fixture.userId })).toBe(1);
    expect(((await store.coupons.findOne({ code: "WELCOME" })) as any).used_count).toBe(1);
    expect(((await store.coupon_redemptions.findOne({ coupon_id: coupon._id })) as any).used).toBe(1);
    expect((await store.product_variants.findOne({ _id: fixture.variantId })) as any).toMatchObject({
      stock: 49,
    });
  });

  test("cancelling the unpaid order releases the customer's allowance", async () => {
    const fixture = await seedCatalogue();
    await seedCoupon("WELCOME", 1);

    const first = await placeOrder(fixture, "WELCOME");
    const seeded = (await store.coupons.findOne({ code: "WELCOME" })) as any;
    expect(((await store.coupon_redemptions.findOne({ coupon_id: seeded._id })) as any).used).toBe(1);

    await releaseOrder(first.order.id, "cancelled", { reason: "Payment window expired" });

    const coupon = (await store.coupons.findOne({ code: "WELCOME" })) as any;
    expect(coupon.used_count).toBe(0);
    expect(((await store.coupon_redemptions.findOne({ coupon_id: coupon._id })) as any).used).toBe(0);

    const second = await placeOrder(fixture, "WELCOME");
    expect(second.order.discount).toBe(10_000);
    expect(((await store.coupons.findOne({ code: "WELCOME" })) as any).used_count).toBe(1);
    expect(((await store.coupon_redemptions.findOne({ coupon_id: coupon._id })) as any).used).toBe(1);
  });

  test("a coupon without a per-customer limit can be used repeatedly", async () => {
    const fixture = await seedCatalogue();
    await seedCoupon("EVERYDAY", null);

    const first = await placeOrder(fixture, "EVERYDAY");
    const second = await placeOrder(fixture, "EVERYDAY");

    expect(first.order.discount).toBe(10_000);
    expect(second.order.discount).toBe(10_000);
    const coupon = (await store.coupons.findOne({ code: "EVERYDAY" })) as any;
    expect(coupon.used_count).toBe(2);
    expect(await store.coupon_redemptions.countDocuments({ coupon_id: coupon._id })).toBe(0);
  });

  test("two customers racing for the last global use cannot both get it", async () => {
    const first = await seedCatalogue();
    const second = await seedCatalogue();
    await seedCoupon("ONCE", null, 1);

    const results = await Promise.allSettled([
      placeOrder(first, "ONCE"),
      placeOrder(second, "ONCE"),
    ]);

    const succeeded = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected") as PromiseRejectedResult[];
    expect(succeeded).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(ApiError);
    expect((rejected[0]!.reason as ApiError).message).toMatch(
      /That coupon (has reached its usage limit|just reached its usage limit)\./,
    );
    expect(((await store.coupons.findOne({ code: "ONCE" })) as any).used_count).toBe(1);
    expect(await store.orders.countDocuments({})).toBe(1);
  });
});
