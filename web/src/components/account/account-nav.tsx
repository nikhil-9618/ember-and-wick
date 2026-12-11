"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "./sign-out-button";

const GROUPS: { title: string; items: { href: string; label: string }[] }[] = [
  {
    title: "My account",
    items: [
      { href: "/account", label: "Overview" },
      { href: "/account/profile", label: "My Profile" },
      { href: "/account/orders", label: "My Orders" },
      { href: "/account/track", label: "Track Order" },
      { href: "/account/addresses", label: "My Addresses" },
      { href: "/account/wishlist", label: "My Wishlist" },
      { href: "/account/reviews", label: "My Reviews" },
    ],
  },
  {
    title: "Returns & support",
    items: [
      { href: "/account/returns", label: "Returns & Refunds" },
      { href: "/account/support", label: "Customer Support" },
      { href: "/account/faqs", label: "FAQs" },
    ],
  },
  {
    title: "Settings",
    items: [
      { href: "/account/notifications", label: "Notifications" },
      { href: "/account/password", label: "Change Password" },
    ],
  },
];

export function AccountNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/account" ? pathname === "/account" : pathname.startsWith(href));

  return (
    <nav aria-label="Account" className="h-fit text-sm">
      {GROUPS.map((group) => (
        <div key={group.title} className="mb-6 last:mb-0">
          <p className="text-[0.625rem] uppercase tracking-[0.18em] text-sand/70">{group.title}</p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 md:flex-col md:gap-y-1">
            {group.items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={`block border-l-2 py-1 pl-3 transition-colors ${
                    isActive(item.href)
                      ? "border-clay font-medium text-ivory"
                      : "border-transparent text-sand/70 hover:border-ivory/12 hover:text-ivory"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
            {group.title === "Settings" ? (
              <li>
                <SignOutButton variant="link" tone="dark" />
              </li>
            ) : null}
          </ul>
        </div>
      ))}
      {isAdmin ? (
        <Link href="/admin" className="mt-2 inline-block text-xs text-[#d99055] hover:underline">
          Admin dashboard →
        </Link>
      ) : null}
    </nav>
  );
}
