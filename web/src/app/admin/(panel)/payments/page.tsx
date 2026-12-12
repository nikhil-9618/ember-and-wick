import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { getPaymentConfig } from "@/lib/config";
import { formatMoney } from "@/lib/money";
import { getPaymentStats, listAdminPayments } from "@/lib/services/admin-catalog-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Payments", robots: { index: false, follow: false } };

const BASE = "/admin/payments";

const STATUS_STYLES: Record<string, string> = {
  captured: "bg-sage/15 text-sage",
  authorized: "bg-sand text-ink",
  created: "bg-sand text-ink-soft",
  failed: "bg-clay/10 text-clay-dark",
  refunded: "bg-ink/10 text-ink",
};

const STATUSES = ["created", "authorized", "captured", "failed", "refunded"];

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("payments", "read");
  const params = await searchParams;
  const status = params.status && STATUSES.includes(params.status) ? params.status : undefined;
  const from = parseDateBound(params.from, "start");
  const to = parseDateBound(params.to, "end");

  const db = await getDb();
  const [result, stats, webhooks, config] = await Promise.all([
    listAdminPayments({ status, from, to, page: parsePageNumber(params.page) }),
    getPaymentStats(),
    db.webhook_events.find({}).sort({ created_at: -1 }).limit(30).toArray(),
    getPaymentConfig(),
  ]);
  const payments = result.items;
  const filters = { status, from: params.from?.trim(), to: params.to?.trim() };
  const hasFilter = Boolean(status || params.from || params.to);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Payments</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Every gateway attempt, newest first. Only a verified webhook or signature check marks an order paid.
          </p>
        </div>
        <p className="border border-line px-3 py-1.5 text-xs uppercase tracking-wider text-ink-soft">
          Gateway: {config.mode === "razorpay" ? "Razorpay (live)" : config.mode === "test" ? "Test mode" : "Not configured"}
        </p>
      </div>

      {config.mode === "unconfigured" ? (
        <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">
          Checkout is paused because no gateway keys are set on the server. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to accept
          payments.
        </p>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Captured</p>
          <p className="mt-1 text-2xl">{formatMoney(stats.capturedAmount)}</p>
          <p className="text-xs text-ink-soft">{stats.capturedCount} payments</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Failed attempts</p>
          <p className="mt-1 text-2xl">{stats.failedCount}</p>
          <p className="text-xs text-ink-soft">{formatMoney(stats.failedAmount)} not collected</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Refunded</p>
          <p className="mt-1 text-2xl">{formatMoney(stats.refundedAmount)}</p>
          <p className="text-xs text-ink-soft">{stats.refundedCount} payments</p>
        </div>
      </div>

      <div className="mt-6">
        <AdminListSummary total={result.total} page={result.page} perPage={result.perPage} singular="attempt" />
      </div>

      <AdminDateFilter base={BASE} from={params.from} to={params.to} hasFilter={hasFilter}>
        <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
          Status
          <select name="status" defaultValue={status ?? ""} className="border border-line bg-ivory px-3 py-1.5 text-sm">
            <option value="">All</option>
            {STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </AdminDateFilter>

      {payments.length === 0 ? (
        <p className="mt-4 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {hasFilter
            ? "No payment attempts match this filter."
            : "No payment attempts yet. They appear here as soon as checkout starts."}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[46rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">When</th>
                <th scope="col" className="py-2 font-medium">Order</th>
                <th scope="col" className="py-2 font-medium">Provider</th>
                <th scope="col" className="py-2 font-medium">Reference</th>
                <th scope="col" className="py-2 font-medium">Status</th>
                <th scope="col" className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id} className="border-b border-line/70 align-top">
                  <td className="py-2.5 whitespace-nowrap text-ink-soft">
                    {new Date(payment.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </td>
                  <td className="py-2.5">
                    {payment.order_number ? (
                      <Link href={`/admin/orders/${payment.order_number}`} className="hover:text-clay">
                        {payment.order_number}
                      </Link>
                    ) : (
                      <span className="font-mono text-xs">{payment.order_id}</span>
                    )}
                    <span className="block text-xs text-ink-soft">{payment.email ?? ""}</span>
                  </td>
                  <td className="py-2.5 text-ink-soft">{payment.provider}</td>
                  <td className="py-2.5 font-mono text-xs text-ink-soft">
                    {payment.provider_payment_id ?? payment.provider_order_id ?? "—"}
                  </td>
                  <td className="py-2.5">
                    <span className={`px-2 py-0.5 text-xs uppercase tracking-wider ${STATUS_STYLES[payment.status] ?? "bg-sand"}`}>
                      {payment.status}
                    </span>
                    {payment.error_description ? (
                      <span className="mt-1 block text-xs text-clay-dark">{payment.error_description}</span>
                    ) : null}
                  </td>
                  <td className="py-2.5 text-right">{formatMoney(payment.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AdminPager base={BASE} page={result.page} pages={result.pages} filters={filters} />

      <section className="mt-12" aria-labelledby="webhooks-heading">
        <h2 id="webhooks-heading" className="text-lg">
          Gateway webhooks
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          Signed events received at <span className="font-mono text-xs">/api/v1/payments/webhook</span>, with replay protection.
        </p>
        {webhooks.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">No webhook events received yet.</p>
        ) : (
          <table className="mt-3 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">Received</th>
                <th scope="col" className="py-2 font-medium">Provider</th>
                <th scope="col" className="py-2 font-medium">Event</th>
                <th scope="col" className="py-2 font-medium">Status</th>
                <th scope="col" className="py-2 font-medium">Error</th>
              </tr>
            </thead>
            <tbody>
              {webhooks.map((event) => (
                <tr key={event._id} className="border-b border-line/70">
                  <td className="py-2 whitespace-nowrap text-ink-soft">
                    {new Date(event.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </td>
                  <td className="py-2 text-ink-soft">{event.provider}</td>
                  <td className="py-2 font-mono text-xs">{event.event_type}</td>
                  <td className="py-2 text-xs uppercase tracking-wider">{event.status}</td>
                  <td className="py-2 text-xs text-clay-dark">{event.error ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
