import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Store } from "./db";
import { ApiError } from "./errors";
import { DEFAULT_REFUND_APPROVAL_THRESHOLD_PAISE } from "./refunds";
import {
  createRefundRecord,
  executeRefund,
  loadCapturedPayment,
  loadRefundableOrder,
  reservedRefundTotal,
} from "./services/refunds";
import { clearTestDatabase, restoreEnv, startTestDatabase, stopTestDatabase } from "./test/mongo";

/**
 * EW-04 through the real refund path.
 *
 * `createRefundRecord` and `executeRefund` are the service calls the admin
 * refunds route makes. They are exercised against a real MongoDB replica set, so
 * the reserved total comes from an actual aggregation over `refunds`, the
 * approval threshold is compared against that database value, and
 * `executeRefund` writes the refund, the order status and the audit trail inside
 * a transaction. Payment mode is the explicit `test` provider (EW-02), so no
 * provider call is made.
 */

const THRESHOLD = DEFAULT_REFUND_APPROVAL_THRESHOLD_PAISE; // ₹5,000
const savedEnv: Record<string, string | undefined> = {};
let store: Store;
let actorSeq = 0;

const actor = () => ({ id: `usr_admin_${++actorSeq}`, email: `admin${actorSeq}@emberandwick.in` });

async function seedPaidOrder(orderId: string, total: number) {
  const now = new Date().toISOString();
  await store.orders.insertOne({
    _id: orderId,
    number: `EW-${orderId}`,
    user_id: null,
    email: "buyer@example.com",
    status: "paid",
    payment_status: "paid",
    subtotal: total,
    discount: 0,
    shipping_fee: 0,
    tax: 0,
    total,
    currency: "INR",
    coupon_code: null,
    shipping_address_json: "{}",
    notes: null,
    tracking_number: null,
    carrier: null,
    placed_at: now,
    paid_at: now,
    shipped_at: null,
    delivered_at: null,
    cancelled_at: null,
    created_at: now,
    updated_at: now,
  } as any);
  await store.payments.insertOne({
    _id: `pay_${orderId}`,
    order_id: orderId,
    provider: "test",
    provider_order_id: `test_order_${orderId}`,
    provider_payment_id: `test_payment_${orderId}`,
    amount: total,
    currency: "INR",
    status: "captured",
    method: "test",
    error_code: null,
    error_description: null,
    created_at: now,
    updated_at: now,
  } as any);
}

async function refundOrder(orderId: string, amount: number) {
  const order = await loadRefundableOrder(`EW-${orderId}`);
  const payment = await loadCapturedPayment(order.id);
  return createRefundRecord({
    order,
    paymentId: payment.id,
    amount,
    reason: "Customer returned the candle",
    actor: actor(),
    thresholdPaise: THRESHOLD,
  });
}

