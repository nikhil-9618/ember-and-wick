import { formatMoney } from "../money";
import { SITE_URL } from "../site";
import { sendOwnerAlertEmail } from "./email";

/**
 * Short emails to the studio owner: orders, payments, refunds, stock, new
 * customers, contact messages, reviews and claims.
 *
 * The mail goes out through the provider that already sends sign-up codes, so no
 * second setting is needed. `OWNER_ALERT_EMAIL` only changes the recipient.
 *
 * An alert is never allowed to break the order, refund or other action it
 * reports: every failure is logged and swallowed. The order, stock ledger and
 * audit log stay the record of truth; the email is only a nudge.
 */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface AlertLine {
  label: string;
  value: string;
}

function short(value: string, limit = 600): string {
  const clean = value.trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
}

async function sendAlert(input: {
  subject: string;
  intro: string;
  lines: AlertLine[];
  path: string;
}): Promise<void> {
  try {
    const link = `${SITE_URL.replace(/\/$/, "")}${input.path}`;
    const text = [
      input.intro,
      "",
      ...input.lines.map((line) => `${line.label}: ${line.value}`),
      "",
      `Open the panel: ${link}`,
    ].join("\n");
    const html = `<div style="font-family:Helvetica,Arial,sans-serif;color:#1b1917;line-height:1.6">
  <p>${escapeHtml(input.intro)}</p>
  <table style="border-collapse:collapse">
${input.lines
  .map(
    (line) =>
      `    <tr><td style="padding:2px 12px 2px 0;color:#554d44">${escapeHtml(line.label)}</td><td style="padding:2px 0">${escapeHtml(line.value)}</td></tr>`,
  )
  .join("\n")}
  </table>
  <p style="margin-top:16px"><a href="${escapeHtml(link)}">Open the panel</a></p>
</div>`;
    await sendOwnerAlertEmail({ subject: input.subject, text, html });
  } catch (error) {
    // A missing provider, an exhausted quota or a rejected sender must not stop
    // the action it reports. The reason is already written to the server log by
    // the email service and shown on /admin/settings.
    console.error("[owner-alert] could not send:", error instanceof Error ? error.message : error);
  }
}

/** Sent once per order, when the customer submits checkout. */
export async function alertOrderPlaced(order: {
  number: string;
  email: string;
  total: number;
  items: string[];
  couponCode?: string | null;
  notes?: string | null;
  lowStock?: { label: string; sku: string; stock: number; threshold: number }[];
}): Promise<void> {
  const lines: AlertLine[] = [
    { label: "Order", value: order.number },
    { label: "Total", value: formatMoney(order.total) },
    { label: "Customer", value: order.email },
    { label: "Items", value: order.items.join(", ") },
  ];
  if (order.couponCode) lines.push({ label: "Coupon", value: order.couponCode });
  if (order.notes) lines.push({ label: "Note", value: short(order.notes, 300) });
  if (order.lowStock && order.lowStock.length > 0) {
    lines.push({
      label: "Stock warning",
      value: order.lowStock
        .map((item) => `${item.label} (${item.sku}) has ${item.stock} left, threshold ${item.threshold}`)
        .join("; "),
    });
  }
  await sendAlert({
    subject: `New order: ${order.number} · ${formatMoney(order.total)}`,
    intro: "A new order was placed. The payment is not confirmed yet.",
    lines,
    path: `/admin/orders/${encodeURIComponent(order.number)}`,
  });
}

/** Sent once per order, when the payment is captured. */
export async function alertOrderPaid(order: {
  number: string;
  email: string;
  total: number;
}): Promise<void> {
  await sendAlert({
    subject: `Paid: ${order.number} · ${formatMoney(order.total)}`,
    intro: "An order is paid. Pack and dispatch it.",
    lines: [
      { label: "Order", value: order.number },
      { label: "Total", value: formatMoney(order.total) },
      { label: "Customer", value: order.email },
    ],
    path: `/admin/orders/${encodeURIComponent(order.number)}`,
  });
}

/** Sent when a payment attempt fails and the order moves to payment failed. */
export async function alertPaymentFailed(
  order: { number: string; email: string; total: number },
  detail: { code?: string | null; description?: string | null },
): Promise<void> {
  const reason = detail.description || detail.code || "Unknown reason";
  await sendAlert({
    subject: `Payment failed: ${order.number} · ${formatMoney(order.total)}`,
    intro: "A payment attempt failed. The customer can try again from their account.",
    lines: [
      { label: "Order", value: order.number },
      { label: "Total", value: formatMoney(order.total) },
      { label: "Customer", value: order.email },
      { label: "Reason", value: short(reason, 300) },
    ],
    path: `/admin/orders/${encodeURIComponent(order.number)}`,
  });
}

