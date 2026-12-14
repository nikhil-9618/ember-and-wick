import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Store } from "./db";
import { hmacSha256Hex } from "./crypto";
import { handleRazorpayWebhook } from "./services/payments";
import { clearTestDatabase, restoreEnv, startTestDatabase, stopTestDatabase } from "./test/mongo";

/**
 * EW-05 through the real provider path.
 *
 * These tests drive `handleRazorpayWebhook` against a real MongoDB replica set,
 * so the event ledger (`webhook_events`, with its unique provider+event_id
 * index), the order/payment transaction in `markOrderPaid` and the retry
 * decision all run as they do in production. The payload signature is a real
 * HMAC, and duplicate detection comes from the database index, not from a fake.
 */

const WEBHOOK_SECRET = "whsec_test_value_not_a_real_secret";
const savedEnv: Record<string, string | undefined> = {};
let store: Store;

function captureEvent(providerOrderId: string, paymentId = "pay_rzp_capture_1"): string {
  return JSON.stringify({
    event: "payment.captured",
    payload: {
      payment: {
        entity: { id: paymentId, order_id: providerOrderId, method: "upi", amount: 90_000 },
      },
    },
  });
}

function refundEvent(eventType: string, refundId: string): string {
  return JSON.stringify({
    event: eventType,
    payload: {
      refund: {
        entity: {
          id: refundId,
          amount: 90_000,
          status: eventType === "refund.processed" ? "processed" : "pending",
        },
      },
    },
  });
}

async function signed(rawBody: string): Promise<string> {
  return hmacSha256Hex(rawBody, WEBHOOK_SECRET);
}

async function seedOrder(
  id: string,
  options: { status?: string; paymentStatus?: string; userId?: string | null } = {},
) {
  const now = new Date().toISOString();
  const status = options.status ?? "pending_payment";
  const paymentStatus = options.paymentStatus ?? "unpaid";
  await store.orders.insertOne({
    _id: id,
    number: `EW-${id}`,
    user_id: options.userId ?? null,
    email: "buyer@example.com",
    status,
    payment_status: paymentStatus,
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
    paid_at: paymentStatus === "paid" ? now : null,
    shipped_at: null,
    delivered_at: null,
    cancelled_at: status === "cancelled" ? now : null,
    created_at: now,
    updated_at: now,
  } as any);
  await store.payments.insertOne({
    _id: `pay_${id}`,
    order_id: id,
    provider: "razorpay",
    provider_order_id: `order_rzp_${id}`,
    provider_payment_id: null,
    amount: 90_000,
    currency: "INR",
    status: "created",
    method: null,
    error_code: null,
    error_description: null,
    created_at: now,
    updated_at: now,
  } as any);
}

beforeAll(async () => {
  for (const name of ["MONGODB_URI", "MONGODB_DB", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "PAYMENT_PROVIDER", "ALLOW_TEST_PAYMENTS"]) {
    savedEnv[name] = process.env[name];
  }
  store = await startTestDatabase();
  // `getPaymentConfig` keeps the webhook secret only when payment keys are
  // present, so a dummy pair is set here; no provider call is made by the
  // webhook path, which only verifies the HMAC and writes to the database.
  process.env.RAZORPAY_KEY_ID = "rzp_test_key";
  process.env.RAZORPAY_KEY_SECRET = "rzp_test_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  delete process.env.PAYMENT_PROVIDER;
  delete process.env.ALLOW_TEST_PAYMENTS;
}, 120_000);

afterAll(async () => {
  restoreEnv(savedEnv);
  await stopTestDatabase();
}, 60_000);

beforeEach(async () => {
  await clearTestDatabase(store);
});

