import { getDb } from "@/lib/db";
import { assertSameOrigin, apiRoute, json, readJson } from "@/lib/http";
import { refundSchema } from "@/lib/validation";
import { requireAdminCapability } from "@/lib/auth";
import { getRefundPolicy } from "@/lib/config";
import { auditActor } from "@/lib/services/audit";
import { listAdminRefunds } from "@/lib/services/admin-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import {
  createRefundRecord,
  executeRefund,
  loadCapturedPayment,
  loadRefundableOrder,
} from "@/lib/services/refunds";

export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "refunds");
  const policy = await getRefundPolicy();
  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? undefined;
  const from = parseDateBound(url.searchParams.get("from") ?? undefined, "start");
  const to = parseDateBound(url.searchParams.get("to") ?? undefined, "end");
  const page = parsePageNumber(url.searchParams.get("page") ?? undefined);
  const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("perPage") ?? 25)));
  const result = await listAdminRefunds({ status, from, to, page, perPage });
  return json({
    refunds: result.items,
    pagination: { page: result.page, perPage: result.perPage, total: result.total, pages: result.pages },
    refundPolicy: policy,
  });
});

export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const auth = await requireAdminCapability(request, "refunds");
  const input = await readJson(request, refundSchema);
  const db = await getDb();
  const policy = await getRefundPolicy();
  const actor = auditActor(auth);

  if (input.requestKey) {
    const existing = await db.refunds.findOne({ request_key: input.requestKey });
    if (existing) {
      const e = existing as any;
      return json({
        id: e._id,
        status: e.status,
        providerRefundId: e.provider_refund_id,
        requiresApproval: e.status === "requested",
        duplicate: true,
      });
    }
  }

  const order = await loadRefundableOrder(input.orderId);
  const paidPayment = await loadCapturedPayment(order.id);

  // The service reads what is already reserved on the order, so the approval
  // threshold applies to everything refunded on it, not to this request alone
  // (EW-04).
  const refund = await createRefundRecord({
    order,
    paymentId: paidPayment.id,
    amount: input.amount,
    reason: input.reason,
    requestKey: input.requestKey ?? null,
    actor,
    thresholdPaise: policy.approvalThresholdPaise,
  });

  if (refund.requiresApproval) {
    return json(
      {
        id: refund.id,
        status: refund.status,
        requiresApproval: true,
        approvalThresholdPaise: policy.approvalThresholdPaise,
      },
      { status: 202 },
    );
  }

  const result = await executeRefund({
    refund: {
      id: refund.id,
      amount: input.amount,
      reason: input.reason,
      order,
      payment: paidPayment,
    },
    actor,
    action: "refund.created",
  });

  return json(
    { id: refund.id, status: result.status, providerRefundId: result.providerRefundId, requiresApproval: false },
    { status: 201 },
  );
});