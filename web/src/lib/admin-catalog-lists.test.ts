import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Store } from "./db";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./test/mongo";
import {
  getInventoryStats,
  getPaymentStats,
  getSupportCounts,
  listAdminCoupons,
  listAdminInventoryMovements,
  listAdminInventoryVariants,
  listAdminPayments,
  listAdminProducts,
  listAdminSupportMessages,
} from "./services/admin-catalog-lists";
import { listAdminClaims } from "./services/claims";
import { parseDateBound } from "./pagination";

/**
 * The paged admin catalog lists run their count, filters and skip/limit in the
 * database, so these tests use a real MongoDB and assert the page boundaries.
 */

let store: Store;

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T09:00:00.000Z`;

async function seedProduct(i: number, overrides: Record<string, unknown> = {}) {
  await store.products.insertOne({
    _id: `prd_${String(i).padStart(2, "0")}`,
    slug: `candle-${i}`,
    name: `Candle ${i}`,
    tagline: null,
    description: "A test candle",
    category_id: null,
    wax_type: null,
    wick_type: null,
    burn_time_hours: null,
    scent_notes: "cedar",
    base_price: 89900,
    compare_at_price: null,
    currency: "INR",
    status: "active",
    is_featured: 0,
    rating_avg: 0,
    rating_count: 0,
    created_at: day((i % 28) + 1),
    updated_at: day((i % 28) + 1),
    ...overrides,
  } as any);
}

async function seedVariant(i: number, stock: number, threshold = 5) {
  await store.product_variants.insertOne({
    _id: `var_${String(i).padStart(2, "0")}`,
    product_id: `prd_${String(i).padStart(2, "0")}`,
    sku: `SKU-${String(i).padStart(3, "0")}`,
    name: "200g",
    price: 10000,
    weight_grams: 200,
    stock,
    low_stock_threshold: threshold,
    is_active: 1,
    position: 0,
  } as any);
}

async function seedClaim(i: number) {
  await store.claims.insertOne({
    _id: `clm_${String(i).padStart(2, "0")}`,
    reference: `CLM-${String(i).padStart(3, "0")}`,
    type: "damaged_stock",
    variant_id: null,
    order_number: null,
    quantity: 1,
    amount: 0,
    resolution: "write_off",
    description: `Claim ${i}`,
    evidence_note: null,
    status: i % 3 === 0 ? "approved" : "submitted",
    submitted_by: "usr_admin",
    submitted_at: day((i % 28) + 1),
    decided_by: null,
    decided_at: null,
    decision_note: null,
    request_key: null,
    updated_at: day((i % 28) + 1),
  } as any);
}

async function seedPayment(i: number, status: string, amount: number) {
  await store.payments.insertOne({
    _id: `pay_${String(i).padStart(2, "0")}`,
    order_id: `ord_pay_${String(i).padStart(2, "0")}`,
    provider: "test",
    provider_order_id: `order_${i}`,
    provider_payment_id: `pay_${i}`,
    amount,
    currency: "INR",
    status,
    method: null,
    error_code: null,
    error_description: null,
    created_at: day((i % 28) + 1),
    updated_at: day((i % 28) + 1),
  } as any);
}

beforeAll(async () => {
  store = await startTestDatabase();
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await clearTestDatabase(store);
});

describe("listAdminProducts", () => {
  test("pages products and filters by status, search and date", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await seedProduct(i, { status: i % 4 === 0 ? "draft" : "active" });
    }

    const first = await listAdminProducts({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.pages).toBe(2);
    expect(first.items).toHaveLength(25);

    const second = await listAdminProducts({ page: 2 });
    expect(second.items).toHaveLength(5);

    const drafts = await listAdminProducts({ status: "draft", perPage: 100 });
    expect(drafts.total).toBe(7);

    const search = await listAdminProducts({ q: "Candle 7" , perPage: 100 });
    expect(search.total).toBe(1);
    expect(search.items[0]?.name).toBe("Candle 7");

    const range = await listAdminProducts({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(range.total).toBe(5);
  });
});

describe("inventory lists", () => {
  test("pages variants, keeps stats and pages movements by date", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await seedProduct(i);
      await seedVariant(i, i % 10 === 0 ? 0 : i % 3 === 0 ? 2 : 40);
    }

    const stats = await getInventoryStats();
    expect(stats.variants).toBe(30);
    expect(stats.outCount).toBe(3);
    expect(stats.lowCount).toBe(12); // 3 out of stock + 9 with two units

    const first = await listAdminInventoryVariants({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.items).toHaveLength(25);

    const second = await listAdminInventoryVariants({ page: 2 });
    expect(second.items).toHaveLength(5);

    const low = await listAdminInventoryVariants({ lowOnly: true, perPage: 100 });
    expect(low.total).toBe(12);
    expect(low.items.every((row) => row.stock <= row.threshold)).toBe(true);

    for (let i = 1; i <= 30; i += 1) {
      await store.inventory_movements.insertOne({
        _id: `mov_${String(i).padStart(2, "0")}`,
        variant_id: `var_${String(i).padStart(2, "0")}`,
        delta: 5,
        reason: "manual_adjustment",
        note: `Movement ${i}`,
        actor_id: "usr_admin",
        created_at: day((i % 28) + 1),
      } as any);
    }

    const moves = await listAdminInventoryMovements({ page: 1 });
    expect(moves.total).toBe(30);
    expect(moves.items).toHaveLength(25);
    expect((await listAdminInventoryMovements({ page: 2 })).items).toHaveLength(5);

    const ranged = await listAdminInventoryMovements({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(ranged.total).toBe(5);
  });
});

describe("listAdminCoupons", () => {
  test("pages and filters coupons", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await store.coupons.insertOne({
        _id: `cpn_${String(i).padStart(2, "0")}`,
        code: `SAVE${i}`,
        description: null,
        type: "percent",
        value: 10,
        min_subtotal: 0,
        max_discount: null,
        usage_limit: null,
        per_customer_limit: 1,
        used_count: 0,
        starts_at: null,
        ends_at: null,
        is_active: i % 2,
        created_at: day((i % 28) + 1),
      } as any);
    }

    const first = await listAdminCoupons({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.items).toHaveLength(25);
    expect((await listAdminCoupons({ page: 2 })).items).toHaveLength(5);

    expect((await listAdminCoupons({ active: true, perPage: 100 })).total).toBe(15);
    expect((await listAdminCoupons({ active: false, perPage: 100 })).total).toBe(15);
    expect((await listAdminCoupons({ q: "SAVE7", perPage: 100 })).total).toBe(1);

    const ranged = await listAdminCoupons({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(ranged.total).toBe(5);
  });
});

describe("listAdminClaims", () => {
  test("pages claims and filters by status and date", async () => {
    for (let i = 1; i <= 30; i += 1) await seedClaim(i);

    const first = await listAdminClaims({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.items).toHaveLength(25);
    expect((await listAdminClaims({ page: 2 })).items).toHaveLength(5);

    const approved = await listAdminClaims({ status: "approved", perPage: 100 });
    expect(approved.total).toBe(10);

    const ranged = await listAdminClaims({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(ranged.total).toBe(5);
  });
});

describe("listAdminPayments", () => {
  test("pages payments, filters by status and totals every payment", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await store.orders.insertOne({
        _id: `ord_pay_${String(i).padStart(2, "0")}`,
        number: `EW-PAY-${i}`,
        user_id: null,
        email: "buyer@example.com",
        status: "paid",
        payment_status: "paid",
        subtotal: 10000,
        discount: 0,
        shipping_fee: 0,
        tax: 0,
        total: 10000,
        currency: "INR",
        coupon_code: null,
        shipping_address_json: "{}",
        notes: null,
        tracking_number: null,
        carrier: null,
        placed_at: day((i % 28) + 1),
        paid_at: day((i % 28) + 1),
        shipped_at: null,
        delivered_at: null,
        cancelled_at: null,
        created_at: day((i % 28) + 1),
        updated_at: day((i % 28) + 1),
      } as any);
      await seedPayment(i, i % 3 === 0 ? "failed" : "captured", 10000);
    }

    const first = await listAdminPayments({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.items).toHaveLength(25);
    expect(first.items[0]).toMatchObject({ order_number: expect.stringMatching(/^EW-PAY-/) });
    expect((await listAdminPayments({ page: 2 })).items).toHaveLength(5);

    const failed = await listAdminPayments({ status: "failed", perPage: 100 });
    expect(failed.total).toBe(10);

    const stats = await getPaymentStats();
    expect(stats.capturedCount).toBe(20);
    expect(stats.capturedAmount).toBe(20 * 10000);
    expect(stats.failedCount).toBe(10);
  });
});

describe("listAdminSupportMessages", () => {
  test("pages messages, counts statuses and filters by date", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await store.contact_messages.insertOne({
        _id: `msg_${String(i).padStart(2, "0")}`,
        name: `Sender ${i}`,
        email: `sender${i}@example.com`,
        subject: `Question ${i}`,
        message: "Where is my order?",
        status: i % 3 === 0 ? "archived" : i % 2 === 0 ? "read" : "new",
        created_at: day((i % 28) + 1),
      } as any);
    }

    const counts = await getSupportCounts();
    expect(counts).toMatchObject({ new: 10, read: 10, archived: 10 });

    const all = await listAdminSupportMessages({ page: 1 });
    expect(all.total).toBe(30);
    expect(all.items).toHaveLength(25);
    expect((await listAdminSupportMessages({ page: 2 })).items).toHaveLength(5);

    const fresh = await listAdminSupportMessages({ status: "new", perPage: 100 });
    expect(fresh.total).toBe(10);

    const ranged = await listAdminSupportMessages({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(ranged.total).toBe(5);
  });
});