/** Sent when an order changes status in the panel or on the dispatch desk. */
export async function alertOrderStatus(order: {
  number: string;
  email: string;
  fromLabel: string;
  toLabel: string;
  note?: string | null;
  tracking?: string | null;
  carrier?: string | null;
  by?: string | null;
}): Promise<void> {
  const lines: AlertLine[] = [
    { label: "Order", value: order.number },
    { label: "Customer", value: order.email },
    { label: "From", value: order.fromLabel },
    { label: "To", value: order.toLabel },
  ];
  if (order.carrier) lines.push({ label: "Carrier", value: order.carrier });
  if (order.tracking) lines.push({ label: "Tracking", value: order.tracking });
  if (order.note) lines.push({ label: "Note", value: short(order.note, 300) });
  if (order.by) lines.push({ label: "Changed by", value: order.by });
  await sendAlert({
    subject: `Order ${order.number}: ${order.toLabel}`,
    intro: `Order ${order.number} moved from "${order.fromLabel}" to "${order.toLabel}".`,
    lines,
    path: `/admin/orders/${encodeURIComponent(order.number)}`,
  });
}

/** Sent when an order is cancelled by the customer or by staff. */
export async function alertOrderCancelled(order: {
  number: string;
  email: string;
  total?: number;
  by: string;
  reason?: string | null;
}): Promise<void> {
  const lines: AlertLine[] = [
    { label: "Order", value: order.number },
    { label: "Customer", value: order.email },
    { label: "Cancelled by", value: order.by },
  ];
  if (typeof order.total === "number") lines.push({ label: "Total", value: formatMoney(order.total) });
  if (order.reason) lines.push({ label: "Reason", value: short(order.reason, 300) });
  await sendAlert({
    subject: `Order cancelled: ${order.number}`,
    intro: "An order was cancelled and its stock was released.",
    lines,
    path: `/admin/orders/${encodeURIComponent(order.number)}`,
  });
}

/** Sent when stock is at or below its low-stock threshold after a change. */
export async function alertStockLow(item: {
  name?: string | null;
  variantName?: string | null;
  sku: string;
  stock: number;
  threshold: number;
  by?: string | null;
}): Promise<void> {
  const label = [item.name, item.variantName].filter(Boolean).join(" — ") || item.sku;
  const lines: AlertLine[] = [
    { label: "Item", value: label },
    { label: "SKU", value: item.sku },
    { label: "Stock left", value: String(item.stock) },
    { label: "Low-stock threshold", value: String(item.threshold) },
  ];
  if (item.by) lines.push({ label: "Changed by", value: item.by });
  await sendAlert({
    subject: `${item.stock <= 0 ? "Out of stock" : "Low stock"}: ${item.sku} · ${item.stock} left`,
    intro:
      item.stock <= 0
        ? "An item is out of stock. Turn it off or restock it."
        : "An item is at or below its low-stock threshold. Restock it soon.",
    lines,
    path: "/admin/inventory",
  });
}

/** Sent when a customer confirms their email and the account opens. */
export async function alertNewCustomer(customer: {
  name: string;
  email: string;
  phone?: string | null;
}): Promise<void> {
  const lines: AlertLine[] = [
    { label: "Name", value: customer.name },
    { label: "Email", value: customer.email },
  ];
  if (customer.phone) lines.push({ label: "Phone", value: customer.phone });
  await sendAlert({
    subject: `New customer: ${customer.name}`,
    intro: "A new customer confirmed their email and opened an account.",
    lines,
    path: "/admin/customers",
  });
}

/** Sent when someone uses the contact form. */
export async function alertContactMessage(message: {
  name: string;
  email: string;
  subject?: string | null;
  message: string;
}): Promise<void> {
  await sendAlert({
    subject: `New message: ${message.subject || message.name}`,
    intro: "A customer sent a message through the contact form.",
    lines: [
      { label: "Name", value: message.name },
      { label: "Email", value: message.email },
      ...(message.subject ? [{ label: "Subject", value: message.subject }] : []),
      { label: "Message", value: short(message.message) },
    ],
    path: "/admin/support",
  });
}

/** Sent when someone applies for a job opening. */
export async function alertJobApplication(application: {
  jobTitle: string;
  name: string;
  email: string;
  phone: string;
  coverLetter: string;
}): Promise<void> {
  await sendAlert({
    subject: `New job application: ${application.jobTitle}`,
    intro: `A new application arrived for "${application.jobTitle}".`,
    lines: [
      { label: "Role", value: application.jobTitle },
      { label: "Name", value: application.name },
      { label: "Email", value: application.email },
      { label: "Phone", value: application.phone },
      { label: "Letter", value: short(application.coverLetter) },
    ],
    path: "/admin/careers",
  });
}

