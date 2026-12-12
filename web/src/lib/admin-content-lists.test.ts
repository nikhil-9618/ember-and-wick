import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Store } from "./db";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./test/mongo";
import {
  listAdminBatches,
  listAdminBanners,
  listAdminCampaigns,
  listAdminCollections,
  listAdminFaqs,
  listAdminReviews,
  listAdminShippingOrders,
  listAdminStaff,
} from "./services/admin-content-lists";
import { parseDateBound } from "./pagination";

/**
 * The CMS, review, shipping and staff lists page and filter in MongoDB.
 * Each test seeds more rows than one page and checks the boundary.
 */

let store: Store;

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T09:00:00.000Z`;

async function seedUser(id: string, role: string, createdAt: string) {
  await store.users.insertOne({
    _id: id,
    email: `${id}@example.com`,
    password_hash: "x",
    name: id,
    phone: null,
    role,
    created_at: createdAt,
    updated_at: createdAt,
    email_verified_at: null,
  } as any);
}

async function seedOrder(id: string, createdAt: string, status: string) {
  await store.orders.insertOne({
    _id: id,
    number: `EW-${id}`,
    user_id: null,
    email: `${id}@example.com`,
    status,
    payment_status: "paid",
    subtotal: 1000,
    discount: 0,
    shipping_fee: 0,
    tax: 0,
    total: 1000,
    currency: "INR",
    coupon_code: null,
    shipping_address_json: "{}",
    notes: null,
    tracking_number: null,
    carrier: null,
    placed_at: createdAt,
    paid_at: createdAt,
    shipped_at: null,
    delivered_at: null,
    cancelled_at: null,
    created_at: createdAt,
    updated_at: createdAt,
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

describe("listAdminBanners", () => {
  test("pages banners and filters by date", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await store.banners.insertOne({
        _id: `ban_${String(i).padStart(2, "0")}`,
        title: `Banner ${i}`,
        message: `Message ${i}`,
        href: null,
        position: i,
        is_active: 1,
        created_at: day((i % 28) + 1),
      } as any);
    }
    const first = await listAdminBanners({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.pages).toBe(2);
    expect(first.items).toHaveLength(25);
    expect((await listAdminBanners({ page: 2 })).items).toHaveLength(5);

    const ranged = await listAdminBanners({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(ranged.total).toBe(5);
  });
});

describe("listAdminCampaigns", () => {
  test("pages campaigns", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await store.campaigns.insertOne({
        _id: `cmp_${String(i).padStart(2, "0")}`,
        name: `Campaign ${i}`,
        subject: `Subject ${i}`,
        body: "Body copy",
        segment: "all_customers",
        status: i % 3 === 0 ? "sent" : "draft",
        sent_count: 0,
        failed_count: 0,
        error: null,
        sent_at: null,
        created_at: day((i % 28) + 1),
      } as any);
    }
    const first = await listAdminCampaigns({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.items).toHaveLength(25);
    expect((await listAdminCampaigns({ page: 2 })).items).toHaveLength(5);
  });
});

describe("listAdminCollections", () => {
  test("pages collections and counts products", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await store.categories.insertOne({
        _id: `cat_${String(i).padStart(2, "0")}`,
        slug: `cat-${i}`,
        name: `Collection ${i}`,
        description: null,
        image_url: null,
        position: i,
        created_at: day(i),
      } as any);
    }
    await store.products.insertOne({ _id: "prd_1", category_id: "cat_01" } as any);

    const first = await listAdminCollections({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.items).toHaveLength(25);
    const second = await listAdminCollections({ page: 2 });
    expect(second.items).toHaveLength(5);
    expect([...first.items, ...second.items].find((row) => row.id === "cat_01")?.productCount).toBe(1);
  });
});

describe("listAdminFaqs", () => {
  test("pages FAQs and filters drafts", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await store.faqs.insertOne({
        _id: `faq_${String(i).padStart(2, "0")}`,
        question: `Question ${i}?`,
        answer: "Answer",
        category: null,
        position: i,
        is_published: i % 2,
        created_at: day((i % 28) + 1),
        updated_at: day((i % 28) + 1),
      } as any);
    }
    expect((await listAdminFaqs({ page: 1 })).items).toHaveLength(25);
    expect((await listAdminFaqs({ page: 2 })).items).toHaveLength(5);
    expect((await listAdminFaqs({ published: true, perPage: 100 })).total).toBe(15);
    expect((await listAdminFaqs({ published: false, perPage: 100 })).total).toBe(15);
  });
});

describe("listAdminBatches", () => {
  test("pages batches and filters by pour day", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await store.production_batches.insertOne({
        _id: `bat_${String(i).padStart(2, "0")}`,
        code: `B-${i}`,
        product_id: "prd_1",
        variant_id: "var_1",
        quantity: 10,
        poured_on: `2026-12-${String((i % 28) + 1).padStart(2, "0")}`,
        cure_until: "2026-12-30",
        status: "curing",
        notes: null,
        released_at: null,
        created_at: day((i % 28) + 1),
      } as any);
    }
    expect((await listAdminBatches({ page: 1 })).items).toHaveLength(25);
    expect((await listAdminBatches({ page: 2 })).items).toHaveLength(5);

    const ranged = await listAdminBatches({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(ranged.total).toBe(5);
  });
});

describe("listAdminReviews", () => {
  test("pages reviews, filters by status and date and joins product and author", async () => {
    // One review per product and user: the collection has a unique index on that pair.
    for (let i = 1; i <= 30; i += 1) {
      await seedUser(`usr_r${i}`, "customer", day(1));
      await store.products.insertOne({
        _id: `prd_${i}`,
        slug: `candle-${i}`,
        name: `Candle ${i}`,
        status: "active",
        base_price: 1000,
        description: "x",
        created_at: day(1),
        updated_at: day(1),
      } as any);
      await store.reviews.insertOne({
        _id: `rev_${String(i).padStart(2, "0")}`,
        product_id: `prd_${i}`,
        user_id: `usr_r${i}`,
        rating: 5,
        title: `Title ${i}`,
        body: "Lovely",
        status: "pending",
        created_at: day((i % 28) + 1),
      } as any);
    }
    const first = await listAdminReviews({ status: "pending", page: 1 });
    expect(first.total).toBe(30);
    expect(first.items).toHaveLength(25);
    expect(first.items[0]).toMatchObject({ productName: expect.stringMatching(/^Candle /), author: expect.stringMatching(/^usr_r/) });
    expect((await listAdminReviews({ status: "pending", page: 2 })).items).toHaveLength(5);
  });
});

describe("listAdminShippingOrders", () => {
  test("pages each queue and filters by placed date", async () => {
    for (let i = 1; i <= 20; i += 1) await seedOrder(`ord_a_${String(i).padStart(2, "0")}`, day((i % 28) + 1), "paid");
    for (let i = 1; i <= 20; i += 1) await seedOrder(`ord_t_${String(i).padStart(2, "0")}`, day((i % 28) + 1), "shipped");

    const awaiting = await listAdminShippingOrders({ group: "awaiting", page: 1 });
    expect(awaiting.total).toBe(20);
    expect(awaiting.items).toHaveLength(20);

    const transit = await listAdminShippingOrders({ group: "transit", page: 1 });
    expect(transit.total).toBe(20);
    expect(transit.items.every((row) => row.status === "shipped")).toBe(true);

    const ranged = await listAdminShippingOrders({
      group: "awaiting",
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(ranged.total).toBeGreaterThan(0);
    expect(ranged.items.every((row) => row.created_at >= "2026-12-02" && row.created_at <= "2026-12-04T23:59:59.999Z")).toBe(true);
  });
});

describe("listAdminStaff", () => {
  test("pages staff and filters by join date", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await seedUser(`stf_${String(i).padStart(2, "0")}`, i % 2 ? "admin" : "product_manager", day((i % 28) + 1));
    }
    await seedUser("usr_customer", "customer", day(2));

    const first = await listAdminStaff({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.items).toHaveLength(25);
    expect((await listAdminStaff({ page: 2 })).items).toHaveLength(5);
    expect(first.items.every((row) => row.role !== "customer")).toBe(true);

    const ranged = await listAdminStaff({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(ranged.total).toBe(5);
  });
});
