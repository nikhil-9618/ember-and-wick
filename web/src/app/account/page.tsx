import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listUserOrders } from "@/lib/services/orders";
import { listNotifications } from "@/lib/services/notify";
import { formatMoney } from "@/lib/money";
import { ORDER_STATUS_LABELS } from "@/lib/orders";

export const metadata: Metadata = { title: "Overview", robots: { index: false, follow: false } };

export default async function AccountOverviewPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account");

  const db = await getDb();
  const [orders, notifications, wishlistCount, addressCount] = await Promise.all([
    listUserOrders(user.id),
    listNotifications(user.id),
    db.wishlist_items.countDocuments({ user_id: user.id }),
    db.addresses.countDocuments({ user_id: user.id }),
  ]);

  const recent = orders.slice(0, 3);
  const unread = notifications.filter((item) => !item.readAt).length;
  const spent = orders.filter((order) => order.paymentStatus === "paid").reduce((sum, order) => sum + order.total, 0);
  const inFlight = orders.filter((order) => ["paid", "processing", "packed", "shipped"].includes(order.status)).length;

  return (
    <div className="space-y-10">
      <section aria-labelledby="hello-heading">
        <h2 id="hello-heading" className="text-2xl">
          Hello, {user.name.split(" ")[0]}.
        </h2>
        <p className="mt-1 text-sm text-sand/70">
          Member since {new Date(user.created_at).toLocaleDateString("en-IN", { dateStyle: "long" })}.
        </p>
      </section>

      <section className="m-stagger grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4" aria-label="Account summary">
        <Link href="/account/orders" className="border border-ivory/12 bg-[#171310] p-4 transition-colors hover:border-ivory/25">
          <p className="eyebrow">Orders</p>
          <p className="mt-1 text-2xl">{orders.length}</p>
          <p className="text-xs text-sand/70">{inFlight} in progress</p>
        </Link>
        <Link href="/account/wishlist" className="border border-ivory/12 bg-[#171310] p-4 transition-colors hover:border-ivory/25">
          <p className="eyebrow">Wishlist</p>
          <p className="mt-1 text-2xl">{wishlistCount}</p>
          <p className="text-xs text-sand/70">saved candles</p>
        </Link>
        <Link href="/account/addresses" className="border border-ivory/12 bg-[#171310] p-4 transition-colors hover:border-ivory/25">
          <p className="eyebrow">Addresses</p>
          <p className="mt-1 text-2xl">{addressCount}</p>
          <p className="text-xs text-sand/70">saved for checkout</p>
        </Link>
        <Link href="/account/notifications" className="border border-ivory/12 bg-[#171310] p-4 transition-colors hover:border-ivory/25">
          <p className="eyebrow">Updates</p>
          <p className="mt-1 text-2xl">{unread}</p>
          <p className="text-xs text-sand/70">unread</p>
        </Link>
      </section>

      <section aria-labelledby="recent-heading">
        <div className="flex items-baseline justify-between">
          <h2 id="recent-heading" className="text-xl">
            Recent orders
          </h2>
          <Link href="/account/orders" className="text-xs text-[#d99055] hover:underline">
            All orders →
          </Link>
        </div>
        {recent.length === 0 ? (
          <div className="mt-4 border border-ivory/12 bg-[#171310] p-8 text-center">
            <p className="text-sm text-sand/70">No orders yet. Your first candle is waiting.</p>
            <Link href="/shop" className="mt-4 inline-block bg-ivory px-5 py-2.5 text-sm text-ink">
              Shop candles
            </Link>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-ivory/12 border-y border-ivory/12">
            {recent.map((order) => (
              <li key={order.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                <div>
                  <Link href={`/account/orders/${order.number}`} className="hover:text-[#d99055]">
                    {order.number}
                  </Link>
                  <p className="text-xs text-sand/70">
                    {new Date(order.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })} ·{" "}
                    {order.items.map((item) => item.productName).join(", ")}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm">{formatMoney(order.total)}</p>
                  <p className="text-xs text-[#9db08f]">{ORDER_STATUS_LABELS[order.status] ?? order.status}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {spent > 0 ? (
          <p className="mt-3 text-xs text-sand/70">Lifetime spend with the studio: {formatMoney(spent)}.</p>
        ) : null}
      </section>

      <section aria-labelledby="shortcuts-heading">
        <h2 id="shortcuts-heading" className="text-xl">
          Shortcuts
        </h2>
        <div className="m-stagger mt-4 grid gap-3 sm:grid-cols-2">
          <Link href="/account/track" className="border border-ivory/12 p-4 text-sm transition-colors hover:border-ivory/25">
            Track a parcel
            <span className="mt-1 block text-xs text-sand/70">See the live status and courier for any order.</span>
          </Link>
          <Link href="/account/returns" className="border border-ivory/12 p-4 text-sm transition-colors hover:border-ivory/25">
            Returns &amp; refunds
            <span className="mt-1 block text-xs text-sand/70">Check a refund or start a return.</span>
          </Link>
          <Link href="/account/profile" className="border border-ivory/12 p-4 text-sm transition-colors hover:border-ivory/25">
            Edit your profile
            <span className="mt-1 block text-xs text-sand/70">Name, phone and contact details.</span>
          </Link>
          <Link href="/account/password" className="border border-ivory/12 p-4 text-sm transition-colors hover:border-ivory/25">
            Change password
            <span className="mt-1 block text-xs text-sand/70">Signs out every other device.</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
