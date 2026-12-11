import type { Metadata } from "next";
import Link from "next/link";
import { getDb, contains } from "@/lib/db";
import { messageFrom } from "@/lib/admin-guard";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/orders";
import { markDeliveredAction, saveShippingAction } from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Shipping", robots: { index: false, follow: false } };

const QUEUE = ["paid", "processing", "packed"];
const IN_TRANSIT = ["shipped"];

export default async function AdminShippingPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; q?: string }>;
}) {
  await requireCapabilityPage("order_status", "read");
  const params = await searchParams;
  const flash = messageFrom(params);
  const q = params.q?.trim() ?? "";

  const db = await getDb();
  const query: Record<string, unknown> = { status: { $in: [...QUEUE, ...IN_TRANSIT] } };
  if (q) query.$or = [{ number: contains(q) }, { email: contains(q) }, { tracking_number: contains(q) }];
  const orders = (await db.orders.find(query as any).sort({ created_at: 1 }).limit(200).toArray()) as any[];

  const orderIds = orders.map((order) => order._id);
  const items = orderIds.length ? ((await db.order_items.find({ order_id: { $in: orderIds } }).toArray()) as any[]) : [];
  const itemCount = new Map<string, number>();
  for (const item of items) itemCount.set(item.order_id, (itemCount.get(item.order_id) ?? 0) + item.quantity);

  const awaiting = orders.filter((order) => QUEUE.includes(order.status));
  const transit = orders.filter((order) => IN_TRANSIT.includes(order.status));

  return (
    <div>
      <h1 className="text-2xl">Shipping</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Paid and packed orders waiting to leave the studio, then everything in transit. Saving tracking here notifies the customer.
      </p>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <form action="/admin/shipping" method="get" className="mt-4 flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Order number, email or tracking"
          className="w-64 border border-line bg-ivory px-3 py-1.5 text-sm"
          aria-label="Search shipping queue"
        />
        <button type="submit" className="border border-ink px-3 py-1.5 text-xs uppercase tracking-wider">
          Search
        </button>
        {q ? (
          <Link href="/admin/shipping" className="px-2 py-1.5 text-xs text-ink-soft hover:text-ink">
            Clear
          </Link>
        ) : null}
      </form>

      <section className="mt-8" aria-labelledby="awaiting-heading">
        <h2 id="awaiting-heading" className="text-lg">
          Awaiting dispatch ({awaiting.length})
        </h2>
        {awaiting.length === 0 ? (
          <p className="mt-3 border border-line bg-sand/30 p-6 text-sm text-ink-soft">Nothing waiting to ship.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {awaiting.map((order) => (
              <li key={order._id} className="border border-line p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link href={`/admin/orders/${order.number}`} className="hover:text-clay">
                      {order.number}
                    </Link>
                    <p className="text-xs text-ink-soft">
                      {order.email} · {itemCount.get(order._id) ?? 0} items · placed{" "}
                      {new Date(order.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                    </p>
                  </div>
                  <p className="text-xs uppercase tracking-wider text-ink-soft">
                    {ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status}
                  </p>
                </div>
                <form action={saveShippingAction} className="mt-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="number" value={order.number} />
                  <label className="block">
                    <span className="eyebrow">Carrier</span>
                    <input
                      name="carrier"
                      defaultValue={order.carrier ?? ""}
                      placeholder="Delhivery"
                      className="mt-1 w-36 border border-line bg-ivory px-2 py-1.5 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="eyebrow">Tracking</span>
                    <input
                      name="tracking"
                      defaultValue={order.tracking_number ?? ""}
                      className="mt-1 w-48 border border-line bg-ivory px-2 py-1.5 text-sm"
                    />
                  </label>
                  <label className="flex items-center gap-2 pb-2 text-xs text-ink-soft">
                    <input type="checkbox" name="markShipped" defaultChecked={order.status === "packed"} />
                    Mark shipped
                  </label>
                  <button type="submit" className="bg-ink px-4 py-2 text-xs uppercase tracking-wider text-ivory hover:bg-clay-dark">
                    Save
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-12" aria-labelledby="transit-heading">
        <h2 id="transit-heading" className="text-lg">
          In transit ({transit.length})
        </h2>
        {transit.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">No parcels in transit.</p>
        ) : (
          <table className="mt-3 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">Order</th>
                <th scope="col" className="py-2 font-medium">Carrier</th>
                <th scope="col" className="py-2 font-medium">Tracking</th>
                <th scope="col" className="py-2 font-medium">Shipped</th>
                <th scope="col" className="py-2" />
              </tr>
            </thead>
            <tbody>
              {transit.map((order) => (
                <tr key={order._id} className="border-b border-line/70 align-top">
                  <td className="py-2.5">
                    <Link href={`/admin/orders/${order.number}`} className="hover:text-clay">
                      {order.number}
                    </Link>
                    <span className="block text-xs text-ink-soft">{order.email}</span>
                  </td>
                  <td className="py-2.5 text-ink-soft">{order.carrier ?? "—"}</td>
                  <td className="py-2.5 font-mono text-xs">{order.tracking_number ?? "—"}</td>
                  <td className="py-2.5 text-ink-soft">
                    {order.shipped_at ? new Date(order.shipped_at).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "—"}
                  </td>
                  <td className="py-2.5 text-right">
                    <form action={markDeliveredAction}>
                      <input type="hidden" name="number" value={order.number} />
                      <button type="submit" className="border border-line px-2.5 py-1 text-[0.625rem] uppercase tracking-wider hover:border-ink">
                        Mark delivered
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
