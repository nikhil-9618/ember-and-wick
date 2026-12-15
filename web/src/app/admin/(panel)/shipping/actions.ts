"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { backWith, boolField, field, optionalField, requireCapabilityPage } from "@/lib/admin-guard";
import { canTransition, ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/orders";
import { insertStatusHistory } from "@/lib/history";
import { notify } from "@/lib/services/notify";
import { recordAudit } from "@/lib/services/audit";
import { alertOrderStatus } from "@/lib/services/owner-alerts";

/**
 * Dispatch desk: saves the courier and tracking number, and optionally moves the
 * order to shipped. The transition is validated by the shared order state
 * machine, the customer is notified and the audit log records both changes.
 */
export async function saveShippingAction(formData: FormData) {
  const admin = await requireCapabilityPage("order_status", "write", "/admin/shipping");
  const number = field(formData, "number");
  const carrier = optionalField(formData, "carrier");
  const tracking = optionalField(formData, "tracking");
  const markShipped = boolField(formData, "markShipped");

  const db = await getDb();
  const row = await db.orders.findOne({ number });
  if (!row) backWith("/admin/shipping", "error", "That order no longer exists.");
  const order = row as any;
  const now = new Date().toISOString();

  await db.orders.updateOne(
    { _id: order._id },
    { $set: { carrier, tracking_number: tracking, updated_at: now } },
  );

  let shipped = false;
  if (markShipped) {
    if (canTransition(order.status, "shipped")) {
      await db.orders.updateOne({ _id: order._id }, { $set: { status: "shipped", shipped_at: now, updated_at: now } });
      await insertStatusHistory(db, {
        orderId: order._id,
        fromStatus: order.status,
        toStatus: "shipped",
        actor: { type: "admin", id: admin.id, label: admin.email },
        reason: tracking ? `Tracking ${tracking}` : "Dispatched",
        at: now,
      });
      if (order.user_id) {
        await notify(db, {
          userId: order.user_id,
          type: "order_status",
          title: `${order.number} — ${ORDER_STATUS_LABELS.shipped}`,
          body: carrier
            ? `Your order is on its way with ${carrier}${tracking ? ` (tracking ${tracking})` : ""}.`
            : `Your order is on its way${tracking ? ` (tracking ${tracking})` : ""}.`,
          data: { orderNumber: order.number, status: "shipped", tracking },
        });
      }
      await alertOrderStatus({
        number: order.number,
        email: order.email,
        fromLabel: ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status,
        toLabel: ORDER_STATUS_LABELS.shipped,
        tracking,
        carrier,
        by: admin.email,
      });
      shipped = true;
    } else if (order.status === "shipped" || order.status === "delivered") {
      // Already beyond packing; the tracking details are still worth updating.
    } else {
      backWith(
        "/admin/shipping",
        "error",
        `${order.number} is "${ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status}" and cannot ship from there.`,
      );
    }
  }

  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: shipped ? "order.dispatched" : "order.tracking_updated",
    entityType: "order",
    entityId: order._id,
    summary: `${order.number}: ${carrier ?? "no carrier"} / ${tracking ?? "no tracking"}${shipped ? " — marked shipped" : ""}`,
    detail: { carrier, tracking },
  });

  revalidatePath("/admin/shipping");
  revalidatePath(`/admin/orders/${order.number}`);
  backWith("/admin/shipping", "notice", shipped ? `${order.number} marked shipped.` : `${order.number} tracking saved.`);
}

export async function markDeliveredAction(formData: FormData) {
  const admin = await requireCapabilityPage("order_status", "write", "/admin/shipping");
  const number = field(formData, "number");
  const db = await getDb();
  const row = await db.orders.findOne({ number });
  if (!row) backWith("/admin/shipping", "error", "That order no longer exists.");
  const order = row as any;

  if (!canTransition(order.status, "delivered")) {
    backWith("/admin/shipping", "error", `${order.number} can only be delivered from shipped.`);
  }

  const now = new Date().toISOString();
  await db.orders.updateOne({ _id: order._id }, { $set: { status: "delivered", delivered_at: now, updated_at: now } });
  await insertStatusHistory(db, {
    orderId: order._id,
    fromStatus: order.status,
    toStatus: "delivered",
    actor: { type: "admin", id: admin.id, label: admin.email },
    reason: "Marked delivered",
    at: now,
  });
  if (order.user_id) {
    await notify(db, {
      userId: order.user_id,
      type: "order_status",
      title: `${order.number} — Delivered`,
      body: "Your order was delivered. We'd love your review of the candles.",
      data: { orderNumber: order.number, status: "delivered" },
    });
  }
  await alertOrderStatus({
    number: order.number,
    email: order.email,
    fromLabel: ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status,
    toLabel: ORDER_STATUS_LABELS.delivered,
    by: admin.email,
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "order.delivered",
    entityType: "order",
    entityId: order._id,
    summary: `${order.number} marked delivered`,
  });

  revalidatePath("/admin/shipping");
  backWith("/admin/shipping", "notice", `${order.number} marked delivered.`);
}
