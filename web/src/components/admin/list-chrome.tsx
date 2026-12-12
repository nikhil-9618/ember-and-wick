import Link from "next/link";
import { adminListHref } from "@/lib/pagination";

/**
 * Shared chrome for the paged admin lists: the totals line, the date filter
 * form and the pager. Keeping one copy means a change to the wording or the
 * links happens in one place.
 */

export function AdminListSummary({
  total,
  page,
  perPage,
  singular,
  plural,
  order = "newest first",
}: {
  total: number;
  page: number;
  perPage: number;
  singular: string;
  plural?: string;
  order?: string;
}) {
  const first = total === 0 ? 0 : (page - 1) * perPage + 1;
  const last = Math.min(total, page * perPage);
  const noun = total === 1 ? singular : plural ?? `${singular}s`;
  return (
    <p className="text-sm text-ink-soft">
      {total} {noun}
      {total > 0 ? ` · showing ${first}–${last}` : ""}
      {order ? ` · ${order}.` : "."}
    </p>
  );
}

export function AdminDateFilter({
  base,
  from,
  to,
  fromLabel = "From",
  toLabel = "To",
  hasFilter,
  clearHref,
  children,
}: {
  base: string;
  from?: string;
  to?: string;
  fromLabel?: string;
  toLabel?: string;
  hasFilter: boolean;
  /** Where Clear goes; defaults to the bare list URL. */
  clearHref?: string;
  children?: React.ReactNode;
}) {
  return (
    <form action={base} method="get" className="mt-3 flex flex-wrap items-end gap-3">
      {children}
      <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
        {fromLabel}
        <input
          type="date"
          name="from"
          defaultValue={from ?? ""}
          className="border border-line bg-ivory px-3 py-1.5 text-sm"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
        {toLabel}
        <input
          type="date"
          name="to"
          defaultValue={to ?? ""}
          className="border border-line bg-ivory px-3 py-1.5 text-sm"
        />
      </label>
      <button type="submit" className="border border-ink px-3 py-1.5 text-xs uppercase tracking-wider">
        Apply
      </button>
      {hasFilter ? (
        <Link
          href={clearHref ?? base}
          className="px-2 py-1.5 text-xs uppercase tracking-wider text-ink-soft hover:text-clay"
        >
          Clear
        </Link>
      ) : null}
    </form>
  );
}

export function AdminPager({
  base,
  page,
  pages,
  filters = {},
  label = "Pagination",
  className = "mt-6",
  pageParam = "page",
}: {
  base: string;
  page: number;
  pages: number;
  filters?: Record<string, string | number | undefined>;
  label?: string;
  className?: string;
  /** Query key for the page number; a second pager on one page needs its own. */
  pageParam?: string;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={label} className={`${className} flex items-center justify-between border-t border-line pt-4 text-sm`}>
      {page > 1 ? (
        <Link href={adminListHref(base, { ...filters, [pageParam]: page - 1 })} className="hover:text-clay">
          ← Previous
        </Link>
      ) : (
        <span />
      )}
      <span className="text-xs uppercase tracking-wider text-ink-soft">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <Link href={adminListHref(base, { ...filters, [pageParam]: page + 1 })} className="hover:text-clay">
          Next →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
