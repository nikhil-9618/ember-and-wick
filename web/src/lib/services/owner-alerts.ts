import { formatMoney } from "../money";
import { getAppUrl } from "../config";
import { sendOwnerAlertEmail } from "./email";

/**
 * Short emails to the studio owner: one when an order is paid, one when a refund
 * is requested, one when the payment provider finishes that refund, and one when
 * the provider fails it.
 *
 * The mail goes out through the provider that already sends sign-up codes, so no
 * second setting is needed. `OWNER_ALERT_EMAIL` only changes the recipient.
 *
 * An alert is never allowed to break the order or the refund it reports: every
 * failure is logged and swallowed. The order and the audit log stay the record of
 * truth; the email is only a nudge.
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

async function sendAlert(input: {
  subject: string;
  intro: string;
  lines: AlertLine[];
  path: string;
}): Promise<void> {
  try {
    const base = (await getAppUrl()).replace(/\/$/, "");
    const link = `${base}${input.path}`;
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
    // the payment or the refund. The reason is already written to the server log
    // by the email service and shown on /admin/settings.
    console.error("[owner-alert] could not send:", error instanceof Error ? error.message : error);
  }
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
