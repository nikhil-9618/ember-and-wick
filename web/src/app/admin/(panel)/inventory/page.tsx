import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom } from "@/lib/admin-guard";
import { formatMoney } from "@/lib/money";
import { adjustStockAction, updateThresholdAction } from "./actions";
import {
  getInventoryStats,
  listAdminInventoryMovements,
  listAdminInventoryVariants,
} from "@/lib/services/admin-catalog-lists";
import { adminListHref, parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Inventory", robots: { index: false, follow: false } };

const BASE = "/admin/inventory";

export default async function AdminInventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; view?: string; page?: string; mpage?: string; from?: string; to?: string }>;
}) {
  await requireCapabilityPage("inventory", "read");
  const params = await searchParams;
  const flash = messageFrom(params);
  const lowOnly = params.view === "low";
  const from = parseDateBound(params.from, "start");
  const to = parseDateBound(params.to, "end");

  const [result, stats, movements] = await Promise.all([
    listAdminInventoryVariants({ lowOnly, page: parsePageNumber(params.page) }),
    getInventoryStats(),
    listAdminInventoryMovements({ from, to, page: parsePageNumber(params.mpage) }),
  ]);
  const rows = result.items;
  const viewFilter = lowOnly ? "low" : undefined;
  const movementFilters = { from: params.from?.trim(), to: params.to?.trim() };
  const hasMovementFilter = Boolean(params.from || params.to);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Inventory</h1>
          <p className="mt-1 text-sm text-ink-soft">Every change writes a movement row, so stock always has a trail.</p>
        </div>
        <nav className="flex gap-2 text-xs">
          <Link
            href={BASE}
            className={`border px-2.5 py-1 uppercase tracking-wider ${!lowOnly ? "border-ink bg-ink text-ivory" : "border-line text-ink-soft"}`}
          >
            All variants
          </Link>
          <Link
            href={adminListHref(BASE, { view: "low" })}
            className={`border px-2.5 py-1 uppercase tracking-wider ${lowOnly ? "border-ink bg-ink text-ivory" : "border-line text-ink-soft"}`}
          >
            Low stock ({stats.lowCount})
          </Link>
        </nav>
      </div>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-4">
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Units on hand</p>
          <p className="mt-1 text-2xl">{stats.unitsOnHand}</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Stock value</p>
          <p className="mt-1 text-2xl">{formatMoney(stats.stockValue)}</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Low stock</p>
          <p className="mt-1 text-2xl text-clay-dark">{stats.lowCount}</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Out of stock</p>
          <p className="mt-1 text-2xl">{stats.outCount}</p>
          <p className="text-xs text-ink-soft">{stats.variants} variants tracked</p>
        </div>
      </div>

      <div className="mt-6">
        <AdminListSummary
          total={result.total}
          page={result.page}
          perPage={result.perPage}
          singular="variant"
          order="lowest stock first"
        />
      </div>

      {rows.length === 0 ? (
        <p className="mt-4 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {lowOnly ? "Every variant is above its threshold." : "No variants yet. Add a product first."}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[52rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">Variant</th>
                <th scope="col" className="py-2 text-right font-medium">Price</th>
                <th scope="col" className="py-2 text-right font-medium">Stock</th>
                <th scope="col" className="py-2 font-medium">Adjust</th>
                <th scope="col" className="py-2 font-medium">Low-stock alert</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-line/70 align-top">
                  <td className="py-3">
                    {row.productName}
                    <span className="block text-xs text-ink-soft">
                      {row.variantName} · <span className="font-mono">{row.sku}</span>
                    </span>
                  </td>
                  <td className="py-3 text-right">{formatMoney(row.price)}</td>
                  <td className={`py-3 text-right ${row.stock === 0 ? "text-clay-dark" : ""}`}>
                    {row.stock}
                    {row.stock <= row.threshold ? <span className="block text-[0.625rem] uppercase tracking-wider">low</span> : null}
                  </td>
                  <td className="py-3">
                    <form action={adjustStockAction} className="flex flex-wrap items-center gap-1.5">
                      <input type="hidden" name="variantId" value={row.id} />
                      <input
                        name="delta"
                        inputMode="numeric"
                        placeholder="+10 / -2"
                        required
                        className="w-20 border border-line bg-ivory px-2 py-1 text-xs"
                        aria-label={`Stock adjustment for ${row.sku}`}
                      />
                      <input
                        name="note"
                        placeholder="Reason"
                        className="w-28 border border-line bg-ivory px-2 py-1 text-xs"
                        aria-label={`Adjustment note for ${row.sku}`}
                      />
                      <button type="submit" className="border border-ink px-2 py-1 text-[0.625rem] uppercase tracking-wider hover:bg-sand">
                        Apply
                      </button>
                    </form>
                  </td>
                  <td className="py-3">
                    <form action={updateThresholdAction} className="flex items-center gap-1.5">
                      <input type="hidden" name="variantId" value={row.id} />
                      <input
                        name="threshold"
                        inputMode="numeric"
                        defaultValue={row.threshold}
                        className="w-16 border border-line bg-ivory px-2 py-1 text-xs"
                        aria-label={`Low-stock threshold for ${row.sku}`}
                      />
                      <button type="submit" className="border border-line px-2 py-1 text-[0.625rem] uppercase tracking-wider hover:border-ink">
                        Save
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AdminPager
        base={BASE}
        page={result.page}
        pages={result.pages}
        filters={{ view: viewFilter }}
        label="Variant pagination"
      />

      <section className="mt-12" aria-labelledby="movements-heading">
        <h2 id="movements-heading" className="text-lg">
          Recent movements
        </h2>
        <div className="mt-1">
          <AdminListSummary
            total={movements.total}
            page={movements.page}
            perPage={movements.perPage}
            singular="movement"
          />
        </div>

        <AdminDateFilter
          base={BASE}
          from={params.from}
          to={params.to}
          hasFilter={hasMovementFilter}
          clearHref={adminListHref(BASE, { view: viewFilter })}
        >
          {viewFilter ? <input type="hidden" name="view" value={viewFilter} /> : null}
        </AdminDateFilter>

        {movements.items.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">
            {hasMovementFilter ? "No movements in this date range." : "No stock movements recorded yet."}
          </p>
        ) : (
          <table className="mt-3 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">When</th>
                <th scope="col" className="py-2 font-medium">Variant</th>
                <th scope="col" className="py-2 font-medium">Reason</th>
                <th scope="col" className="py-2 text-right font-medium">Change</th>
                <th scope="col" className="py-2 font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {movements.items.map((movement) => (
                <tr key={movement.id} className="border-b border-line/70">
                  <td className="py-2 whitespace-nowrap text-ink-soft">
                    {new Date(movement.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </td>
                  <td className="py-2 font-mono text-xs">{movement.sku}</td>
                  <td className="py-2 text-xs uppercase tracking-wider text-ink-soft">{movement.reason.replace(/_/g, " ")}</td>
                  <td className={`py-2 text-right ${movement.delta > 0 ? "text-sage" : "text-clay-dark"}`}>
                    {movement.delta > 0 ? "+" : ""}
                    {movement.delta}
                  </td>
                  <td className="py-2 text-xs text-ink-soft">{movement.note ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <AdminPager
          base={BASE}
          page={movements.page}
          pages={movements.pages}
          filters={{ view: viewFilter, ...movementFilters }}
          pageParam="mpage"
          label="Movement pagination"
          className="mt-4"
        />
      </section>
    </div>
  );
}
