import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/orders";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Analytics", robots: { index: false, follow: false } };

export default async function AdminAnalyticsPage() {
  await requireCapabilityPage("reports", "read");
  const db = await getDb();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [totals, daily, statuses, topProducts, refunds, newCustomers, repeat] = await Promise.all([
    db.orders
      .aggregate<{ paid: number; orders: number; units: number }>([
        { $match: { payment_status: "paid" } },
        { $lookup: { from: "order_items", localField: "_id", foreignField: "order_id", as: "items" } },
        {
          $group: {
            _id: null,
            paid: { $sum: "$total" },
            orders: { $sum: 1 },
            units: { $sum: { $sum: "$items.quantity" } },
          },
        },
      ])
      .toArray(),
    db.orders
      .aggregate<any>([
        { $match: { created_at: { $gte: since } } },
        {
          $group: {
            _id: { $substr: [{ $ifNull: ["$paid_at", "$created_at"] }, 0, 10] },
            revenue: { $sum: { $cond: [{ $eq: ["$payment_status", "paid"] }, "$total", 0] } },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    db.orders.aggregate<{ _id: string; count: number; value: number }>([
      { $group: { _id: "$status", count: { $sum: 1 }, value: { $sum: "$total" } } },
    ]).toArray(),
    db.order_items
      .aggregate<any>([
        { $lookup: { from: "orders", localField: "order_id", foreignField: "_id", as: "order" } },
        { $unwind: "$order" },
        { $match: { "order.payment_status": "paid" } },
        { $group: { _id: "$product_name", units: { $sum: "$quantity" }, revenue: { $sum: "$line_total" } } },
        { $sort: { revenue: -1 } },
        { $limit: 8 },
      ])
      .toArray(),
    db.refunds.aggregate<{ _id: string; total: number; count: number }>([
      { $match: { status: "completed" } },
      { $group: { _id: "$status", total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]).toArray(),
    db.users.countDocuments({ role: "customer", created_at: { $gte: since } }),
    db.orders
      .aggregate<{ _id: string; orders: number }>([
        { $match: { payment_status: "paid", user_id: { $ne: null } } },
        { $group: { _id: "$user_id", orders: { $sum: 1 } } },
        { $match: { orders: { $gte: 2 } } },
        { $count: "repeat" },
      ])
      .toArray(),
  ]);

  const total = (totals as any[])[0] ?? { paid: 0, orders: 0, units: 0 };
  const refunded = (refunds as any[])[0] ?? { total: 0, count: 0 };
  const repeatCustomers = (repeat as any[])[0]?.repeat ?? 0;
  const aov = total.orders > 0 ? Math.round(total.paid / total.orders) : 0;
  const maxRevenue = Math.max(1, ...(daily as any[]).map((day) => day.revenue));
  const statusTotal = (statuses as any[]).reduce((sum, row) => sum + row.count, 0);

  return (
    <div>
      <h1 className="text-2xl">Analytics</h1>
      <p className="mt-1 text-sm text-ink-soft">Lifetime paid revenue, the last 30 days, and how the order book is moving.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Paid revenue</p>
          <p className="mt-1 text-2xl">{formatMoney(total.paid)}</p>
          <p className="text-xs text-ink-soft">{total.orders} paid orders</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Average order</p>
          <p className="mt-1 text-2xl">{formatMoney(aov)}</p>
          <p className="text-xs text-ink-soft">{total.units} units sold</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Refunded</p>
          <p className="mt-1 text-2xl">{formatMoney(refunded.total)}</p>
          <p className="text-xs text-ink-soft">
            {refunded.count} refunds{total.paid > 0 ? ` · ${((refunded.total / total.paid) * 100).toFixed(1)}% of revenue` : ""}
          </p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Customers</p>
          <p className="mt-1 text-2xl">{repeatCustomers}</p>
          <p className="text-xs text-ink-soft">repeat buyers · {newCustomers} joined in 30 days</p>
        </div>
      </div>

      <section className="mt-10" aria-labelledby="trend-heading">
        <h2 id="trend-heading" className="text-lg">
          Revenue, last 30 days
        </h2>
        {(daily as any[]).length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">No orders in the last 30 days.</p>
        ) : (
          <div className="mt-4 flex items-end gap-1 border-b border-line pb-2" role="img" aria-label="Daily revenue for the last 30 days">
            {(daily as any[]).map((day) => (
              <div key={day._id} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full bg-clay/70"
                  style={{ height: `${Math.max(3, Math.round((day.revenue / maxRevenue) * 140))}px` }}
                  title={`${day._id}: ${formatMoney(day.revenue)} (${day.orders} orders)`}
                />
                <span className="text-[0.5rem] text-ink-soft">{day._id.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="funnel-heading">
          <h2 id="funnel-heading" className="text-lg">
            Orders by status
          </h2>
          <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
            {(statuses as any[]).map((row) => (
              <li key={row._id} className="flex items-center justify-between gap-3 py-2">
                <span>{ORDER_STATUS_LABELS[row._id as OrderStatus] ?? row._id}</span>
                <span className="text-ink-soft">
                  {row.count}
                  {statusTotal > 0 ? ` · ${Math.round((row.count / statusTotal) * 100)}%` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="top-heading">
          <h2 id="top-heading" className="text-lg">
            Revenue by candle
          </h2>
          {(topProducts as any[]).length === 0 ? (
            <p className="mt-3 text-sm text-ink-soft">No paid orders yet.</p>
          ) : (
            <table className="mt-3 w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                  <th scope="col" className="py-2 font-medium">Candle</th>
                  <th scope="col" className="py-2 text-right font-medium">Units</th>
                  <th scope="col" className="py-2 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {(topProducts as any[]).map((row) => (
                  <tr key={row._id} className="border-b border-line/70">
                    <td className="py-2">{row._id}</td>
                    <td className="py-2 text-right">{row.units}</td>
                    <td className="py-2 text-right">{formatMoney(row.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
