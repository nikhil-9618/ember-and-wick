import { getDb, withTransaction } from "../db";
import { randomId } from "../crypto";
import { ApiError, badRequest, conflict, notFound } from "../errors";
import { getPaymentConfig } from "../config";
import { cumulativeRefundNeedsApproval } from "../refunds";
import { createRazorpayRefund } from "../payments/razorpay";
import { notify } from "./notify";
import { insertAuditLog } from "./audit";
import { alertRefundCompleted, alertRefundFailed, alertRefundRequested } from "./owner-alerts";
import { insertStatusHistory } from "../history";
import type { AuditActor } from "./audit";

export interface RefundableOrder {
  id: string;
  number: string;
  user_id: string | null;
  total: number;
  status: string;
  payment_status: string;
}

export interface CapturedPayment {
  id: string;
  provider: string;
  provider_payment_id: string | null;
  status: string;
}

export interface RefundToExecute {
  id: string;
  amount: number;
  reason: string;
  order: RefundableOrder;
  payment: CapturedPayment;
}

export async function reservedRefundTotal(orderId: string, excludeRefundId?: string): Promise<number> {
  const db = await (await import("../db")).getDb();
  const match: Record<string, unknown> = {
    order_id: orderId,
    status: { $in: ["requested", "processing", "completed"] },
  };
  if (excludeRefundId) match._id = { $ne: excludeRefundId };
  const agg = await db.refunds
    .aggregate<{ total: number }>([{ $match: match }, { $group: { _id: null, total: { $sum: "$amount" } } }])
    .toArray();
  return (agg[0]?.total ?? 0) as number;
}

export async function loadRefundableOrder(number: string): Promise<RefundableOrder> {
  const db = await (await import("../db")).getDb();
  const order = await db.orders.findOne({ number });
  if (!order) throw notFound("Order not found.");
  const o = order as any;
  if (o.payment_status !== "paid" && o.payment_status !== "partially_refunded") {
    throw badRequest("Only paid orders can be refunded.");
  }
  return {
    id: o._id,
    number: o.number,
    user_id: o.user_id,
    total: o.total,
    status: o.status,
    payment_status: o.payment_status,
  };
}

export async function loadCapturedPayment(orderId: string): Promise<CapturedPayment> {
  const db = await (await import("../db")).getDb();
  const payment = await db.payments
    .find({ order_id: orderId, status: { $in: ["captured", "refunded"] } })
    .sort({ created_at: -1 })
    .limit(1)
    .toArray();
  const p = (payment as any[])[0];
  if (!p) throw badRequest("There is no captured payment to refund.");
  return { id: p._id, provider: p.provider, provider_payment_id: p.provider_payment_id, status: p.status };
}

export interface CreateRefundInput {
  order: RefundableOrder;
  paymentId: string | null;
  amount: number;
  reason: string;
  requestKey?: string | null;
  actor: AuditActor;
  thresholdPaise: number;
}

export interface CreatedRefund {
  id: string;
  status: "requested" | "processing";
  requiresApproval: boolean;
  cumulativeRefunded: number;
  requestKey: string | null;
}

/**
 * Records a refund request against an order.
 *
 * Everything the decision depends on is read from the database inside this call:
 * the amount already reserved on the order (`reservedRefundTotal`) is what the
 * approval threshold is measured against, so one large refund cannot be split
 * into several sub-threshold requests to skip the second approver (EW-04).
 */
