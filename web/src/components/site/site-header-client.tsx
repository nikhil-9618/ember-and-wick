"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";
import { Icon } from "@/components/ui/icons";

type NavItem = { href: string; label: string };

/**
 * Header behaviour: a scrolled state, an active-route indicator, a cart badge
 * that pops when the count changes, and a real mobile drawer with Escape,
 * backdrop and body-scroll handling. The visual motion lives in globals.css so
 * every page shares the same timing and easing.
 */
export function SiteHeaderClient({
  announcement,
  signedIn,
  userName,
  itemCount,
  nav,
}: {
  announcement: string;
  signedIn: boolean;
  userName: string;
  itemCount: number;
  nav: NavItem[];
}) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // A route change always closes the drawer.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}?`);

  return (
    <header data-scrolled={scrolled} className="site-header sticky top-0 z-40 border-b border-ivory/12 bg-[#0f0c0a]/90 backdrop-blur">
      {announcement ? (
        <p className="relative z-40 bg-ink px-4 py-1.5 text-center text-[0.6875rem] uppercase tracking-[0.14em] text-ivory">
          {announcement}
        </p>
      ) : null}

      <div className="shell relative z-40 flex h-16 items-center justify-between gap-3 sm:gap-6">
        <Link href="/" className="shrink-0 font-display text-[1.0625rem] tracking-tight text-ivory sm:text-xl">
          {BRAND.name}
          <span className="text-[#d99055]">.</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`nav-link text-[0.8125rem] transition-colors hover:text-ivory ${
                isActive(item.href) ? "text-ivory" : "text-sand/70"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3.5 sm:gap-5">
          <Link
            href="/shop"
            className="hidden items-center gap-1.5 text-[0.8125rem] text-sand/70 transition-colors hover:text-ivory sm:flex"
            aria-label="Search candles"
          >
            <Icon name="search" size={17} />
            <span className="hidden lg:inline">Search</span>
          </Link>
          <Link
            href={signedIn ? "/account" : "/login"}
            aria-label={signedIn ? `Account, ${userName}` : "Sign in"}
            className="flex items-center gap-1.5 text-[0.8125rem] text-sand/70 transition-colors hover:text-ivory"
          >
            <Icon name="user" size={17} />
            <span className="hidden sm:inline">{signedIn ? userName : "Sign in"}</span>
          </Link>
          <Link
            href="/cart"
            className="relative flex items-center gap-1.5 text-[0.8125rem] text-sand/70 transition-colors hover:text-ivory"
            aria-label={`Cart, ${itemCount} item${itemCount === 1 ? "" : "s"}`}
          >
            <Icon name="bag" size={17} />
            <span className="hidden sm:inline">Cart</span>
            {itemCount > 0 ? (
              <span
                key={itemCount}
                className="m-pop absolute -right-3 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-clay px-1 text-[0.625rem] font-medium text-ivory"
              >
                {itemCount}
              </span>
            ) : null}
          </Link>

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className="-mr-2 flex h-10 w-10 items-center justify-center text-sand/70 transition-colors hover:text-ivory md:hidden"
          >
            <Icon name={open ? "close" : "menu"} size={18} />
          </button>
        </div>
      </div>

      {open ? (
        <div className="md:hidden">
          <button
            type="button"
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => setOpen(false)}
            className="m-backdrop fixed inset-0 z-30 bg-black/50"
          />
          <nav
            id="mobile-nav"
            aria-label="Primary mobile"
            className="m-drawer relative z-40 border-t border-ivory/12 bg-[#12100e]"
            data-open="true"
          >
            <ul className="shell py-4">
              {nav.map((item, index) => (
                <li key={item.href} className="m-enter" style={{ animationDelay: `${index * 35}ms` }}>
                  <Link
                    href={item.href}
                    aria-current={isActive(item.href) ? "page" : undefined}
                    className={`flex items-center justify-between border-b border-ivory/10 py-3 text-sm ${
                      isActive(item.href) ? "text-ivory" : "text-sand/70"
                    }`}
                  >
                    {item.label}
                    <Icon name="arrow-right" size={14} />
                  </Link>
                </li>
              ))}
              <li className="m-enter pt-4" style={{ animationDelay: "180ms" }}>
                <Link href={signedIn ? "/account" : "/login"} className="flex items-center gap-2 py-2 text-sm text-sand/70">
                  <Icon name="user" size={15} /> {signedIn ? userName : "Sign in"}
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
