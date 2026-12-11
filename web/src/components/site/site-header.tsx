import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getCart } from "@/lib/services/cart";
import { BRAND } from "@/lib/brand";
import { getStoreSettings } from "@/lib/services/content";
import { Icon } from "@/components/ui/icons";

const NAV = [
  { href: "/shop", label: "Shop all" },
  { href: "/shop?category=pure-beeswax", label: "Beeswax" },
  { href: "/shop?category=gifting", label: "Gifting" },
  { href: "/about", label: "Our story" },
  { href: "/faq", label: "FAQs" },
];

async function headerState() {
  try {
    const [user, settings] = await Promise.all([getCurrentUser(), getStoreSettings()]);
    if (!user) return { user: null, itemCount: 0, announcement: settings.announcement };
    const cart = await getCart(user.id);
    return { user, itemCount: cart.itemCount, announcement: settings.announcement };
  } catch {
    // Database not reachable (e.g. during build): render a signed-out header.
    return { user: null, itemCount: 0, announcement: "" };
  }
}

export async function SiteHeader() {
  const { user, itemCount, announcement } = await headerState();

  return (
    <header className="sticky top-0 z-40 border-b border-ivory/70 bg-[#0f0c0a]/90 backdrop-blur">
      {announcement ? (
        <p className="bg-ink px-4 py-1.5 text-center text-[0.6875rem] uppercase tracking-[0.14em] text-ivory">
          {announcement}
        </p>
      ) : null}
      <div className="shell flex h-16 items-center justify-between gap-6">
        <Link href="/" className="font-display text-xl tracking-tight text-ivory">
          {BRAND.name}
          <span className="ml-1 text-[#d99055]">.</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="nav-link text-[0.8125rem] text-sand/70 transition-colors hover:text-ivory"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-5">
          <Link
            href="/shop"
            className="hidden items-center gap-1.5 text-[0.8125rem] text-sand/70 transition-colors hover:text-ivory sm:flex"
            aria-label="Search candles"
          >
            <Icon name="search" size={17} />
            <span className="hidden lg:inline">Search</span>
          </Link>
          <Link
            href={user ? "/account" : "/login"}
            className="flex items-center gap-1.5 text-[0.8125rem] text-sand/70 transition-colors hover:text-ivory"
          >
            <Icon name="user" size={17} />
            <span>{user ? user.name.split(" ")[0] : "Sign in"}</span>
          </Link>
          <Link
            href="/cart"
            className="relative flex items-center gap-1.5 text-[0.8125rem] text-sand/70 transition-colors hover:text-ivory"
            aria-label={`Cart, ${itemCount} item${itemCount === 1 ? "" : "s"}`}
          >
            <Icon name="bag" size={17} />
            <span>Cart</span>
            {itemCount > 0 ? (
              <span className="absolute -right-3 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-clay px-1 text-[0.625rem] font-medium text-ivory">
                {itemCount}
              </span>
            ) : null}
          </Link>
        </div>
      </div>

      <details className="border-t border-ivory/70 md:hidden">
        <summary className="shell flex cursor-pointer list-none items-center gap-2 py-2 text-[0.75rem] uppercase tracking-[0.14em] text-sand/70">
          <Icon name="menu" size={15} />
          Browse
        </summary>
        <nav aria-label="Primary mobile" className="shell flex flex-col gap-3 pb-4">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-2 text-sm text-sand/70"
            >
              <Icon name={item.href === "/about" ? "sparkles" : item.href === "/faq" ? "message" : "tag"} size={15} />
              {item.label}
            </Link>
          ))}
        </nav>
      </details>
    </header>
  );
}
