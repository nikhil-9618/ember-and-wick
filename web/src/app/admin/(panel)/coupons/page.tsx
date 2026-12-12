import type { Metadata } from "next";
import { listAdminCoupons } from "@/lib/services/admin-catalog-lists";
import { CouponManager } from "@/components/admin/coupon-manager";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Coupons", robots: { index: false, follow: false } };

const BASE = "/admin/coupons";

export default async function AdminCouponsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; active?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("coupons", "read");
  const params = await searchParams;
  const q = params.q?.trim() || undefined;
  const active = params.active === "1" ? true : params.active === "0" ? false : undefined;
  const from = parseDateBound(params.from, "start");
  const to = parseDateBound(params.to, "end");
  const result = await listAdminCoupons({ q, active, from, to, page: parsePageNumber(params.page) });
  const filters = {
    q,
    active: active === undefined ? undefined : active ? "1" : "0",
    from: params.from?.trim(),
    to: params.to?.trim(),
  };
  const hasFilter = Boolean(q || params.active || params.from || params.to);

  return (
    <div>
      <h1 className="text-2xl">Coupons</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Discounts are always recalculated on the server. Usage limits are enforced by a database constraint.
      </p>

      <div className="mt-3">
        <AdminListSummary total={result.total} page={result.page} perPage={result.perPage} singular="coupon" />
      </div>

      <AdminDateFilter
        base={BASE}
        from={params.from}
        to={params.to}
        fromLabel="Created from"
        toLabel="Created to"
        hasFilter={hasFilter}
      >
        <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
          Code
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Search a code"
            className="w-48 border border-line bg-ivory px-3 py-1.5 text-sm normal-case tracking-normal text-ink"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
          State
          <select name="active" defaultValue={params.active ?? ""} className="border border-line bg-ivory px-3 py-1.5 text-sm">
            <option value="">All</option>
            <option value="1">Active</option>
            <option value="0">Inactive</option>
          </select>
        </label>
      </AdminDateFilter>

      <CouponManager
        initial={result.items.map((coupon) => ({
          id: coupon.id,
          code: coupon.code,
          description: coupon.description,
          type: coupon.type,
          value: coupon.value,
          minSubtotal: coupon.min_subtotal,
          maxDiscount: coupon.max_discount,
          usageLimit: coupon.usage_limit,
          usedCount: coupon.used_count,
          startsAt: coupon.starts_at,
          endsAt: coupon.ends_at,
          isActive: coupon.is_active === 1,
        }))}
        emptyMessage={hasFilter ? "No coupons match this filter." : "No coupons yet."}
      />

      <AdminPager base={BASE} page={result.page} pages={result.pages} filters={filters} />
    </div>
  );
}
