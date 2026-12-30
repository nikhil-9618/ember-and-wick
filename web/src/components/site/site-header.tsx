import { getCurrentUser } from "@/lib/auth";
import { getCart } from "@/lib/services/cart";
import { getStoreSettings } from "@/lib/services/content";
import { SiteHeaderClient } from "@/components/site/site-header-client";

const NAV = [
  { href: "/shop", label: "Shop all" },
  { href: "/services", label: "Products" },
  { href: "/about", label: "Our story" },
  { href: "/blog", label: "Insights" },
  { href: "/careers", label: "Careers" },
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
    <SiteHeaderClient
      announcement={announcement}
      signedIn={Boolean(user)}
      userName={user ? user.name.split(" ")[0]! : ""}
      itemCount={itemCount}
      nav={NAV}
    />
  );
}
