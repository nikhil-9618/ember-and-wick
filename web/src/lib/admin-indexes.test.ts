import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Document } from "mongodb";
import type { Store } from "./db";
import { startTestDatabase, stopTestDatabase } from "./test/mongo";

/**
 * The admin date and status filters must be served by an index.
 *
 * Each case below is the exact filter and sort an admin list builds. The test
 * checks two things against a real MongoDB: the collection has an index on that
 * key, and the query planner picks an index instead of scanning the collection.
 */

const FROM = "2026-12-01T00:00:00.000Z";
const TO = "2026-12-31T23:59:59.999Z";
const RANGE = { $gte: FROM, $lte: TO };

interface ListCase {
  list: string;
  collection: string;
  index: Document;
  filter: Document;
  sort: Document;
  /** A range on the leading field cannot also order by the second field. */
  blockingSort?: boolean;
}

const CASES: ListCase[] = [
  { list: "orders", collection: "orders", index: { status: 1, created_at: 1 }, filter: { status: "paid", created_at: RANGE }, sort: { created_at: -1 } },
  { list: "shipping", collection: "orders", index: { status: 1, created_at: 1 }, filter: { status: { $in: ["paid", "processing", "packed"] }, created_at: RANGE }, sort: { created_at: 1 } },
  { list: "gifting", collection: "orders", index: { created_at: 1 }, filter: { notes: { $nin: [null, ""] }, status: { $nin: ["cancelled"] }, created_at: RANGE }, sort: { created_at: -1 } },
  { list: "reports", collection: "orders", index: { created_at: 1 }, filter: { created_at: RANGE }, sort: { created_at: 1 } },
  { list: "customers", collection: "users", index: { role: 1, created_at: 1 }, filter: { role: "customer", created_at: RANGE }, sort: { created_at: -1 } },
  { list: "staff", collection: "users", index: { created_at: 1 }, filter: { role: { $nin: ["customer"] }, created_at: RANGE }, sort: { created_at: 1 } },
  { list: "products", collection: "products", index: { status: 1, created_at: 1 }, filter: { status: "active", created_at: RANGE }, sort: { created_at: -1 } },
  { list: "collections", collection: "categories", index: { position: 1, name: 1 }, filter: { created_at: RANGE }, sort: { position: 1, name: 1 } },
  { list: "refunds", collection: "refunds", index: { status: 1, created_at: 1 }, filter: { status: "requested", created_at: RANGE }, sort: { created_at: -1 } },
  { list: "claims", collection: "claims", index: { status: 1, submitted_at: 1 }, filter: { status: "submitted", submitted_at: RANGE }, sort: { submitted_at: -1 } },
  { list: "reviews", collection: "reviews", index: { status: 1, created_at: 1 }, filter: { status: "pending", created_at: RANGE }, sort: { created_at: -1 } },
  { list: "banners", collection: "banners", index: { position: 1, created_at: -1 }, filter: { created_at: RANGE }, sort: { position: 1, created_at: -1 } },
  { list: "campaigns", collection: "campaigns", index: { created_at: 1 }, filter: { created_at: RANGE }, sort: { created_at: -1 } },
  { list: "faqs", collection: "faqs", index: { is_published: 1, position: 1, created_at: -1 }, filter: { is_published: 1, created_at: RANGE }, sort: { position: 1, created_at: -1 } },
  { list: "production batches", collection: "production_batches", index: { poured_on: 1, created_at: -1 }, filter: { poured_on: { $gte: "2026-12-01", $lte: "2026-12-31" } }, sort: { created_at: -1 }, blockingSort: true },
  { list: "coupons", collection: "coupons", index: { is_active: 1, created_at: 1 }, filter: { is_active: 1, created_at: RANGE }, sort: { created_at: -1 } },
  { list: "payments", collection: "payments", index: { status: 1, created_at: 1 }, filter: { status: "captured", created_at: RANGE }, sort: { created_at: -1 } },
  { list: "support", collection: "contact_messages", index: { status: 1, created_at: 1 }, filter: { status: "new", created_at: RANGE }, sort: { created_at: -1 } },
  { list: "audit", collection: "admin_audit_log", index: { created_at: -1, _id: -1 }, filter: { created_at: RANGE }, sort: { created_at: -1, _id: -1 } },
  { list: "inventory movements", collection: "inventory_movements", index: { created_at: -1, _id: -1 }, filter: { created_at: RANGE }, sort: { created_at: -1, _id: -1 } },
];

let store: Store;

beforeAll(async () => {
  store = await startTestDatabase();
  // Enough rows that the planner can compare the index against a full scan.
  for (const name of new Set(CASES.map((item) => item.collection))) {
    const rows = Array.from({ length: 200 }, (_, i) => ({
      _id: `${name}_${i}`,
      created_at: `2026-12-${String((i % 28) + 1).padStart(2, "0")}T10:00:00.000Z`,
      submitted_at: `2026-12-${String((i % 28) + 1).padStart(2, "0")}T10:00:00.000Z`,
      poured_on: `2026-12-${String((i % 28) + 1).padStart(2, "0")}`,
      status: ["paid", "requested", "pending", "captured", "new", "submitted"][i % 6],
      role: i % 2 === 0 ? "customer" : "super_admin",
      position: i,
      name: `Row ${i}`,
      number: `EW-${i}`,
      slug: `row-${i}`,
      code: `CODE${i}`,
      email: `row${i}@example.com`,
      reference: `REF-${i}`,
      product_id: `prd_${i}`,
      user_id: `usr_${i}`,
      request_key: `key-${i}`,
      provider_order_id: `po_${i}`,
      provider_payment_id: `pp_${i}`,
      provider: "razorpay",
      notes: i % 2 === 0 ? "gift note" : null,
      is_published: i % 2,
      is_active: i % 2,
    }));
    await store.db.collection(name).insertMany(rows as Document[]);
  }
});

afterAll(async () => {
  await stopTestDatabase();
});

function planStages(plan: Document, found: string[] = []): string[] {
  const stage = plan.stage;
  if (typeof stage === "string") found.push(stage);
  const inputs = plan.inputStages;
  if (Array.isArray(inputs)) for (const input of inputs) planStages(input as Document, found);
  if (plan.inputStage) planStages(plan.inputStage as Document, found);
  return found;
}

describe("admin list indexes", () => {
  test.each(CASES)("$list has an index for its filter and sort", async (item) => {
    const indexes = await store.db.collection(item.collection).indexes();
    const wanted = JSON.stringify(item.index);
    const keys = indexes.map((index) => JSON.stringify(index.key));
    expect(keys, `${item.collection} needs ${wanted}`).toContain(wanted);
  });

  test.each(CASES)("$list is planned with an index, not a collection scan", async (item) => {
    const explain = await store.db
      .collection(item.collection)
      .find(item.filter)
      .sort(item.sort)
      .skip(0)
      .limit(25)
      .explain("queryPlanner");
    const stages = planStages(explain.queryPlanner.winningPlan as Document);
    expect(stages, `${item.list}: ${stages.join(" > ")}`).not.toContain("COLLSCAN");
    expect(stages, `${item.list}: ${stages.join(" > ")}`).toContain("IXSCAN");
    if (!item.blockingSort) {
      expect(stages, `${item.list}: ${stages.join(" > ")}`).not.toContain("SORT");
    }
  });
});
