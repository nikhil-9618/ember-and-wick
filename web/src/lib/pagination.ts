/**
 * Paging and date filters shared by the admin lists.
 *
 * Every admin list takes a 1-based page, a fixed page size and an optional
 * inclusive `from` / `to` day. Dates arrive as `YYYY-MM-DD` and are widened to
 * ISO bounds, which matches how timestamps are stored (ISO strings that sort
 * lexicographically).
 */

export const ADMIN_PAGE_SIZE = 25;

export interface PageMeta {
  page: number;
  perPage: number;
  total: number;
  pages: number;
}

export type AdminPage<T> = PageMeta & { items: T[] };

export function parsePageNumber(raw: string | undefined): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : 1;
}

function isRealDate(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  // Rejects days such as 2026-02-31, which Date would roll into March.
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === raw;
}

/** `from` becomes the first millisecond of the day; `to` the last. */
export function parseDateBound(raw: string | undefined, edge: "start" | "end"): string | undefined {
  const value = raw?.trim();
  if (!value || !isRealDate(value)) return undefined;
  return edge === "start" ? `${value}T00:00:00.000Z` : `${value}T23:59:59.999Z`;
}

/** Clamps a requested page to the real range and reports the totals. */
export function pageMeta(total: number, page: number, perPage: number = ADMIN_PAGE_SIZE): PageMeta {
  const size = Math.max(1, Math.floor(perPage));
  const pages = Math.max(1, Math.ceil(total / size));
  return { page: Math.min(Math.max(1, Math.floor(page)), pages), perPage: size, total, pages };
}

/** Builds a list URL, dropping empty filters so the address stays readable. */
export function adminListHref(base: string, params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${base}?${query}` : base;
}

/** The `created_at` clause for a date range, or undefined when neither bound is valid. */
export function dateRangeFilter(from?: string, to?: string): Record<string, string> | undefined {
  const range: Record<string, string> = {};
  if (from) range.$gte = from;
  if (to) range.$lte = to;
  return Object.keys(range).length ? range : undefined;
}