export async function createRefundRecord(input: CreateRefundInput): Promise<CreatedRefund> {
  const db = await getDb();
  const alreadyRefunded = await reservedRefundTotal(input.order.id);
  const refundable = input.order.total - alreadyRefunded;
  if (input.amount > refundable) {
    throw badRequest(
      `You can refund at most ₹${(Math.max(0, refundable) / 100).toFixed(2)} on this order.`,
    );
  }

  const cumulativeRefunded = alreadyRefunded + input.amount;
  const requiresApproval = cumulativeRefundNeedsApproval(
    alreadyRefunded,
    input.amount,
    input.thresholdPaise,
  );
  const refundId = randomId("ref");
  const now = new Date().toISOString();
  const requestKey = input.requestKey ?? null;
  const amountLabel = `₹${(input.amount / 100).toFixed(2)}`;

  try {
    await db.refunds.insertOne({
      _id: refundId,
      order_id: input.order.id,
      payment_id: input.paymentId,
      amount: input.amount,
      reason: input.reason,
      status: requiresApproval ? "requested" : "processing",
      created_by: input.actor.id,
      request_key: requestKey,
      created_at: now,
      updated_at: now,
    } as any);
    await insertAuditLog(db, {
      actor: input.actor,
      action: requiresApproval ? "refund.requested" : "refund.created",
      entityType: "refund",
      entityId: refundId,
      summary: `${requiresApproval ? "Requested" : "Issued"} refund of ${amountLabel} for ${input.order.number}`,
      detail: {
        orderId: input.order.id,
        amount: input.amount,
        cumulativeRefunded,
        reason: input.reason,
        approvalThresholdPaise: input.thresholdPaise,
      },
      at: now,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/duplicate key|E11000/i.test(message)) {
      throw conflict("This refund request was already submitted. Refresh to see its status.");
    }
    throw error;
  }

  // A new refund is the admin acting on an earlier failure, so the order no
  // longer needs to shout about it.
  await db.orders.updateOne(
    { _id: input.order.id },
    { $unset: { needs_attention: "", refund_attention_at: "" } },
  );

  // The owner hears about every new refund request. A failed alert never blocks
  // the refund: the helper logs and swallows its own errors.
  await alertRefundRequested({
    orderNumber: input.order.number,
    amount: input.amount,
    reason: input.reason,
    needsApproval: requiresApproval,
    requestedBy: input.actor.email,
  });

  return {
    id: refundId,
    status: requiresApproval ? "requested" : "processing",
    requiresApproval,
    cumulativeRefunded,
    requestKey,
  };
}

/** Refund states whose amount still counts as taken from the order. */
const REFUND_HOLDING_STATUSES = ["requested", "processing", "completed"];

/**
 * Puts the order back in step after the payment provider failed a refund.
 *
 * A refund is written to the order before the provider answers, so a failure
 * leaves the order saying "refunded" when no money went back. This call counts
 * only the refunds that still hold money (the failed one is left out) and sets
 * the order to what is true: paid, partially refunded or refunded. A full-refund
 * order also gets its earlier status back. The order is flagged so an admin sees
 * it in the panel until a new refund is started.
 */
async function restoreOrderAfterRefundFailure(input: {
  orderId: string;
  failedRefundId: string;
  amountLabel: string;
  at: string;
}): Promise<{ orderNumber: string; fullyRefunded: boolean } | null> {
  const db = await (await import("../db")).getDb();
  const order = (await db.orders.findOne({ _id: input.orderId })) as any;
  if (!order) return null;

  const agg = await db.refunds
    .aggregate<{ total: number }>([
      {
        $match: {
          order_id: input.orderId,
          _id: { $ne: input.failedRefundId },
          status: { $in: REFUND_HOLDING_STATUSES },
        },
      },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ])
    .toArray();
  const refunded = agg[0]?.total ?? 0;
  const fullyRefunded = refunded >= order.total;
  const paymentStatus = fullyRefunded ? "refunded" : refunded > 0 ? "partially_refunded" : "paid";
  const restoredStatus =
    order.status === "refunded" && !fullyRefunded ? (order.refund_previous_status ?? "paid") : order.status;

  await db.orders.updateOne(
    { _id: input.orderId },
    {
      $set: {
        payment_status: paymentStatus,
        status: restoredStatus,
        needs_attention: true,
        refund_attention_at: input.at,
        updated_at: input.at,
      },
    },
  );

  if (restoredStatus !== order.status) {
    await insertStatusHistory(db, {
      orderId: input.orderId,
      fromStatus: order.status,
      toStatus: restoredStatus,
      actor: { type: "webhook", id: "razorpay", label: "Razorpay webhook" },
      reason: `Refund of ${input.amountLabel} failed at the payment provider`,
      at: input.at,
    });
  }

  return { orderNumber: order.number ?? input.orderId, fullyRefunded };
}

export type RefundProviderOutcome = "refund_completed" | "refund_failed" | "refund_ignored";

/**
 * Applies a refund event that came from the payment provider.
 *
 * Razorpay sends `refund.created` first and `refund.processed` only when the
 * money has actually gone out, so the two must not be treated the same. Only a
 * processed refund is marked complete, and only that one sends the "finished"
 * owner alert. A replayed event changes nothing and sends nothing.
 */
export async function applyRefundProviderEvent(input: {
  providerRefundId: string;
  eventType: string;
  providerStatus?: string | null
}): Promise<RefundProviderOutcome> {
  const db = await (await import("../db")).getDb();
  const refund = (await db.refunds.findOne({ provider_refund_id: input.providerRefundId })) as any;
  if (!refund) return "refund_ignored";

  const providerStatus = (input.providerStatus ?? "").toLowerCase();
  const finished = input.eventType === "refund.processed" || providerStatus === "processed";
  const failed = input.eventType === "refund.failed" || providerStatus === "failed";
  if (!finished && !failed) return "refund_ignored";

  const now = new Date().toISOString();
  const status = finished ? "completed" : "failed";
  const update: Record<string, unknown> = { status, updated_at: now };
  if (finished && !refund.processed_at) update.processed_at = now;

  const result = await db.refunds.updateOne({ _id: refund._id, status: { $ne: status } }, { $set: update });
  if ((result as any).modifiedCount === 0) return "refund_ignored";

  const order = (await db.orders.findOne({ _id: refund.order_id })) as any;
  const orderNumber = order?.number ?? refund.order_id;
  const amountLabel = `₹${(refund.amount / 100).toFixed(2)}`;
  await insertAuditLog(db, {
    actor: { id: "razorpay", email: "Razorpay webhook" },
    action: finished ? "refund.completed" : "refund.failed",
    entityType: "refund",
    entityId: refund._id,
    summary: finished
      ? `Refund of ${amountLabel} for ${orderNumber} finished at the payment provider`
      : `Refund of ${amountLabel} for ${orderNumber} failed at the payment provider`,
    detail: { orderId: refund.order_id, amount: refund.amount, providerRefundId: input.providerRefundId },
    at: now,
  });

  const alert = { orderNumber, amount: refund.amount, reason: refund.reason ?? "", providerRefundId: input.providerRefundId };
  if (finished) {
    await alertRefundCompleted(alert);
  } else {
    // The money never left, so the order must stop saying it did, and the
    // customer must hear that the refund did not go through.
    await restoreOrderAfterRefundFailure({
      orderId: refund.order_id,
      failedRefundId: refund._id,
      amountLabel,
      at: now,
    });
    if (order?.user_id) {
      await notify(db, {
        userId: order.user_id,
        type: "refund_failed",
        title: `Refund did not go through for ${orderNumber}`,
        body: `We tried to refund ${amountLabel}, but the payment provider did not complete it. The money did not leave us. Our team is looking into it and will contact you about the next step.`,
        data: { orderNumber, amount: refund.amount, refundId: refund._id },
      });
    }
    await alertRefundFailed(alert);
  }

  return finished ? "refund_completed" : "refund_failed";
}

export async function executeRefund(input: {
  refund: RefundToExecute;
  actor: AuditActor;
  action: "refund.created" | "refund.approved";
}): Promise<{ status: "completed" | "processing"; providerRefundId: string | null }> {
  const { refund, actor, action } = input;
  const db = await (await import("../db")).getDb();
  const config = await getPaymentConfig();
  const amountLabel = `₹${(refund.amount / 100).toFixed(2)}`;

  let providerRefundId: string | null = null;
  try {
    if (config.mode === "razorpay") {
      if (!refund.payment.provider_payment_id) {
        throw new ApiError("payment_error", "This payment has no provider id.", 409);
      }
      const providerRefund = await createRazorpayRefund({
        paymentId: refund.payment.provider_payment_id,
        amount: refund.amount,
        notes: { orderId: refund.order.id, reason: refund.reason },
        keyId: config.keyId!,
        keySecret: config.keySecret!,
      });
      providerRefundId = providerRefund.id;
    } else if (config.mode === "test") {
      providerRefundId = `test_refund_${refund.id}`;
    } else {
      throw new ApiError("payment_not_configured", "Payments are not configured, so refunds cannot be processed.", 503);
    }
  } catch (error) {
    const failedAt = new Date().toISOString();
    await db.refunds.updateOne({ _id: refund.id }, { $set: { status: "failed", updated_at: failedAt } });
    await insertAuditLog(db, {
      actor,
      action: "refund.failed",
      entityType: "refund",
      entityId: refund.id,
      summary: `Refund of ${amountLabel} for ${refund.order.number} failed at the provider`,
      detail: { orderId: refund.order.id, amount: refund.amount, error: error instanceof Error ? error.message : "unknown" },
      at: failedAt,
    });
    throw error;
  }

  const alreadyRefunded = await reservedRefundTotal(refund.order.id, refund.id);
  const fullyRefunded = alreadyRefunded + refund.amount >= refund.order.total;
  const completedNow = config.mode === "test";
  const doneAt = new Date().toISOString();

  await withTransaction(async (tx) => {
    await tx.refunds.updateOne(
      { _id: refund.id },
      { $set: { status: completedNow ? "completed" : "processing", provider_refund_id: providerRefundId, processed_at: completedNow ? doneAt : null, updated_at: doneAt } },
    );
    await tx.orders.updateOne(
      { _id: refund.order.id },
      {
        $set: {
          payment_status: fullyRefunded ? "refunded" : "partially_refunded",
          status: fullyRefunded ? "refunded" : refund.order.status,
          // Kept so a provider failure can put the order back to the status it
          // had before the refund moved it to `refunded`.
          ...(fullyRefunded ? { refund_previous_status: refund.order.status } : {}),
          updated_at: doneAt,
        },
      },
    );
    await insertAuditLog(tx, {
      actor,
      action: "refund.completed",
      entityType: "refund",
      entityId: refund.id,
      summary: `${action === "refund.approved" ? "Approved" : "Issued"} refund of ${amountLabel} for ${refund.order.number}`,
      detail: { orderId: refund.order.id, amount: refund.amount, reason: refund.reason, fullyRefunded, providerRefundId, mode: config.mode },
      at: doneAt,
    });
    if (fullyRefunded) {
      await insertStatusHistory(tx, {
        orderId: refund.order.id,
        fromStatus: refund.order.status,
        toStatus: "refunded",
        actor: { type: "admin", id: actor.id, label: actor.email },
        reason: `Full refund of ${amountLabel}: ${refund.reason}`,
        at: doneAt,
      });
    }
  });

  if (refund.order.user_id) {
    await notify(db, {
      userId: refund.order.user_id,
      type: "refund",
      title: `Refund started for ${refund.order.number}`,
      body: `We've initiated a refund of ${amountLabel}. Bank timelines are typically 5-7 business days.`,
      data: { orderNumber: refund.order.number, amount: refund.amount, refundId: refund.id },
    });
  }

  return { status: completedNow ? "completed" : "processing", providerRefundId };
}