describe("handleRazorpayWebhook", () => {
  test("a signed capture marks the order paid and settles the event once", async () => {
    await seedOrder("ord_wh_paid");
    const rawBody = captureEvent("order_rzp_ord_wh_paid");

    const outcome = await handleRazorpayWebhook(rawBody, await signed(rawBody), "evt_capture_1");

    expect(outcome.body).toEqual({ received: true, outcome: "order_marked_paid" });

    const order = (await store.orders.findOne({ _id: "ord_wh_paid" })) as any;
    expect(order.payment_status).toBe("paid");
    expect(order.status).toBe("paid");
    expect(order.paid_at).toBeTruthy();

    const payment = (await store.payments.findOne({ _id: "pay_ord_wh_paid" })) as any;
    expect(payment.status).toBe("captured");
    expect(payment.provider_payment_id).toBe("pay_rzp_capture_1");

    const event = (await store.webhook_events.findOne({ event_id: "evt_capture_1" })) as any;
    expect(event.status).toBe("processed");
    expect(event.attempts).toBe(1);
    expect(event.processed_at).toBeTruthy();

    const history = await store.order_status_history.find({ order_id: "ord_wh_paid" }).toArray();
    expect(history).toHaveLength(1);
    expect((history[0] as any).to_status).toBe("paid");
  });

  test("a replay of a settled event is ignored and does not re-apply the capture", async () => {
    await seedOrder("ord_wh_duplicate");
    const rawBody = captureEvent("order_rzp_ord_wh_duplicate");
    const signature = await signed(rawBody);

    await handleRazorpayWebhook(rawBody, signature, "evt_duplicate_1");
    const replay = await handleRazorpayWebhook(rawBody, signature, "evt_duplicate_1");

    expect(replay.body.outcome).toBe("duplicate_ignored");
    expect(await store.webhook_events.countDocuments({ event_id: "evt_duplicate_1" })).toBe(1);
    const event = (await store.webhook_events.findOne({ event_id: "evt_duplicate_1" })) as any;
    expect(event.attempts).toBe(1);
    expect(await store.order_status_history.countDocuments({ order_id: "ord_wh_duplicate" })).toBe(1);
  });

  test("a previously failed event is retried instead of being dropped as a duplicate", async () => {
    await seedOrder("ord_wh_retry");
    const now = new Date().toISOString();
    await store.webhook_events.insertOne({
      _id: "wh_previous_failure",
      provider: "razorpay",
      event_id: "evt_retry_1",
      event_type: "payment.captured",
      status: "failed",
      error: "temporary database error",
      attempts: 1,
      created_at: now,
      processed_at: null,
    } as any);

    const rawBody = captureEvent("order_rzp_ord_wh_retry");
    const outcome = await handleRazorpayWebhook(rawBody, await signed(rawBody), "evt_retry_1");

    expect(outcome.body.outcome).toBe("order_marked_paid");
    const event = (await store.webhook_events.findOne({ event_id: "evt_retry_1" })) as any;
    expect(event.status).toBe("processed");
    expect(event.attempts).toBe(2);
    expect(event.error).toBeNull();
    const order = (await store.orders.findOne({ _id: "ord_wh_retry" })) as any;
    expect(order.payment_status).toBe("paid");
  });

  test("a delivery that fails in the transaction is recorded as failed and succeeds when the provider retries", async () => {
    await seedOrder("ord_wh_cancelled", { status: "cancelled" });
    const rawBody = captureEvent("order_rzp_ord_wh_cancelled");
    const signature = await signed(rawBody);

    await expect(handleRazorpayWebhook(rawBody, signature, "evt_recovers_1")).rejects.toThrow(
      /cancelled before payment completed/i,
    );

    const failed = (await store.webhook_events.findOne({ event_id: "evt_recovers_1" })) as any;
    expect(failed.status).toBe("failed");
    expect(failed.error).toMatch(/cancelled before payment completed/i);
    expect(((await store.orders.findOne({ _id: "ord_wh_cancelled" })) as any).payment_status).toBe("unpaid");

    // The order is corrected (an operator re-opens it), then Razorpay retries.
    await store.orders.updateOne({ _id: "ord_wh_cancelled" }, { $set: { status: "pending_payment" } });
    const retried = await handleRazorpayWebhook(rawBody, signature, "evt_recovers_1");

    expect(retried.body.outcome).toBe("order_marked_paid");
    const settled = (await store.webhook_events.findOne({ event_id: "evt_recovers_1" })) as any;
    expect(settled.status).toBe("processed");
    expect(settled.attempts).toBe(2);
    expect(((await store.orders.findOne({ _id: "ord_wh_cancelled" })) as any).payment_status).toBe("paid");
  });

  test("only refund.processed finishes the refund, so the owner alert fires once the money is out", async () => {
    await seedOrder("ord_wh_refund", { status: "paid", paymentStatus: "paid" });
    const now = new Date().toISOString();
    await store.refunds.insertOne({
      _id: "ref_wh_1",
      order_id: "ord_wh_refund",
      payment_id: "pay_ord_wh_refund",
      amount: 90_000,
      reason: "Damaged jar",
      status: "processing",
      created_by: "usr_admin_1",
      request_key: null,
      provider_refund_id: "rfnd_wh_1",
      processed_at: null,
      created_at: now,
      updated_at: now,
    } as any);

    const created = refundEvent("refund.created", "rfnd_wh_1");
    const first = await handleRazorpayWebhook(created, await signed(created), "evt_refund_created_1");
    expect(first.body.outcome).toBe("refund_ignored");
    let refund = (await store.refunds.findOne({ _id: "ref_wh_1" })) as any;
    expect(refund.status).toBe("processing");
    expect(refund.processed_at).toBeNull();

    const processed = refundEvent("refund.processed", "rfnd_wh_1");
    const second = await handleRazorpayWebhook(processed, await signed(processed), "evt_refund_processed_1");
    expect(second.body.outcome).toBe("refund_completed");
    refund = (await store.refunds.findOne({ _id: "ref_wh_1" })) as any;
    expect(refund.status).toBe("completed");
    expect(refund.processed_at).toBeTruthy();

    // A replay does not finish it twice or send a second alert.
    const replay = await handleRazorpayWebhook(processed, await signed(processed), "evt_refund_processed_2");
    expect(replay.body.outcome).toBe("refund_ignored");
  });

  test("refund.failed marks the refund failed and leaves its processed time empty", async () => {
    await seedOrder("ord_wh_refund_fail", { status: "paid", paymentStatus: "paid" });
    const now = new Date().toISOString();
    await store.refunds.insertOne({
      _id: "ref_wh_fail",
      order_id: "ord_wh_refund_fail",
      payment_id: "pay_ord_wh_refund_fail",
      amount: 90_000,
      reason: "Damaged jar",
      status: "processing",
      created_by: "usr_admin_1",
      request_key: null,
      provider_refund_id: "rfnd_wh_fail",
      processed_at: null,
      created_at: now,
      updated_at: now,
    } as any);

    const failed = refundEvent("refund.failed", "rfnd_wh_fail");
    const outcome = await handleRazorpayWebhook(failed, await signed(failed), "evt_refund_failed_1");

    expect(outcome.body.outcome).toBe("refund_failed");
    const refund = (await store.refunds.findOne({ _id: "ref_wh_fail" })) as any;
    expect(refund.status).toBe("failed");
    expect(refund.processed_at).toBeNull();
  });

  test("refund.failed puts the order back to paid and tells the customer the money did not leave", async () => {
    await seedOrder("ord_wh_refund_back", {
      status: "refunded",
      paymentStatus: "refunded",
      userId: "usr_buyer_back",
    });
    const now = new Date().toISOString();
    await store.refunds.insertOne({
      _id: "ref_wh_back",
      order_id: "ord_wh_refund_back",
      payment_id: "pay_ord_wh_refund_back",
      amount: 90_000,
      reason: "Damaged jar",
      status: "processing",
      created_by: "usr_admin_1",
      request_key: null,
      provider_refund_id: "rfnd_wh_back",
      processed_at: null,
      created_at: now,
      updated_at: now,
    } as any);

    const failed = refundEvent("refund.failed", "rfnd_wh_back");
    const outcome = await handleRazorpayWebhook(failed, await signed(failed), "evt_refund_back_1");

    expect(outcome.body.outcome).toBe("refund_failed");
    const order = (await store.orders.findOne({ _id: "ord_wh_refund_back" })) as any;
    expect(order.payment_status).toBe("paid");
    expect(order.status).toBe("paid");
    expect(order.needs_attention).toBe(true);
    expect(order.refund_attention_at).toBeTruthy();

    const notes = (await store.notifications.find({ user_id: "usr_buyer_back" }).toArray()) as any[];
    expect(notes).toHaveLength(1);
    expect(notes[0].type).toBe("refund_failed");
    expect(notes[0].title).toMatch(/did not go through/i);

    const history = (await store.order_status_history.find({ order_id: "ord_wh_refund_back" }).toArray()) as any[];
    expect(history.some((row) => row.from_status === "refunded" && row.to_status === "paid")).toBe(true);

    // A replay of the failure does not put the order back twice or notify twice.
    await handleRazorpayWebhook(failed, await signed(failed), "evt_refund_back_2");
    expect(await store.notifications.countDocuments({ user_id: "usr_buyer_back" })).toBe(1);
    expect(await store.order_status_history.countDocuments({ order_id: "ord_wh_refund_back" })).toBe(1);
  });

  test("a failed refund leaves the refunds that did go through on the order", async () => {
    await seedOrder("ord_wh_refund_keep", { status: "paid", paymentStatus: "refunded" });
    const now = new Date().toISOString();
    await store.refunds.insertOne({
      _id: "ref_wh_kept",
      order_id: "ord_wh_refund_keep",
      payment_id: "pay_ord_wh_refund_keep",
      amount: 40_000,
      reason: "Cracked lid",
      status: "completed",
      created_by: "usr_admin_1",
      request_key: null,
      provider_refund_id: "rfnd_wh_kept",
      processed_at: now,
      created_at: now,
      updated_at: now,
    } as any);
    await store.refunds.insertOne({
      _id: "ref_wh_lost",
      order_id: "ord_wh_refund_keep",
      payment_id: "pay_ord_wh_refund_keep",
      amount: 50_000,
      reason: "Missing candle",
      status: "processing",
      created_by: "usr_admin_1",
      request_key: null,
      provider_refund_id: "rfnd_wh_lost",
      processed_at: null,
      created_at: now,
      updated_at: now,
    } as any);

    const failed = refundEvent("refund.failed", "rfnd_wh_lost");
    await handleRazorpayWebhook(failed, await signed(failed), "evt_refund_keep_1");

    const order = (await store.orders.findOne({ _id: "ord_wh_refund_keep" })) as any;
    expect(order.payment_status).toBe("partially_refunded");
    expect(order.status).toBe("paid");
    const kept = (await store.refunds.findOne({ _id: "ref_wh_kept" })) as any;
    expect(kept.status).toBe("completed");
  });

  test("an unsigned or wrongly signed delivery never reaches the ledger", async () => {
    await seedOrder("ord_wh_unsigned");
    const rawBody = captureEvent("order_rzp_ord_wh_unsigned");

    await expect(handleRazorpayWebhook(rawBody, null, "evt_unsigned_1")).rejects.toThrow(/missing webhook signature/i);
    await expect(handleRazorpayWebhook(rawBody, "deadbeef", "evt_unsigned_1")).rejects.toThrow(/invalid webhook signature/i);
    expect(await store.webhook_events.countDocuments({})).toBe(0);
  });
});
