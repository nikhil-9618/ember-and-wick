import type { Metadata } from "next";
import Link from "next/link";
import { listAdminAuditEntries } from "@/lib/services/audit";
import { adminListHref, parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Audit log", robots: { index: false, follow: false } };

const BASE = "/admin/audit";

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; action?: string; entityType?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("audit_log", "read");
  const params = await searchParams;
  const q = params.q?.trim() || undefined;
  const action = params.action?.trim() || undefined;
  const entityType = params.entityType?.trim() || undefined;
  const from = parseDateBound(params.from, "start");
  const to = parseDateBound(params.to, "end");

  const result = await listAdminAuditEntries({
    q,
    action,
    entityType,
    from,
    to,
    page: parsePageNumber(params.page),
  });
  const entries = result.items;
  const filters = { q, action, entityType, from: params.from?.trim(), to: params.to?.trim() };
  const hasFilter = Boolean(q || action || entityType || params.from || params.to);

  return (
    <div>
      <h1 className="text-2xl">Audit log</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Every privileged change — order status, refunds, prices, stock, coupons and review moderation — is recorded
        here with the admin who made it. Entries are append-only.
      </p>

      <div className="mt-3">
        <AdminListSummary
          total={result.total}
          page={result.page}
          perPage={result.perPage}
          singular="entry"
          plural="entries"
        />
      </div>

      <AdminDateFilter base={BASE} from={params.from} to={params.to} hasFilter={hasFilter}>
        <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
          Search
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Admin, summary or action"
            className="w-56 border border-line bg-ivory px-3 py-1.5 text-sm normal-case tracking-normal text-ink"
          />
        </label>
        {action ? <input type="hidden" name="action" value={action} /> : null}
        {entityType ? <input type="hidden" name="entityType" value={entityType} /> : null}
      </AdminDateFilter>

      {action || entityType ? (
        <p className="mt-3 text-xs text-ink-soft">
          Filtered by{" "}
          {[action ? `action ${action}` : null, entityType ? `entity ${entityType}` : null].filter(Boolean).join(" and ")}.{" "}
          <Link href={adminListHref(BASE, { q, from: filters.from, to: filters.to })} className="text-clay hover:underline">
            Remove this filter
          </Link>
        </p>
      ) : null}

      {entries.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {hasFilter ? "No audit entries match this filter." : "No admin changes recorded yet."}
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[42rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">When</th>
                <th scope="col" className="py-2 font-medium">Admin</th>
                <th scope="col" className="py-2 font-medium">Action</th>
                <th scope="col" className="py-2 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-b border-line/70 align-top">
                  <td className="py-2 whitespace-nowrap text-ink-soft">
                    {new Date(entry.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </td>
                  <td className="py-2">{entry.actorEmail}</td>
                  <td className="py-2 font-mono text-xs">{entry.action}</td>
                  <td className="py-2">
                    {entry.summary}
                    <span className="block text-xs text-ink-soft">
                      {entry.entityType}
                      {entry.entityId ? ` · ${entry.entityId}` : ""}
                    </span>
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
