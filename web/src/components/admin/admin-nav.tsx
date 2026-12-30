"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminCanOpen, type Role } from "@/lib/permissions";

/**
 * Grouped admin navigation.
 *
 * Each section mirrors how the studio actually works: catalogue, sales,
 * customers, marketing, the website, business reporting and system settings.
 */

export interface NavItem {
  href: string;
  label: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const ADMIN_NAV: NavGroup[] = [
  { title: "Overview", items: [{ href: "/admin", label: "Dashboard" }] },
  {
    title: "Store",
    items: [
      { href: "/admin/products", label: "Products" },
      { href: "/admin/collections", label: "Collections" },
      { href: "/admin/inventory", label: "Inventory" },
      { href: "/admin/production-batches", label: "Production Batches" },
      { href: "/admin/claims", label: "Claims" },
    ],
  },
  {
    title: "Sales",
    items: [
      { href: "/admin/orders", label: "Orders" },
      { href: "/admin/payments", label: "Payments" },
      { href: "/admin/refunds", label: "Refunds" },
      { href: "/admin/shipping", label: "Shipping" },
    ],
  },
  {
    title: "Customers",
    items: [
      { href: "/admin/customers", label: "Customers" },
      { href: "/admin/reviews", label: "Reviews" },
      { href: "/admin/support", label: "Support" },
    ],
  },
  {
    title: "Marketing",
    items: [
      { href: "/admin/coupons", label: "Coupons" },
      { href: "/admin/campaigns", label: "Campaigns" },
      { href: "/admin/gifting", label: "Gifting" },
    ],
  },
  {
    title: "Website",
    items: [
      { href: "/admin/homepage", label: "Homepage" },
      { href: "/admin/about", label: "About page" },
      { href: "/admin/blog", label: "Insights (Blog)" },
      { href: "/admin/careers", label: "Careers" },
      { href: "/admin/partners", label: "Clients & Partners" },
      { href: "/admin/testimonials", label: "Testimonials" },
      { href: "/admin/faqs", label: "FAQs" },
      { href: "/admin/pages", label: "Pages & Policies" },
      { href: "/admin/media", label: "Media Library" },
      { href: "/admin/banners", label: "Banners" },
    ],
  },
  {
    title: "Business",
    items: [
      { href: "/admin/analytics", label: "Analytics" },
      { href: "/admin/reports", label: "Reports" },
    ],
  },
  {
    title: "System",
    items: [
      { href: "/admin/staff", label: "Staff & Roles" },
      { href: "/admin/settings", label: "Settings" },
      { href: "/admin/audit", label: "Audit Logs" },
      { href: "/admin/password", label: "Change password" },
    ],
  },
];

export function AdminNav({ role }: { role: Role }) {
  const pathname = usePathname();
  // Only areas the role may read are rendered; the page and the API enforce
  // the same matrix on the server, so a hidden link is never the control.
  const groups = ADMIN_NAV.map((group) => ({
    ...group,
    items: group.items.filter((item) => adminCanOpen(role, item.href)),
  })).filter((group) => group.items.length > 0);

  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  return (
    <nav aria-label="Admin" className="h-fit">
      {groups.map((group) => (
        <div key={group.title} className="mb-5 last:mb-0">
          <p className="text-[0.625rem] uppercase tracking-[0.18em] text-ink-soft/70">{group.title}</p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-sm lg:flex-col lg:gap-y-1">
            {group.items.map((item) => {
              const active = isActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`block border-l-2 py-1 pl-3 transition-colors ${
                      active
                        ? "border-clay font-medium text-ink"
                        : "border-transparent text-ink-soft hover:border-line hover:text-ink"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