/** Sent when a customer submits a review. It waits for moderation. */
export async function alertReviewSubmitted(review: {
  productName: string;
  rating: number;
  title?: string | null;
  body: string;
  customer: string;
}): Promise<void> {
  await sendAlert({
    subject: `New review: ${review.rating}★ for ${review.productName}`,
    intro: "A customer submitted a review. It waits for moderation.",
    lines: [
      { label: "Product", value: review.productName },
      { label: "Rating", value: `${review.rating} of 5` },
      ...(review.title ? [{ label: "Title", value: review.title }] : []),
      { label: "Customer", value: review.customer },
      { label: "Review", value: short(review.body) },
    ],
    path: "/admin/reviews",
  });
}

/** Sent when a staff member submits a claim for approval. */
export async function alertClaimSubmitted(claim: {
  reference: string;
  type: string;
  quantity: number;
  amount: number;
  resolution: string;
  description: string;
  by: string;
}): Promise<void> {
  await sendAlert({
    subject: `New claim: ${claim.reference}`,
    intro: "A staff member submitted a claim. It waits for approval.",
    lines: [
      { label: "Reference", value: claim.reference },
      { label: "Type", value: claim.type.replace(/_/g, " ") },
      { label: "Quantity", value: String(claim.quantity) },
      { label: "Resolution", value: claim.resolution },
      ...(claim.amount > 0 ? [{ label: "Amount", value: formatMoney(claim.amount) }] : []),
      { label: "Submitted by", value: claim.by },
      { label: "Details", value: short(claim.description) },
    ],
    path: "/admin/claims",
  });
}

/** Sent when a claim is approved or rejected. */
export async function alertClaimDecided(claim: {
  reference: string;
  decision: string;
  note?: string | null;
  by: string;
}): Promise<void> {
  await sendAlert({
    subject: `Claim ${claim.decision}: ${claim.reference}`,
    intro: `Claim ${claim.reference} was ${claim.decision}.`,
    lines: [
      { label: "Reference", value: claim.reference },
      { label: "Decision", value: claim.decision },
      { label: "Decided by", value: claim.by },
      ...(claim.note ? [{ label: "Note", value: short(claim.note, 300) }] : []),
    ],
    path: "/admin/claims",
  });
}

/**
 * Sent once per refund, when the payment provider reports that the refund
 * finished. This is the message that says the money has left; the request alert
 * only says a refund was asked for.
 */
export async function alertRefundCompleted(refund: {
  orderNumber: string;
  amount: number;
  reason: string;
  providerRefundId: string;
}): Promise<void> {
  await sendAlert({
    subject: `Refund finished: ${refund.orderNumber} · ${formatMoney(refund.amount)}`,
    intro: "The payment provider finished the refund. The money has left and is on its way to the customer.",
    lines: [
      { label: "Order", value: refund.orderNumber },
      { label: "Amount", value: formatMoney(refund.amount) },
      { label: "Reason", value: refund.reason },
      { label: "Provider refund id", value: refund.providerRefundId },
    ],
    path: "/admin/refunds",
  });
}

/**
 * Sent once per refund, when the payment provider rejects the refund. The money
 * never left, so the customer is still waiting for it.
 */
export async function alertRefundFailed(refund: {
  orderNumber: string;
  amount: number;
  reason: string;
  providerRefundId: string;
}): Promise<void> {
  await sendAlert({
    subject: `Refund failed: ${refund.orderNumber} · ${formatMoney(refund.amount)}`,
    intro:
      "The payment provider failed this refund. The money never left, so the customer is still waiting. Start the refund again in the panel, or pay the customer another way.",
    lines: [
      { label: "Order", value: refund.orderNumber },
      { label: "Amount", value: formatMoney(refund.amount) },
      { label: "Reason", value: refund.reason },
      { label: "Provider refund id", value: refund.providerRefundId },
    ],
    path: "/admin/refunds",
  });
}

/** Sent once per refund record, whether it needs a second approval or not. */
export async function alertRefundRequested(refund: {
  orderNumber: string;
  amount: number;
  reason: string;
  needsApproval: boolean;
  requestedBy: string;
}): Promise<void> {
  await sendAlert({
    subject: `Refund ${refund.needsApproval ? "needs approval" : "started"}: ${refund.orderNumber} · ${formatMoney(refund.amount)}`,
    intro: refund.needsApproval
      ? "A refund is requested and waits for a second admin to approve it."
      : "A refund is requested and was started at the payment provider.",
    lines: [
      { label: "Order", value: refund.orderNumber },
      { label: "Amount", value: formatMoney(refund.amount) },
      { label: "Reason", value: refund.reason },
      { label: "Asked by", value: refund.requestedBy },
    ],
    path: "/admin/refunds",
  });
}