beforeAll(async () => {
  for (const name of ["MONGODB_URI", "MONGODB_DB", "PAYMENT_PROVIDER", "ALLOW_TEST_PAYMENTS", "NODE_ENV", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "REFUND_APPROVAL_THRESHOLD_PAISE"]) {
    savedEnv[name] = process.env[name];
  }
  delete process.env.REFUND_APPROVAL_THRESHOLD_PAISE;
  store = await startTestDatabase();
  // `test` mode is the only simulated provider and it fails closed unless both
  // flags are explicit (EW-02).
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

describe("refund approval threshold", () => {
  test("a refund below the threshold is recorded as processing and applied", async () => {
    await seedPaidOrder("ord_refund_small", 900_000);

    const created = await refundOrder("ord_refund_small", 100_000);

    expect(created.requiresApproval).toBe(false);
    expect(created.status).toBe("processing");
    expect(created.cumulativeRefunded).toBe(100_000);
    const stored = (await store.refunds.findOne({ _id: created.id })) as any;
    expect(stored.status).toBe("processing");
    expect(stored.request_key).toBeNull();

    const order = await loadRefundableOrder("EW-ord_refund_small");
    const payment = await loadCapturedPayment(order.id);
    const result = await executeRefund({
      refund: { id: created.id, amount: 100_000, reason: "Customer returned the candle", order, payment },
      actor: actor(),
      action: "refund.created",
    });

    expect(result.status).toBe("completed");
    expect(result.providerRefundId).toBe(`test_refund_${created.id}`);
    const applied = (await store.refunds.findOne({ _id: created.id })) as any;
    expect(applied.status).toBe("completed");
    expect(applied.processed_at).toBeTruthy();

    const orderAfter = (await store.orders.findOne({ _id: "ord_refund_small" })) as any;
    expect(orderAfter.payment_status).toBe("partially_refunded");
    expect(orderAfter.status).toBe("paid");

    const actions = (await store.admin_audit_log.find({}).toArray()).map((row: any) => row.action);
    expect(actions).toEqual(expect.arrayContaining(["refund.created", "refund.completed"]));
  });

  test("the threshold counts every refund already recorded on the order", async () => {
    await seedPaidOrder("ord_refund_cumulative", 900_000);

    // Two sub-threshold slices, then a small one: the running total crosses the
    // threshold and the third request must go to a second admin.
    const first = await refundOrder("ord_refund_cumulative", 300_000);
    const second = await refundOrder("ord_refund_cumulative", 300_000);
    const third = await refundOrder("ord_refund_cumulative", 10_000);

    expect(first.requiresApproval).toBe(false);
    expect(second.requiresApproval).toBe(true);
    expect(second.cumulativeRefunded).toBe(600_000);
    expect(third.requiresApproval).toBe(true);
    expect(third.cumulativeRefunded).toBe(610_000);

    expect(((await store.refunds.findOne({ _id: second.id })) as any).status).toBe("requested");
    expect(((await store.refunds.findOne({ _id: third.id })) as any).status).toBe("requested");
    expect(await reservedRefundTotal("ord_refund_cumulative")).toBe(610_000);

    // The requested refunds hold the balance: what is left is what can still be
    // refunded, and a slice that is small on its own still needs approval once
    // the running total is over the threshold.
    const rest = await refundOrder("ord_refund_cumulative", 290_000);
    expect(rest.requiresApproval).toBe(true);
    expect(rest.cumulativeRefunded).toBe(900_000);
    await expect(refundOrder("ord_refund_cumulative", 1)).rejects.toThrow(
      /You can refund at most ₹0\.00 on this order\./,
    );
  });

  test("a failed refund does not consume the refundable balance", async () => {
    await seedPaidOrder("ord_refund_failed", 500_000);
    const now = new Date().toISOString();
    await store.refunds.insertOne({
      _id: "ref_previous_failure",
      order_id: "ord_refund_failed",
      payment_id: "pay_ord_refund_failed",
      amount: 500_000,
      reason: "Provider rejected the refund",
      status: "failed",
      provider_refund_id: null,
      request_key: null,
      created_by: null,
      approved_by: null,
      approved_at: null,
      created_at: now,
      updated_at: now,
      processed_at: null,
    } as any);

    const created = await refundOrder("ord_refund_failed", 500_000);

    expect(created.cumulativeRefunded).toBe(500_000);
    expect(created.requiresApproval).toBe(true);
    expect(await reservedRefundTotal("ord_refund_failed")).toBe(500_000);
  });

  test("a refund larger than what remains on the order is refused", async () => {
    await seedPaidOrder("ord_refund_over", 900_000);
    await refundOrder("ord_refund_over", 600_000);

    const error = await refundOrder("ord_refund_over", 400_000).catch((thrown) => thrown);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).message).toBe("You can refund at most ₹3000.00 on this order.");
    expect(await store.refunds.countDocuments({ order_id: "ord_refund_over" })).toBe(1);
  });

  test("an unpaid order cannot be refunded", async () => {
    const now = new Date().toISOString();
    await store.orders.insertOne({
      _id: "ord_refund_unpaid",
      number: "EW-ord_refund_unpaid",
      user_id: null,
      email: "buyer@example.com",
      status: "payment_failed",
      payment_status: "failed",
      subtotal: 90_000,
      discount: 0,
      shipping_fee: 0,
      tax: 0,
      total: 90_000,
      currency: "INR",
      coupon_code: null,
      shipping_address_json: "{}",
      notes: null,
      tracking_number: null,
      carrier: null,
      placed_at: now,
      paid_at: null,
      shipped_at: null,
      delivered_at: null,
      cancelled_at: null,
      created_at: now,
      updated_at: now,
    } as any);

    await expect(loadRefundableOrder("EW-ord_refund_unpaid")).rejects.toThrow(/Only paid orders can be refunded\./);
  });

  test("refunding the whole total moves the order to refunded", async () => {
    await seedPaidOrder("ord_refund_full", 200_000);
    const created = await refundOrder("ord_refund_full", 200_000);

    const order = await loadRefundableOrder("EW-ord_refund_full");
    const payment = await loadCapturedPayment(order.id);
    await executeRefund({
      refund: { id: created.id, amount: 200_000, reason: "Full return", order, payment },
      actor: actor(),
      action: "refund.created",
    });

    const orderAfter = (await store.orders.findOne({ _id: "ord_refund_full" })) as any;
    expect(orderAfter.payment_status).toBe("refunded");
    expect(orderAfter.status).toBe("refunded");
  });

  test("the same request key cannot create two refunds", async () => {
    await seedPaidOrder("ord_refund_key", 300_000);
    const order = await loadRefundableOrder("EW-ord_refund_key");
    const payment = await loadCapturedPayment(order.id);
    const input = {
      order,
      paymentId: payment.id,
      amount: 10_000,
      reason: "Duplicate submission",
      requestKey: "refund-request-1",
      actor: actor(),
      thresholdPaise: THRESHOLD,
    };

    await createRefundRecord(input);
    const error = await createRefundRecord(input).catch((thrown) => thrown);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("conflict");
    expect(await store.refunds.countDocuments({ order_id: "ord_refund_key" })).toBe(1);
  });
});
