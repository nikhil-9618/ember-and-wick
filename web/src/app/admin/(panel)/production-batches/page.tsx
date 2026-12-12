import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { messageFrom } from "@/lib/admin-guard";
import { listBatches } from "@/lib/services/content";
import { listAdminBatches } from "@/lib/services/admin-content-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";
import { createBatchAction, deleteBatchAction, releaseBatchAction } from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Production batches", robots: { index: false, follow: false } };

const STATUS_STYLES: Record<string, string> = {
  curing: "bg-sand text-ink-soft",
  ready: "bg-sage/15 text-sage",
  released: "bg-ink/10 text-ink",
};

export default async function AdminBatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("inventory", "read");
  const params = await searchParams;
  const flash = messageFrom(params);
  const db = await getDb();
  const [result, allBatches, variants, products] = await Promise.all([
    listAdminBatches({
      from: parseDateBound(params.from, "start"),
      to: parseDateBound(params.to, "end"),
      page: parsePageNumber(params.page),
    }),
    listBatches(),
    db.product_variants.find({ is_active: 1 }).sort({ product_id: 1, position: 1 }).toArray() as Promise<any[]>,
    db.products.find({}).toArray() as Promise<any[]>,
  ]);
  const productMap = new Map(products.map((product) => [product._id, product]));
  const variantMap = new Map<string, any>(variants.map((variant) => [variant._id, variant]));
  const today = new Date().toISOString().slice(0, 10);

  const batches = result.items;
  const curing = allBatches.filter((batch) => batch.status === "curing").length;
  const ready = allBatches.filter((batch) => batch.status === "ready").length;
  const unitsReady = allBatches.filter((batch) => batch.status === "ready").reduce((sum, batch) => sum + batch.quantity, 0);

  return (
    <div>
      <h1 className="text-2xl">Production batches</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Log every pour, let it cure, then release it to sellable stock in one step. Releasing writes an inventory movement.
      </p>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Curing</p>
          <p className="mt-1 text-2xl">{curing}</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Ready to release</p>
          <p className="mt-1 text-2xl text-sage">{ready}</p>
          <p className="text-xs text-ink-soft">{unitsReady} units</p>
        </div>
        <div className="border border-line bg-sand/30 p-4">
          <p className="eyebrow">Batches logged</p>
          <p className="mt-1 text-2xl">{allBatches.length}</p>
        </div>
      </div>

      <form action={createBatchAction} className="mt-8 grid gap-3 border border-line p-4 sm:grid-cols-6">
        <h2 className="text-lg sm:col-span-6">Log a pour</h2>
        <label className="block sm:col-span-3">
          <span className="eyebrow">Variant</span>
          <select name="variantId" required className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm">
            <option value="">Choose a variant…</option>
            {variants.map((variant) => (
              <option key={variant._id} value={variant._id}>
                {productMap.get(variant.product_id)?.name ?? "Product"} — {variant.name} ({variant.sku})
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="eyebrow">Quantity</span>
          <input name="quantity" inputMode="numeric" required min={1} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Poured on</span>
          <input type="date" name="pouredOn" defaultValue={today} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Cure days</span>
          <input name="cureDays" inputMode="numeric" defaultValue={7} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-2">
          <span className="eyebrow">Batch code (optional)</span>
          <input name="code" placeholder="auto" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-4">
          <span className="eyebrow">Notes</span>
          <input name="notes" placeholder="Wax lot, fragrance load, anything worth remembering" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <div className="sm:col-span-6">
          <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">
            Record batch
          </button>
        </div>
      </form>

      <div className="mt-4">
        <AdminListSummary
          total={result.total}
          page={result.page}
          perPage={result.perPage}
          singular="batch"
          plural="batches"
        />
      </div>
      <AdminDateFilter
        base="/admin/production-batches"
        from={params.from}
        to={params.to}
        fromLabel="Poured from"
        toLabel="Poured to"
        hasFilter={Boolean(params.from || params.to)}
      />

      {batches.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {params.from || params.to ? "No batches were poured in that date range." : "No batches logged yet."}
        </p>
      ) : (
        <div className="mt-8 overflow-x-auto">
          <table className="w-full min-w-[48rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">Batch</th>
                <th scope="col" className="py-2 font-medium">Variant</th>
                <th scope="col" className="py-2 text-right font-medium">Units</th>
                <th scope="col" className="py-2 font-medium">Poured</th>
                <th scope="col" className="py-2 font-medium">Cure until</th>
                <th scope="col" className="py-2 font-medium">Status</th>
                <th scope="col" className="py-2" />
              </tr>
            </thead>
            <tbody>
              {batches.map((batch) => {
                const variant = variantMap.get(batch.variantId);
                return (
                  <tr key={batch.id} className="border-b border-line/70 align-top">
                    <td className="py-2.5 font-mono text-xs">{batch.code}</td>
                    <td className="py-2.5">
                      {productMap.get(batch.productId)?.name ?? "Unknown"}
                      <span className="block text-xs text-ink-soft">{variant?.name ?? batch.variantId}</span>
                      {batch.notes ? <span className="mt-1 block text-xs text-ink-soft">{batch.notes}</span> : null}
                    </td>
                    <td className="py-2.5 text-right">{batch.quantity}</td>
                    <td className="py-2.5 text-ink-soft">{batch.pouredOn}</td>
                    <td className="py-2.5 text-ink-soft">{batch.cureUntil}</td>
                    <td className="py-2.5">
                      <span className={`px-2 py-0.5 text-xs uppercase tracking-wider ${STATUS_STYLES[batch.status] ?? "bg-sand"}`}>
                        {batch.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      {batch.status === "released" ? (
                        <span className="text-xs text-ink-soft">
                          In stock {batch.releasedAt ? new Date(batch.releasedAt).toLocaleDateString("en-IN", { dateStyle: "medium" }) : ""}
                        </span>
                      ) : (
                        <div className="flex flex-col items-end gap-1">
                          <form action={releaseBatchAction}>
                            <input type="hidden" name="id" value={batch.id} />
                            <button type="submit" className="border border-ink px-2.5 py-1 text-[0.625rem] uppercase tracking-wider hover:bg-sand">
                              Release to stock
                            </button>
                          </form>
                          <form action={deleteBatchAction}>
                            <input type="hidden" name="id" value={batch.id} />
                            <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">
                              Delete
                            </button>
                          </form>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <AdminPager
        base="/admin/production-batches"
        page={result.page}
        pages={result.pages}
        filters={{ from: params.from?.trim(), to: params.to?.trim() }}
      />
    </div>
  );
}
