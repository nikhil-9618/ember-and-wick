import type { Metadata } from "next";
import { formatMoney } from "@/lib/money";
import { listAdminCustomers } from "@/lib/services/admin-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";
import { DeleteButton } from "@/components/admin/delete-button";

import { requireCapabilityPage } from "@/lib/admin-guard";
import { can } from "@/lib/permissions";
export const metadata: Metadata = { title: "Customers", robots: { index: false, follow: false } };

const BASE = "/admin/customers";

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; from?: string; to?: string; page?: string }>;
}) {
  const staff = await requireCapabilityPage("customers", "read");
  const canDelete = can(staff.role, "customers", "write");
  const params = await searchParams;
  const q = params.q?.trim() || undefined;
  const from = parseDateBound(params.from, "start");
  const to = parseDateBound(params.to, "end");
  const result = await listAdminCustomers({ q, from, to, page: parsePageNumber(params.page) });
  const customers = result.items;
  const filters = { q, from: params.from?.trim(), to: params.to?.trim() };

  return (
    <div>
      <h1 className="text-2xl">Customers</h1>
      <div className="mt-1">
        <AdminListSummary
          total={result.total}
          page={result.page}
          perPage={result.perPage}
          singular="registered customer"
          order="newest first"
        />
      </div>

      <AdminDateFilter
        base={BASE}
        from={params.from}
        to={params.to}
        fromLabel="Joined from"
        toLabel="Joined to"
        hasFilter={Boolean(q || params.from || params.to)}
      >
        <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
          Search
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Name, email or phone"
            className="w-56 border border-line bg-ivory px-3 py-1.5 text-sm normal-case tracking-normal text-ink"
          />
        </label>
      </AdminDateFilter>

      {customers.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {result.total === 0 && !q && !params.from && !params.to ? "No customers yet." : "No customers match this filter."}
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[38rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">Customer</th>
                <th scope="col" className="py-2 font-medium">Joined</th>
                <th scope="col" className="py-2 text-right font-medium">Orders</th>
                <th scope="col" className="py-2 text-right font-medium">Lifetime value</th>
                <th scope="col" className="py-2 text-right font-medium">Last order</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer.id} className="border-b border-line/70">
                  <td className="py-2.5">
                    {customer.name}
                    <span className="block text-xs text-ink-soft">{customer.email}</span>
                    {customer.phone ? <span className="block text-xs text-ink-soft">{customer.phone}</span> : null}
                    {canDelete && customer.order_count === 0 ? (
                      <span className="mt-1 block">
                        <DeleteButton
                          endpoint={`/api/v1/admin/customers/${customer.id}`}
                          confirmText={`Delete the account ${customer.email}? This cannot be undone.`}
                        />
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2.5 text-ink-soft">
                    {new Date(customer.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                  </td>
                  <td className="py-2.5 text-right">{customer.order_count}</td>
                  <td className="py-2.5 text-right">{formatMoney(customer.lifetime_value)}</td>
                  <td className="py-2.5 text-right text-ink-soft">
                    {customer.last_order_at
                      ? new Date(customer.last_order_at).toLocaleDateString("en-IN", { dateStyle: "medium" })
                      : "—"}
                  </td>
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
