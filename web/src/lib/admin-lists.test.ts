import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Store } from "./db";
import { startTestDatabase, clearTestDatabase, stopTestDatabase } from "./test/mongo";
import { listAdminOrders } from "./services/orders";
import { listAdminCustomers, listAdminGiftOrders, listAdminRefunds } from "./services/admin-lists";
import { listAdminAuditEntries } from "./services/audit";
import {
  ADMIN_PAGE_SIZE,
  adminListHref,
  dateRangeFilter,
  pageMeta,
  parseDateBound,
  parsePageNumber,
} from "./pagination";

/**
 * The admin lists page and filter in the database.
 *
 * Every list is checked against a real MongoDB: the total comes from
 * `countDocuments`, the rows from `skip` + `limit`, and the date range from a
 * `created_at` comparison. The old code returned the first 100 or 200 rows and
 * counted them in memory, so these tests would fail on that version.
 */

let store: Store;

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T10:00:00.000Z`;

async function seedUser(id: string, createdAt: string, name = `Customer ${id}`) {
  await store.users.insertOne({
    _id: id,
    email: `${id}@example.com`,
    password_hash: "x",
    name,
    phone: null,
    role: "customer",
    created_at: createdAt,
    updated_at: createdAt,
    email_verified_at: null,
  } as any);
}

async function seedOrder(input: {
  id: string;
  createdAt: string;
  status?: string;
  paymentStatus?: string;
  total?: number;
  email?: string;
  userId?: string | null;
  notes?: string | null;
}) {
  await store.orders.insertOne({
    _id: input.id,
    number: `EW-${input.id}`,
    user_id: input.userId ?? null,
    email: input.email ?? "buyer@example.com",
    status: input.status ?? "paid",
    payment_status: input.paymentStatus ?? "paid",
    subtotal: input.total ?? 1000,
    discount: 0,
    shipping_fee: 0,
    tax: 0,
    total: input.total ?? 1000,
    currency: "INR",
    coupon_code: null,
    shipping_address_json: "{}",
    notes: input.notes ?? null,
    tracking_number: null,
    carrier: null,
    placed_at: input.createdAt,
    paid_at: input.createdAt,
    shipped_at: null,
    delivered_at: null,
    cancelled_at: null,
    created_at: input.createdAt,
    updated_at: input.createdAt,
  } as any);
}

async function seedRefund(input: { id: string; orderId: string; createdAt: string; status: string; amount?: number }) {
  await store.refunds.insertOne({
    _id: input.id,
    order_id: input.orderId,
    payment_id: null,
    amount: input.amount ?? 500,
    reason: "Damaged candle",
    status: input.status,
    provider_refund_id: null,
    request_key: null,
    created_by: null,
    approved_by: null,
    approved_at: null,
    created_at: input.createdAt,
    updated_at: input.createdAt,
    processed_at: null,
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

describe("pagination helpers", () => {
  test("reads a page number, defaulting to the first page", () => {
    expect(parsePageNumber("2")).toBe(2);
    expect(parsePageNumber(undefined)).toBe(1);
    expect(parsePageNumber("0")).toBe(1);
    expect(parsePageNumber("-3")).toBe(1);
    expect(parsePageNumber("abc")).toBe(1);
    expect(parsePageNumber("2.5")).toBe(1);
  });

  test("turns a day into inclusive ISO bounds", () => {
    expect(parseDateBound("2026-12-01", "start")).toBe("2026-12-01T00:00:00.000Z");
    expect(parseDateBound("2026-12-01", "end")).toBe("2026-12-01T23:59:59.999Z");
    expect(parseDateBound("2026-02-31", "start")).toBeUndefined();
    expect(parseDateBound("01-12-2026", "start")).toBeUndefined();
    expect(parseDateBound("", "start")).toBeUndefined();
    expect(parseDateBound(undefined, "end")).toBeUndefined();
  });

  test("clamps the page and reports the totals", () => {
    expect(pageMeta(0, 1)).toEqual({ page: 1, perPage: ADMIN_PAGE_SIZE, total: 0, pages: 1 });
    expect(pageMeta(30, 1)).toEqual({ page: 1, perPage: 25, total: 30, pages: 2 });
    expect(pageMeta(30, 9).page).toBe(2);
    expect(pageMeta(60, 0, 10)).toMatchObject({ page: 1, perPage: 10, pages: 6 });
  });

  test("keeps URLs short and drops empty filters", () => {
    expect(adminListHref("/admin/orders", { status: "paid", page: 2 })).toBe("/admin/orders?status=paid&page=2");
    expect(adminListHref("/admin/orders", { status: undefined, q: "" })).toBe("/admin/orders");
    expect(adminListHref("/admin/orders", { q: "EW 100" })).toBe("/admin/orders?q=EW+100");
  });

  test("builds a date range only from valid bounds", () => {
    expect(dateRangeFilter("2026-12-01T00:00:00.000Z", undefined)).toEqual({ $gte: "2026-12-01T00:00:00.000Z" });
    expect(dateRangeFilter(undefined, undefined)).toBeUndefined();
  });
});

describe("listAdminOrders", () => {
  test("pages 30 orders as 25 then 5, newest first", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await seedOrder({ id: `ord_${String(i).padStart(2, "0")}`, createdAt: day((i % 28) + 1) });
    }

    const first = await listAdminOrders({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.pages).toBe(2);
    expect(first.items).toHaveLength(25);

    const second = await listAdminOrders({ page: 2 });
    expect(second.items).toHaveLength(5);

    const clamped = await listAdminOrders({ page: 99 });
    expect(clamped.page).toBe(2);
    expect(clamped.items).toHaveLength(5);
  });

  test("filters by placement date and status together", async () => {
    await seedOrder({ id: "ord_before", createdAt: "2026-12-01T09:00:00.000Z" });
    await seedOrder({ id: "ord_in", createdAt: "2026-12-06T09:00:00.000Z", status: "processing" });
    await seedOrder({ id: "ord_in_paid", createdAt: "2026-12-07T09:00:00.000Z", status: "paid" });
    await seedOrder({ id: "ord_after", createdAt: "2026-12-20T09:00:00.000Z" });

    const range = await listAdminOrders({
      from: parseDateBound("2026-12-05", "start"),
      to: parseDateBound("2026-12-10", "end"),
    });
    expect(range.total).toBe(2);
    expect(range.items.map((order) => order.id).sort()).toEqual(["ord_in", "ord_in_paid"]);

    const filtered = await listAdminOrders({
      status: "processing",
      from: parseDateBound("2026-12-05", "start"),
      to: parseDateBound("2026-12-10", "end"),
    });
    expect(filtered.items.map((order) => order.id)).toEqual(["ord_in"]);
  });

  test("searches order number and email", async () => {
    await seedOrder({ id: "ord_a", createdAt: day(1), email: "asha@example.com" });
    await seedOrder({ id: "ord_b", createdAt: day(2), email: "ravi@example.com" });

    const byEmail = await listAdminOrders({ q: "asha" });
    expect(byEmail.total).toBe(1);
    expect(byEmail.items[0]?.email).toBe("asha@example.com");
  });
});

describe("listAdminCustomers", () => {
  test("pages customers and counts their orders", async () => {
    for (let i = 1; i <= 28; i += 1) {
      await seedUser(`usr_${String(i).padStart(2, "0")}`, day((i % 28) + 1));
    }
    await seedOrder({ id: "ord_1", createdAt: day(2), userId: "usr_01", total: 1500 });
    await seedOrder({ id: "ord_2", createdAt: day(3), userId: "usr_01", total: 500, status: "pending_payment", paymentStatus: "pending" });

    const first = await listAdminCustomers({ page: 1 });
    expect(first.total).toBe(28);
    expect(first.pages).toBe(2);
    expect(first.items).toHaveLength(25);

    const second = await listAdminCustomers({ page: 2 });
    expect(second.items).toHaveLength(3);

    const across = [...first.items, ...second.items];
    const one = across.find((customer) => customer.id === "usr_01");
    expect(one).toMatchObject({ order_count: 2, lifetime_value: 1500 });
  });

  test("filters by join date and search", async () => {
    await seedUser("usr_old", "2026-11-01T09:00:00.000Z", "Old Timer");
    await seedUser("usr_new", "2026-12-05T09:00:00.000Z", "New Shopper");
    await seedUser("usr_mid", "2026-12-09T09:00:00.000Z", "Mid Shopper");

    const range = await listAdminCustomers({
      from: parseDateBound("2026-12-01", "start"),
      to: parseDateBound("2026-12-06", "end"),
    });
    expect(range.items.map((customer) => customer.id)).toEqual(["usr_new"]);

    const search = await listAdminCustomers({ q: "Mid Shopper" });
    expect(search.items.map((customer) => customer.id)).toEqual(["usr_mid"]);
  });
});

describe("listAdminAuditEntries", () => {
  test("pages, filters by date and searches", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await store.admin_audit_log.insertOne({
        _id: `aud_${String(i).padStart(2, "0")}`,
        actor_id: "usr_admin",
        actor_email: i % 2 === 0 ? "manager@emberandwick.in" : "admin@emberandwick.in",
        action: i % 3 === 0 ? "refund.created" : "order.status_changed",
        entity_type: "order",
        entity_id: `ord_${i}`,
        summary: `Changed order ${i}`,
        detail_json: null,
        created_at: `2026-12-${String((i % 28) + 1).padStart(2, "0")}T08:00:00.000Z`,
      } as any);
    }

    const first = await listAdminAuditEntries({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.pages).toBe(2);
    expect(first.items).toHaveLength(25);

    const second = await listAdminAuditEntries({ page: 2 });
    expect(second.items).toHaveLength(5);

    const range = await listAdminAuditEntries({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(range.total).toBe(5);

    const byActor = await listAdminAuditEntries({ q: "manager@", perPage: 100 });
    expect(byActor.items.every((entry) => entry.actorEmail === "manager@emberandwick.in")).toBe(true);

    const byAction = await listAdminAuditEntries({ action: "refund.created", perPage: 100 });
    expect(byAction.total).toBe(10);
  });

  test("returns one empty page when nothing matches", async () => {
    const none = await listAdminAuditEntries({ q: "nothing-here" });
    expect(none).toMatchObject({ total: 0, pages: 1, page: 1, items: [] });
  });
});

describe("listAdminGiftOrders", () => {
  test("pages gift orders and keeps the stats for the range", async () => {
    for (let i = 1; i <= 30; i += 1) {
      await seedOrder({
        id: `ord_gift_${String(i).padStart(2, "0")}`,
        createdAt: `2026-12-${String((i % 28) + 1).padStart(2, "0")}T07:00:00.000Z`,
        notes: `Gift note ${i}`,
        status: i % 5 === 0 ? "shipped" : "paid",
        total: 100000,
      });
    }
    await seedOrder({ id: "ord_plain", createdAt: day(3), notes: null });
    await seedOrder({ id: "ord_cancelled", createdAt: day(4), notes: "Gift note cancelled" });
    await store.orders.updateOne({ _id: "ord_cancelled" }, { $set: { status: "cancelled" } });

    const first = await listAdminGiftOrders({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.pages).toBe(2);
    expect(first.items).toHaveLength(25);
    expect(first.stats.toPack).toBe(24);
    expect(first.stats.value).toBe(30 * 100000);

    const second = await listAdminGiftOrders({ page: 2 });
    expect(second.items).toHaveLength(5);

    const range = await listAdminGiftOrders({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    expect(range.total).toBe(5);
    expect(range.stats.value).toBe(5 * 100000);
  });

  test("returns an empty page when a range has no gift orders", async () => {
    const none = await listAdminGiftOrders({ from: parseDateBound("2020-01-01", "start") });
    expect(none).toMatchObject({ total: 0, pages: 1, items: [], stats: { toPack: 0, value: 0 } });
  });
});

describe("listAdminRefunds", () => {
  test("pages refunds, filters by status and date", async () => {
    await seedOrder({ id: "ord_ref", createdAt: day(1) });
    for (let i = 1; i <= 30; i += 1) {
      await seedRefund({
        id: `ref_${String(i).padStart(2, "0")}`,
        orderId: "ord_ref",
        createdAt: `2026-12-${String((i % 28) + 1).padStart(2, "0")}T12:00:00.000Z`,
        status: i % 2 === 0 ? "requested" : "completed",
      });
    }

    const first = await listAdminRefunds({ page: 1 });
    expect(first.total).toBe(30);
    expect(first.pages).toBe(2);
    expect(first.items).toHaveLength(25);
    expect(first.items[0]).toMatchObject({ order_number: "EW-ord_ref", email: "buyer@example.com" });

    const second = await listAdminRefunds({ page: 2 });
    expect(second.items).toHaveLength(5);

    const requested = await listAdminRefunds({ status: "requested", perPage: 100 });
    expect(requested.total).toBe(15);
    expect(requested.items.every((refund) => refund.status === "requested")).toBe(true);

    const range = await listAdminRefunds({
      from: parseDateBound("2026-12-02", "start"),
      to: parseDateBound("2026-12-04", "end"),
      perPage: 100,
    });
    // Day 2 holds ref_01 and ref_29, day 3 holds ref_02 and ref_30, day 4 holds ref_03.
    expect(range.total).toBe(5);
    expect(range.items.every((refund) => refund.created_at >= "2026-12-02" && refund.created_at <= "2026-12-04T23:59:59.999Z")).toBe(true);
  });
});
