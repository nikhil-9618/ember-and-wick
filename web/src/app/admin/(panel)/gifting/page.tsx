import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { getStoreSettings } from "@/lib/services/content";
import { formatMoney } from "@/lib/money";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/orders";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Gifting", robots: { index: false, follow: false } };

export default async function AdminGiftingPage() {
  await requireCapabilityPage("cms", "read");
  const db = await getDb();
  const [orders, settings] = await Promise.all([
    db.orders
      .find({ notes: { $nin: [null, ""] }, status: { $nin: ["cancelled"] } })
      .sort({ created_at: -1 })
      .limit(100)
      .toArray() as Promise<any[]>,
    getStoreSettings(),
  ]);

  const awaiting = orders.filter((order) => ["paid", "processing", "packed"].includes(order.status));

  return (
    <div>
      <h1 className="text-2xl">Gifting</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Every order that carries a gift note, with the message to write. Notes are captured at checkout and never edited
        after the fact, so what you see is what the customer asked for.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Gift orders</p>
          <p className="mt-1 text-2xl">{orders.length}</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">To pack</p>
          <p className="mt-1 text-2xl text-clay-dark">{awaiting.length}</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Gift value</p>
          <p className="mt-1 text-2xl">{formatMoney(orders.reduce((sum, order) => sum + order.total, 0))}</p>
        </div>
      </div>

      <section className="mt-8 border border-line bg-sand/20 p-4">
        <h2 className="text-lg">Packing instructions</h2>
        <p className="mt-1 whitespace-pre-wrap text-sm text-ink-soft">{settings.giftNoteTemplate}</p>
        <Link href="/admin/settings" className="mt-2 inline-block text-xs text-clay hover:underline">
          Edit the gift note template in Settings →
        </Link>
      </section>

      {orders.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          No gift notes yet. Customers can add one in the notes field at checkout.
        </p>
      ) : (
        <ul className="mt-8 space-y-4">
          {orders.map((order) => (
            <li key={order._id} className="border border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link href={`/admin/orders/${order.number}`} className="text-sm hover:text-clay">
                    {order.number}
                  </Link>
                  <p className="text-xs text-ink-soft">
                    {order.email} · {ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status} ·{" "}
                    {new Date(order.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                  </p>
                </div>
                <p className="text-sm">{formatMoney(order.total)}</p>
              </div>
              <blockquote className="mt-3 border-l-2 border-clay/60 pl-3 text-sm italic text-ink-soft">
                “{order.notes}”
              </blockquote>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
