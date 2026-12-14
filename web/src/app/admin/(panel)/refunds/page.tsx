import type { Metadata } from "next";
import { formatMoney } from "@/lib/money";
import { RefundForm } from "@/components/admin/refund-form";
import { RefundApproveButton } from "@/components/admin/refund-approve-button";
import { getPaymentConfig, getRefundPolicy } from "@/lib/config";
import { getStaffUser } from "@/lib/auth";
import { REFUND_STATUSES, listAdminRefunds } from "@/lib/services/admin-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Refunds", robots: { index: false, follow: false } };

const BASE = "/admin/refunds";

export default async function AdminRefundsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("refunds", "read");
  const params = await searchParams;
  const status = params.status && (REFUND_STATUSES as readonly string[]).includes(params.status)
    ? params.status
    : undefined;
  const from = parseDateBound(params.from, "start");
  const to = parseDateBound(params.to, "end");

  const [result, pendingResult, paymentConfig, policy, currentUser] = await Promise.all([
    listAdminRefunds({ status, from, to, page: parsePageNumber(params.page) }),
    listAdminRefunds({ status: "requested", perPage: 50 }),
    getPaymentConfig(),
    getRefundPolicy(),
    getStaffUser(),
  ]);
  const refunds = result.items;
  const pending = pendingResult.items;
  const filters = { status, from: params.from?.trim(), to: params.to?.trim() };

  return (
    <div>
      <h1 className="text-2xl">Refunds</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Refunds are issued against the captured payment. Refunds of {formatMoney(policy.approvalThresholdPaise)} or more
        need approval from a second admin before any money moves. In test mode they complete instantly and are clearly
        labelled.
      </p>

      <p className="mt-4 border border-line bg-sand/30 px-4 py-3 text-sm text-ink-soft">
        A refund can fail at the payment provider. When that happens, the order goes back to paid, the customer gets a
        message that the money did not leave, and the order shows a note in Orders.
      </p>

      {paymentConfig.mode === "unconfigured" ? (
        <p className="mt-4 border border-clay/40 bg-clay/5 px-4 py-3 text-sm text-clay-dark">
          Payments are not configured, so refunds cannot be processed from this dashboard.
        </p>
      ) : null}

      {pending.length > 0 ? (
        <section className="mt-6 border border-clay/40 bg-clay/5 p-4">
          <h2 className="text-lg">Awaiting approval</h2>
          <ul className="mt-3 divide-y divide-clay/20 text-sm">
            {pending.map((refund) => (
              <li key={refund.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div>
                  <p>
                    {refund.order_number} · {formatMoney(refund.amount)}
                  </p>
                  <p className="text-xs text-ink-soft">
                    {refund.reason} · requested by {refund.requested_by_email ?? "an admin"}
                  </p>
                </div>
                <RefundApproveButton
                  refundId={refund.id}
                  disabledReason={
                    currentUser && refund.created_by === currentUser.id
                      ? "Requested by you — another admin must approve."
                      : null
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div>
          <AdminListSummary total={result.total} page={result.page} perPage={result.perPage} singular="refund" />

          <AdminDateFilter
            base={BASE}
            from={params.from}
            to={params.to}
            hasFilter={Boolean(status || params.from || params.to)}
          >
            <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
              Status
              <select name="status" defaultValue={status ?? ""} className="border border-line bg-ivory px-3 py-1.5 text-sm">
                <option value="">All</option>
                {REFUND_STATUSES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          </AdminDateFilter>

          {refunds.length === 0 ? (
            <p className="mt-4 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
              {result.total === 0 && !status && !params.from && !params.to
                ? "No refunds issued yet."
                : "No refunds match this filter."}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[36rem] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                    <th scope="col" className="py-2 font-medium">Order</th>
                    <th scope="col" className="py-2 font-medium">Reason</th>
                    <th scope="col" className="py-2 font-medium">Status</th>
                    <th scope="col" className="py-2 text-right font-medium">Amount</th>
                    <th scope="col" className="py-2 text-right font-medium">Requested</th>
                  </tr>
                </thead>
                <tbody>
                  {refunds.map((refund) => (
                    <tr key={refund.id} className="border-b border-line/70">
                      <td className="py-2">
                        {refund.order_number}
                        <span className="block text-xs text-ink-soft">{refund.email}</span>
                      </td>
                      <td className="py-2 text-ink-soft">{refund.reason}</td>
                      <td className="py-2">
                        {refund.status}
                        {refund.approved_by_email ? (
                          <span className="block text-xs text-ink-soft">approved by {refund.approved_by_email}</span>
                        ) : null}
                        {refund.provider_refund_id ? (
                          <span className="block font-mono text-[0.625rem] text-ink-soft">{refund.provider_refund_id}</span>
                        ) : null}
                      </td>
                      <td className="py-2 text-right">{formatMoney(refund.amount)}</td>
                      <td className="py-2 text-right text-ink-soft">
                        {new Date(refund.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <AdminPager base={BASE} page={result.page} pages={result.pages} filters={filters} />
        </div>

        <RefundForm mode={paymentConfig.mode} />
      </div>
    </div>
  );
}
