import type { Metadata } from "next";
import Link from "next/link";
import { formatMoney } from "@/lib/money";
import { listAdminProducts } from "@/lib/services/admin-catalog-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Products", robots: { index: false, follow: false } };

const BASE = "/admin/products";

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("products", "read");
  const params = await searchParams;
  const q = params.q?.trim() || undefined;
  const status = params.status?.trim() || undefined;
  const from = parseDateBound(params.from, "start");
  const to = parseDateBound(params.to, "end");
  const result = await listAdminProducts({ q, status, from, to, page: parsePageNumber(params.page) });
  const products = result.items;
  const filters = { q, status, from: params.from?.trim(), to: params.to?.trim() };
  const hasFilter = Boolean(q || status || params.from || params.to);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Products</h1>
        <Link href="/admin/products/new" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">
          New product
        </Link>
      </div>

      <div className="mt-2">
        <AdminListSummary total={result.total} page={result.page} perPage={result.perPage} singular="product" />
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
          Search
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Name, slug or scent"
            className="w-56 border border-line bg-ivory px-3 py-1.5 text-sm normal-case tracking-normal text-ink"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
          Status
          <select name="status" defaultValue={status ?? ""} className="border border-line bg-ivory px-3 py-1.5 text-sm">
            <option value="">All</option>
            <option value="active">active</option>
            <option value="draft">draft</option>
            <option value="archived">archived</option>
          </select>
        </label>
      </AdminDateFilter>

      {products.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {hasFilter ? "No products match this filter." : "No products yet."}
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[40rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">Product</th>
                <th scope="col" className="py-2 font-medium">Category</th>
                <th scope="col" className="py-2 font-medium">Status</th>
                <th scope="col" className="py-2 text-right font-medium">Variants</th>
                <th scope="col" className="py-2 text-right font-medium">Stock</th>
                <th scope="col" className="py-2 text-right font-medium">Base price</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id} className="border-b border-line/70">
                  <td className="py-3">
                    <Link href={`/admin/products/${product.id}`} className="hover:text-clay">
                      {product.name}
                    </Link>
                    <span className="block font-mono text-xs text-ink-soft">/{product.slug}</span>
                  </td>
                  <td className="py-3 text-ink-soft">{product.category_name ?? "—"}</td>
                  <td className="py-3">
                    <span
                      className={`px-2 py-0.5 text-xs uppercase tracking-wider ${
                        product.status === "active"
                          ? "bg-sage/15 text-sage"
                          : product.status === "draft"
                            ? "bg-sand text-ink-soft"
                            : "bg-clay/10 text-clay-dark"
                      }`}
                    >
                      {product.status}
                    </span>
                  </td>
                  <td className="py-3 text-right">{product.variant_count}</td>
                  <td className={`py-3 text-right ${product.total_stock === 0 ? "text-clay-dark" : ""}`}>
                    {product.total_stock}
                  </td>
                  <td className="py-3 text-right">{formatMoney(product.base_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AdminPager base={BASE} page={result.page} pages={result.pages} filters={filters} />
    </div>
  );
}
