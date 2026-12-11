import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getOrderForUser, listUserOrders } from "@/lib/services/orders";
import { formatMoney } from "@/lib/money";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/orders";

export const metadata: Metadata = { title: "Track order", robots: { index: false, follow: false } };

export default async function TrackOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ number?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account/track");

  const params = await searchParams;
  const number = params.number?.trim().toUpperCase() ?? "";
  const order = number ? await getOrderForUser(user.id, number) : null;
  const recent = number && !order ? [] : (await listUserOrders(user.id)).slice(0, 5);

  return (
    <div>
      <h2 className="text-xl">Track order</h2>
      <p className="mt-1 text-sm text-sand/70">Enter the order number from your confirmation email.</p>

      <form action="/account/track" method="get" className="mt-5 flex flex-wrap gap-2">
        <input
          name="number"
          defaultValue={number}
          placeholder="EW-2026-000123"
          className="w-64 border border-ivory/25 bg-[#171310] px-3 py-2 text-sm"
          aria-label="Order number"
        />
        <button type="submit" className="bg-ivory px-5 py-2 text-sm text-ink hover:bg-sand">
          Track
        </button>
      </form>

      {number && !order ? (
        <p className="mt-4 border border-[#f0a07a] bg-clay/10 px-3 py-2 text-sm text-[#d99055]">
          We couldn&apos;t find that order on your account. Check the number and try again, or{" "}
          <Link href="/account/support" className="underline">
            write to support
          </Link>
          .
        </p>
      ) : null}

      {order ? (
        <section className="mt-8 border border-ivory/12 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-lg">{order.number}</p>
              <p className="text-xs text-sand/70">
                Placed {new Date(order.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })} ·{" "}
                {formatMoney(order.total)}
              </p>
            </div>
            <span className="bg-[#171310] px-3 py-1 text-xs uppercase tracking-wider text-ivory">
              {ORDER_STATUS_LABELS[order.status] ?? order.status}
            </span>
          </div>

          {order.carrier || order.trackingNumber ? (
            <p className="mt-4 text-sm text-sand/70">
              Courier: {order.carrier ?? "—"}
              {order.trackingNumber ? (
                <>
                  {" "}
                  · tracking <span className="font-mono text-xs">{order.trackingNumber}</span>
                </>
              ) : null}
            </p>
          ) : (
            <p className="mt-4 text-sm text-sand/70">No courier details yet. We add them the moment the parcel is picked up.</p>
          )}

          {order.statusHistory.length === 0 ? (
            <p className="mt-4 text-sm text-sand/70">No status changes recorded yet.</p>
          ) : (
            <ol className="mt-5 space-y-4 border-l border-ivory/12 pl-4">
              {[...order.statusHistory].reverse().map((entry) => (
                <li key={entry.id}>
                  <p className="text-sm">
                    {ORDER_STATUS_LABELS[entry.toStatus as OrderStatus] ?? entry.toStatus}
                  </p>
                  <p className="text-xs text-sand/70">
                    {new Date(entry.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                    {entry.reason ? ` · ${entry.reason}` : ""}
                  </p>
                </li>
              ))}
            </ol>
          )}

          <Link href={`/account/orders/${order.number}`} className="mt-5 inline-block text-xs text-[#d99055] hover:underline">
            Full order details →
          </Link>
        </section>
      ) : null}

      {!number && recent.length > 0 ? (
        <section className="mt-8">
          <h3 className="text-sm uppercase tracking-wider text-sand/70">Your recent orders</h3>
          <ul className="mt-2 divide-y divide-ivory/12 border-y border-ivory/12">
            {recent.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <Link href={`/account/track?number=${encodeURIComponent(item.number)}`} className="hover:text-[#d99055]">
                  {item.number}
                </Link>
                <span className="text-xs text-sand/70">{ORDER_STATUS_LABELS[item.status] ?? item.status}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
