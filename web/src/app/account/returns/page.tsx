import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listUserOrders } from "@/lib/services/orders";
import { formatMoney } from "@/lib/money";
import { POLICIES } from "@/lib/brand";

export const metadata: Metadata = { title: "Returns & refunds", robots: { index: false, follow: false } };

export default async function AccountReturnsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account/returns");

  const [orders, db] = [await listUserOrders(user.id), await getDb()];
  const orderIds = orders.map((order) => order.id);
  const refunds = orderIds.length
    ? ((await db.refunds.find({ order_id: { $in: orderIds } }).sort({ created_at: -1 }).toArray()) as any[])
    : [];
  const orderById = new Map(orders.map((order) => [order.id, order]));
  const eligible = orders.filter(
    (order) =>
      order.status === "delivered" &&
      order.deliveredAt !== null &&
      Date.now() - new Date(order.deliveredAt).getTime() <= POLICIES.returnWindowDays * 86400000,
  );

  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-xl">Returns &amp; refunds</h2>
        <p className="mt-1 text-sm text-sand/70">
          Unlit candles can be returned within {POLICIES.returnWindowDays} days of delivery. Refunds go back to the original
          payment method once the parcel reaches the studio.
        </p>
      </section>

      <section aria-labelledby="refunds-heading">
        <h3 id="refunds-heading" className="text-sm uppercase tracking-wider text-sand/70">
          Your refunds
        </h3>
        {refunds.length === 0 ? (
          <p className="mt-2 border border-ivory/12 bg-[#171310] p-5 text-sm text-sand/70">No refunds on your account.</p>
        ) : (
          <ul className="mt-2 divide-y divide-ivory/12 border-y border-ivory/12">
            {refunds.map((refund) => {
              const order = orderById.get(refund.order_id);
              return (
                <li key={refund._id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                  <div>
                    {order ? (
                      <Link href={`/account/orders/${order.number}`} className="text-sm hover:text-[#d99055]">
                        {order.number}
                      </Link>
                    ) : null}
                    <p className="text-xs text-sand/70">
                      {refund.reason} · requested{" "}
                      {new Date(refund.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm">{formatMoney(refund.amount)}</p>
                    <p className="text-xs uppercase tracking-wider text-sand/70">{refund.status}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="eligible-heading">
        <h3 id="eligible-heading" className="text-sm uppercase tracking-wider text-sand/70">
          Eligible to return
        </h3>
        {eligible.length === 0 ? (
          <p className="mt-2 text-sm text-sand/70">
            No delivered orders inside the {POLICIES.returnWindowDays}-day window. Questions about an older order?{" "}
            <Link href="/account/support" className="text-[#d99055] hover:underline">
              Write to support
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-ivory/12 border-y border-ivory/12">
            {eligible.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <Link href={`/account/orders/${order.number}`} className="text-sm hover:text-[#d99055]">
                    {order.number}
                  </Link>
                  <p className="text-xs text-sand/70">
                    Delivered{" "}
                    {order.deliveredAt ? new Date(order.deliveredAt).toLocaleDateString("en-IN", { dateStyle: "medium" }) : ""}
                  </p>
                </div>
                <Link href="/account/support" className="border border-ivory/25 px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-[#171310]">
                  Request a return
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border border-ivory/12 bg-[#171310]/60 p-5 text-sm text-sand/70">
        <h3 className="text-sm uppercase tracking-wider text-ivory">How a return works</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Write to support with the order number and what went wrong.</li>
          <li>We confirm the return and share a pickup slot with our courier.</li>
          <li>Once the parcel reaches the studio we inspect it and approve the refund.</li>
          <li>The refund appears on the original payment method in 5-7 business days.</li>
        </ol>
        <p className="mt-3 text-xs">
          Damaged on arrival? Send a photo within 48 hours and we replace it free — no return needed.
        </p>
      </section>
    </div>
  );
}
