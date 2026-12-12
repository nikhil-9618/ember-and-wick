import { contains, getDb } from "../db";
import { dateRangeFilter, pageMeta, type AdminPage } from "../pagination";
import type { RefundDoc, UserDoc } from "../documents";

/**
 * Read models for the admin customer and refund lists.
 *
 * Both lists page and filter in the database. Only the rows on the current page
 * are hydrated, so the dashboard keeps working when the collections grow past
 * the old 100/200 row caps.
 */

export interface AdminListFilter {
  q?: string;
  /** ISO start, inclusive. */
  from?: string;
  /** ISO end, inclusive. */
  to?: string;
  page?: number;
  perPage?: number;
}

export interface AdminCustomerRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  created_at: string;
  order_count: number;
  lifetime_value: number;
  last_order_at: string | null;
}

export async function listAdminCustomers(filter: AdminListFilter): Promise<AdminPage<AdminCustomerRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = { role: "customer" };
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;
  if (filter.q) {
    const rx = contains(filter.q);
    query.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }

  const total = await db.users.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const users = await db.users
    .find(query)
    .sort({ created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const ids = (users as UserDoc[]).map((user) => user._id);
  const orders = ids.length
    ? await db.orders.find({ user_id: { $in: ids } }).toArray()
    : [];
  const totals = new Map<string, { count: number; value: number; last: string | null }>();
  for (const id of ids) totals.set(id, { count: 0, value: 0, last: null });
  for (const order of orders) {
    const row = totals.get(order.user_id ?? "");
    if (!row) continue;
    row.count += 1;
    if (order.payment_status === "paid") row.value += order.total;
    if (!row.last || order.created_at > row.last) row.last = order.created_at;
  }

  const items = (users as UserDoc[]).map((user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    created_at: user.created_at,
    order_count: totals.get(user._id)?.count ?? 0,
    lifetime_value: totals.get(user._id)?.value ?? 0,
    last_order_at: totals.get(user._id)?.last ?? null,
  }));

  return { items, ...meta };
}

export interface AdminGiftOrderRow {
  id: string;
  number: string;
  email: string;
  status: string;
  total: number;
  notes: string;
  created_at: string;
}

export interface AdminGiftStats {
  /** Orders to pack, across the same date range. */
  toPack: number;
  /** Sum of the gift order totals in paise, across the same date range. */
  value: number;
}

/** Orders that carry a gift note, paged in the database. */
export async function listAdminGiftOrders(
  filter: AdminListFilter,
): Promise<AdminPage<AdminGiftOrderRow> & { stats: AdminGiftStats }> {
  const db = await getDb();
  const query: Record<string, unknown> = {
    notes: { $nin: [null, ""] },
    status: { $nin: ["cancelled"] },
  };
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.orders.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const [rows, toPack, valueRow] = await Promise.all([
    db.orders
      .find(query)
      .sort({ created_at: -1 })
      .skip((meta.page - 1) * meta.perPage)
      .limit(meta.perPage)
      .toArray(),
    db.orders.countDocuments({ ...query, status: { $in: ["paid", "processing", "packed"] } }),
    db.orders
      .aggregate([{ $match: query }, { $group: { _id: null, value: { $sum: "$total" } } }])
      .toArray(),
  ]);

  const items = rows.map((order) => ({
    id: order._id,
    number: order.number,
    email: order.email,
    status: order.status,
    total: order.total,
    notes: order.notes ?? "",
    created_at: order.created_at,
  }));

  return { items, ...meta, stats: { toPack, value: (valueRow[0] as any)?.value ?? 0 } };
}

export const REFUND_STATUSES = ["requested", "processing", "completed", "failed"] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export interface AdminRefundRow {
  id: string;
  amount: number;
  reason: string;
  status: string;
  provider_refund_id: string | null;
  created_at: string;
  processed_at: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  requested_by_email: string | null;
  approved_by_email: string | null;
  order_number: string;
  email: string;
}

export async function listAdminRefunds(
  filter: AdminListFilter & { status?: string },
): Promise<AdminPage<AdminRefundRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  if (filter.status && (REFUND_STATUSES as readonly string[]).includes(filter.status)) {
    query.status = filter.status;
  }
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.refunds.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.refunds
    .find(query)
    .sort({ created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const refunds = rows as RefundDoc[];
  const orderIds = [...new Set(refunds.map((refund) => refund.order_id))];
  const userIds = [...new Set(refunds.flatMap((refund) => [refund.created_by, refund.approved_by]).filter((id): id is string => Boolean(id)))];
  const [orders, users] = await Promise.all([
    orderIds.length ? db.orders.find({ _id: { $in: orderIds } }).toArray() : Promise.resolve([]),
    userIds.length ? db.users.find({ _id: { $in: userIds } }).toArray() : Promise.resolve([]),
  ]);
  const orderMap = new Map(orders.map((order) => [order._id, order]));
  const userMap = new Map(users.map((user) => [user._id, user]));

  const items = refunds.map((refund) => ({
    id: refund._id,
    amount: refund.amount,
    reason: refund.reason,
    status: refund.status,
    provider_refund_id: refund.provider_refund_id,
    created_at: refund.created_at,
    processed_at: refund.processed_at,
    created_by: refund.created_by,
    approved_by: refund.approved_by,
    approved_at: refund.approved_at,
    requested_by_email: refund.created_by ? userMap.get(refund.created_by)?.email ?? null : null,
    approved_by_email: refund.approved_by ? userMap.get(refund.approved_by)?.email ?? null : null,
    order_number: orderMap.get(refund.order_id)?.number ?? "",
    email: orderMap.get(refund.order_id)?.email ?? "",
  }));

  return { items, ...meta };
}
