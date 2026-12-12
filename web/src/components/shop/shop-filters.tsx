"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icons";

/**
 * Mobile filter tray.
 *
 * On a phone the filter block would push the first candle almost a full screen
 * down, so it starts closed behind a single tap target. From `lg` up the same
 * markup is always visible and the toggle is hidden.
 */
export function ShopFilters({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="shop-filters"
        className="flex w-full items-center justify-between border border-ivory/25 px-4 py-3 text-[0.6875rem] uppercase tracking-[0.16em] text-ivory lg:hidden"
      >
        <span className="flex items-center gap-2">
          <Icon name={open ? "close" : "menu"} size={15} />
          Search, filters &amp; sort
        </span>
        <span className="text-sand/70">{open ? "Hide" : "Show"}</span>
      </button>

      <div
        id="shop-filters"
        className={open ? "m-enter mt-6 space-y-8" : "hidden space-y-8 lg:block"}
      >
        {children}
      </div>
    </div>
  );
}
