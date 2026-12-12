import type { Metadata } from "next";
import Link from "next/link";
import { listAdminOrders } from "@/lib/services/orders";
import { formatMoney } from "@/lib/money";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/orders";
import { adminListHref, parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Orders", robots: { index: false, follow: false } };

const BASE = "/admin/orders";

const FILTERS = [
  "all",
  "pending_payment",
  "paid",
  "processing",
  "packed",
  "shipped",
  "delivered",
  "payment_failed",
  "cancelled",
  "refunded",
];

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("orders", "read");
  const params = await searchParams;
  const status = params.status && params.status !== "all" ? params.status : undefined;
  const q = params.q?.trim() || undefined;
  const from = parseDateBound(params.from, "start");
  const to = parseDateBound(params.to, "end");
  const result = await listAdminOrders({
    status,
    q,
    from,
    to,
    page: parsePageNumber(params.page),
  });
  const orders = result.items;
  const filters = { status, q, from: params.from?.trim(), to: params.to?.trim() };

  return (
    <div>
      <h1 className="text-2xl">Orders</h1>
      <div className="mt-1">
        <AdminListSummary
          total={result.total}
          page={result.page}
          perPage={result.perPage}
          singular="order"
          order="sorted newest first"
        />
      </div>

      <AdminDateFilter
        base={BASE}
        from={params.from}
        to={params.to}
        hasFilter={Boolean(q || params.from || params.to)}
        clearHref={adminListHref(BASE, { status })}
      >
        <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
          Search
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Order number or email"
            className="w-56 border border-line bg-ivory px-3 py-1.5 text-sm normal-case tracking-normal text-ink"
          />
        </label>
        {status ? <input type="hidden" name="status" value={status} /> : null}
      </AdminDateFilter>

      <nav aria-label="Filter by status" className="mt-4 flex flex-wrap gap-2 text-xs">
        {FILTERS.map((filter) => (
          <Link
            key={filter}
            href={adminListHref(BASE, {
              status: filter === "all" ? undefined : filter,
              q,
              from: filters.from,
              to: filters.to,
            })}
            className={`border px-2.5 py-1 uppercase tracking-wider ${
              (status ?? "all") === filter ? "border-ink bg-ink text-ivory" : "border-line text-ink-soft"
            }`}
          >
            {filter === "all" ? "All" : ORDER_STATUS_LABELS[filter as OrderStatus] ?? filter}
          </Link>
        ))}
      </nav>

      {orders.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">No orders match this filter.</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[44rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">Order</th>
                <th scope="col" className="py-2 font-medium">Customer</th>
                <th scope="col" className="py-2 font-medium">Placed</th>
                <th scope="col" className="py-2 font-medium">Status</th>
                <th scope="col" className="py-2 font-medium">Payment</th>
                <th scope="col" className="py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id} className="border-b border-line/70">
                  <td className="py-2.5">
                    <Link href={`/admin/orders/${order.number}`} className="hover:text-clay">
                      {order.number}
                    </Link>
                  </td>
                  <td className="py-2.5 text-ink-soft">{order.email}</td>
                  <td className="py-2.5 text-ink-soft">
                    {new Date(order.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                  </td>
                  <td className="py-2.5">{ORDER_STATUS_LABELS[order.status] ?? order.status}</td>
                  <td className="py-2.5 text-xs uppercase tracking-wider text-ink-soft">{order.paymentStatus}</td>
                  <td className="py-2.5 text-right">{formatMoney(order.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AdminPager base={BASE} page={result.page} pages={result.pages} filters={filters} />
    </div>
  );
}
