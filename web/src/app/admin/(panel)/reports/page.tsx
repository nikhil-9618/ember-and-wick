import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { pageMeta, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Reports", robots: { index: false, follow: false } };

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDay(value: string | undefined, fallback: string): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
}

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("reports", "read");
  const params = await searchParams;
  const to = parseDay(params.to, isoDay(new Date()));
  const from = parseDay(
    params.from,
    isoDay(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000)),
  );

  const db = await getDb();
  const fromIso = `${from}T00:00:00.000Z`;
  const toIso = `${to}T23:59:59.999Z`;
  const orders = (await db.orders.find({ created_at: { $gte: fromIso, $lte: toIso } } as any).sort({ created_at: 1 }).toArray()) as any[];
  const orderIds = orders.map((order) => order._id);
  const [items, refunds] = await Promise.all([
    orderIds.length ? (db.order_items.find({ order_id: { $in: orderIds } }).toArray() as Promise<any[]>) : Promise.resolve([]),
    orderIds.length ? (db.refunds.find({ order_id: { $in: orderIds } }).toArray() as Promise<any[]>) : Promise.resolve([]),
  ]);

  const units = new Map<string, { units: number; revenue: number }>();
  for (const item of items) {
    const entry = units.get(item.product_name) ?? { units: 0, revenue: 0 };
    entry.units += item.quantity;
    entry.revenue += item.line_total;
    units.set(item.product_name, entry);
  }

  const paid = orders.filter((order) => order.payment_status === "paid");
  const revenue = paid.reduce((sum, order) => sum + order.total, 0);
  const discounts = orders.reduce((sum, order) => sum + order.discount, 0);
  const shipping = orders.reduce((sum, order) => sum + order.shipping_fee, 0);
  const tax = orders.reduce((sum, order) => sum + order.tax, 0);
  const refunded = refunds.filter((refund) => refund.status === "completed").reduce((sum, refund) => sum + refund.amount, 0);
  const aov = paid.length ? Math.round(revenue / paid.length) : 0;
  const exportHref = `/api/v1/admin/reports/orders?from=${from}&to=${to}`;
  // Totals cover the whole range. Only the order table is paged.
  const paged = pageMeta(orders.length, parsePageNumber(params.page));
  const orderRows = [...orders].reverse().slice((paged.page - 1) * paged.perPage, paged.page * paged.perPage);

  return (
    <div>
      <h1 className="text-2xl">Reports</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Orders placed between the two dates, with the numbers you need for reconciliation and tax filing.
      </p>

      <AdminDateFilter
        base="/admin/reports"
        from={from}
        to={to}
        hasFilter={Boolean(params.from || params.to)}
      />
      <Link
        href={exportHref}
        className="mt-3 inline-block border border-ink px-4 py-1.5 text-xs uppercase tracking-wider hover:bg-sand"
      >
        Download CSV
      </Link>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Paid revenue</p>
          <p className="mt-1 text-2xl">{formatMoney(revenue)}</p>
          <p className="text-xs text-ink-soft">{paid.length} paid of {orders.length} orders</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Average order</p>
          <p className="mt-1 text-2xl">{formatMoney(aov)}</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Discounts given</p>
          <p className="mt-1 text-2xl">{formatMoney(discounts)}</p>
          <p className="text-xs text-ink-soft">shipping collected {formatMoney(shipping)}</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Tax recorded</p>
          <p className="mt-1 text-2xl">{formatMoney(tax)}</p>
          <p className="text-xs text-ink-soft">refunded {formatMoney(refunded)}</p>
        </div>
      </div>

      <section className="mt-10" aria-labelledby="products-heading">
        <h2 id="products-heading" className="text-lg">
          Units sold
        </h2>
        {units.size === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">No items in this period.</p>
        ) : (
          <table className="mt-3 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">Candle</th>
                <th scope="col" className="py-2 text-right font-medium">Units</th>
                <th scope="col" className="py-2 text-right font-medium">Line revenue</th>
              </tr>
            </thead>
            <tbody>
              {[...units.entries()]
                .sort((a, b) => b[1].revenue - a[1].revenue)
                .map(([name, entry]) => (
                  <tr key={name} className="border-b border-line/70">
                    <td className="py-2">{name}</td>
                    <td className="py-2 text-right">{entry.units}</td>
                    <td className="py-2 text-right">{formatMoney(entry.revenue)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="mt-10" aria-labelledby="orders-heading">
        <h2 id="orders-heading" className="text-lg">
          Orders in range ({orders.length})
        </h2>
        <div className="mt-2">
          <AdminListSummary
            total={orders.length}
            page={paged.page}
            perPage={paged.perPage}
            singular="order"
          />
        </div>
        {orders.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">No orders placed in this period.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                  <th scope="col" className="py-2 font-medium">Order</th>
                  <th scope="col" className="py-2 font-medium">Placed</th>
                  <th scope="col" className="py-2 font-medium">Payment</th>
                  <th scope="col" className="py-2 text-right font-medium">Discount</th>
                  <th scope="col" className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {orderRows.map((order) => (
                  <tr key={order._id} className="border-b border-line/70">
                    <td className="py-2 font-mono text-xs">{order.number}</td>
                    <td className="py-2 text-ink-soft">{new Date(order.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</td>
                    <td className="py-2 text-xs uppercase tracking-wider text-ink-soft">{order.payment_status}</td>
                    <td className="py-2 text-right text-ink-soft">{order.discount ? formatMoney(order.discount) : "—"}</td>
                    <td className="py-2 text-right">{formatMoney(order.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <AdminPager
          base="/admin/reports"
          page={paged.page}
          pages={paged.pages}
          filters={{ from: params.from?.trim(), to: params.to?.trim() }}
        />
      </section>
    </div>
  );
}
