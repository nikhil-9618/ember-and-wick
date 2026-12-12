import { contains, getDb } from "../db";
import { dateRangeFilter, pageMeta, type AdminPage } from "../pagination";
import type { CouponDoc, PaymentDoc, ProductDoc, ProductVariantDoc } from "../documents";

/**
 * Paged read models for the remaining admin lists.
 *
 * Each list counts, filters and pages in the database. Related rows
 * (categories, variants, orders) are loaded only for the current page.
 */

export interface AdminCatalogFilter {
  q?: string;
  /** ISO start, inclusive. */
  from?: string;
  /** ISO end, inclusive. */
  to?: string;
  page?: number;
  perPage?: number;
}

export interface AdminProductRow {
  id: string;
  slug: string;
  name: string;
  status: string;
  base_price: number;
  variant_count: number;
  total_stock: number;
  category_name: string | null;
  created_at: string;
}

export async function listAdminProducts(
  filter: AdminCatalogFilter & { status?: string },
): Promise<AdminPage<AdminProductRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  if (filter.status && ["draft", "active", "archived"].includes(filter.status)) query.status = filter.status;
  if (filter.q) {
    const rx = contains(filter.q);
    query.$or = [{ name: rx }, { slug: rx }, { tagline: rx }, { scent_notes: rx }];
  }
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.products.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.products
    .find(query)
    .sort({ created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const products = rows as ProductDoc[];
  const ids = products.map((product) => product._id);
  const categoryIds = [...new Set(products.map((product) => product.category_id).filter((id): id is string => Boolean(id)))];
  const [categories, variants] = await Promise.all([
    categoryIds.length ? db.categories.find({ _id: { $in: categoryIds } }).toArray() : Promise.resolve([]),
    ids.length ? db.product_variants.find({ product_id: { $in: ids } }).toArray() : Promise.resolve([]),
  ]);
  const categoryNames = new Map(categories.map((category) => [category._id, category.name]));
  const counts = new Map<string, number>();
  const stock = new Map<string, number>();
  for (const variant of variants) {
    counts.set(variant.product_id, (counts.get(variant.product_id) ?? 0) + 1);
    stock.set(variant.product_id, (stock.get(variant.product_id) ?? 0) + (variant.stock ?? 0));
  }

  const items = products.map((product) => ({
    id: product._id,
    slug: product.slug,
    name: product.name,
    status: product.status,
    base_price: product.base_price,
    variant_count: counts.get(product._id) ?? 0,
    total_stock: stock.get(product._id) ?? 0,
    category_name: product.category_id ? categoryNames.get(product.category_id) ?? null : null,
    created_at: product.created_at,
  }));

  return { items, ...meta };
}

export interface AdminInventoryRow {
  id: string;
  sku: string;
  variantName: string;
  productName: string;
  price: number;
  stock: number;
  threshold: number;
  active: boolean;
}

export interface InventoryStats {
  unitsOnHand: number;
  stockValue: number;
  lowCount: number;
  outCount: number;
  variants: number;
}

/** Stock totals over every variant, independent of the page. */
export async function getInventoryStats(): Promise<InventoryStats> {
  const db = await getDb();
  const variants = (await db.product_variants.find({}).toArray()) as ProductVariantDoc[];
  let unitsOnHand = 0;
  let stockValue = 0;
  let lowCount = 0;
  let outCount = 0;
  for (const variant of variants) {
    const stockCount = variant.stock ?? 0;
    unitsOnHand += stockCount;
    stockValue += stockCount * (variant.price ?? 0);
    if (stockCount <= (variant.low_stock_threshold ?? 5)) lowCount += 1;
    if (stockCount === 0) outCount += 1;
  }
  return { unitsOnHand, stockValue, lowCount, outCount, variants: variants.length };
}

/** The variant table, lowest stock first so the urgent rows come up first. */
export async function listAdminInventoryVariants(
  filter: { lowOnly?: boolean; page?: number; perPage?: number },
): Promise<AdminPage<AdminInventoryRow>> {
  const db = await getDb();
  const variants = (await db.product_variants.find({}).sort({ stock: 1, sku: 1 }).toArray()) as ProductVariantDoc[];
  const lowOnly = filter.lowOnly === true;
  const filtered = lowOnly
    ? variants.filter((variant) => (variant.stock ?? 0) <= (variant.low_stock_threshold ?? 5))
    : variants;
  const meta = pageMeta(filtered.length, filter.page ?? 1, filter.perPage);
  const window = filtered.slice((meta.page - 1) * meta.perPage, meta.page * meta.perPage);

  const productIds = [...new Set(window.map((variant) => variant.product_id))];
  const products = productIds.length ? await db.products.find({ _id: { $in: productIds } }).toArray() : [];
  const productMap = new Map((products as ProductDoc[]).map((product) => [product._id, product]));

  const items = window.map((variant) => {
    const product = productMap.get(variant.product_id);
    return {
      id: variant._id,
      sku: variant.sku,
      variantName: variant.name,
      productName: product?.name ?? "Unknown product",
      price: variant.price,
      stock: variant.stock,
      threshold: variant.low_stock_threshold ?? 5,
      active: variant.is_active === 1,
    };
  });

  return { items, ...meta };
}

export interface AdminMovementRow {
  id: string;
  variant_id: string;
  sku: string;
  reason: string;
  delta: number;
  note: string | null;
  created_at: string;
}

export async function listAdminInventoryMovements(
  filter: AdminCatalogFilter,
): Promise<AdminPage<AdminMovementRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;
  if (filter.q) {
    const rx = contains(filter.q);
    query.$or = [{ note: rx }, { reason: rx }, { variant_id: rx }];
  }

  const total = await db.inventory_movements.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.inventory_movements
    .find(query)
    .sort({ created_at: -1, _id: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const variantIds = [...new Set(rows.map((row) => row.variant_id))];
  const variants = variantIds.length
    ? ((await db.product_variants.find({ _id: { $in: variantIds } }).toArray()) as ProductVariantDoc[])
    : [];
  const skus = new Map(variants.map((variant) => [variant._id, variant.sku]));

  const items = rows.map((row) => ({
    id: row._id,
    variant_id: row.variant_id,
    sku: skus.get(row.variant_id) ?? row.variant_id,
    reason: row.reason,
    delta: row.delta,
    note: row.note,
    created_at: row.created_at,
  }));

  return { items, ...meta };
}

export interface AdminCouponRow {
  id: string;
  code: string;
  description: string | null;
  type: "percent" | "fixed";
  value: number;
  min_subtotal: number;
  max_discount: number | null;
  usage_limit: number | null;
  used_count: number;
  starts_at: string | null;
  ends_at: string | null;
  is_active: number;
}

export async function listAdminCoupons(
  filter: AdminCatalogFilter & { active?: boolean },
): Promise<AdminPage<AdminCouponRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  if (filter.active === true) query.is_active = 1;
  if (filter.active === false) query.is_active = 0;
  if (filter.q) query.code = contains(filter.q);
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.coupons.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.coupons
    .find(query)
    .sort({ created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const items = (rows as CouponDoc[]).map((coupon) => ({
    id: coupon._id,
    code: coupon.code,
    description: coupon.description,
    type: coupon.type,
    value: coupon.value,
    min_subtotal: coupon.min_subtotal,
    max_discount: coupon.max_discount,
    usage_limit: coupon.usage_limit,
    used_count: coupon.used_count,
    starts_at: coupon.starts_at,
    ends_at: coupon.ends_at,
    is_active: coupon.is_active,
  }));

  return { items, ...meta };
}

export interface AdminPaymentRow {
  id: string;
  order_id: string;
  order_number: string | null;
  email: string | null;
  provider: string;
  provider_payment_id: string | null;
  provider_order_id: string | null;
  amount: number;
  currency: string;
  status: string;
  error_description: string | null;
  created_at: string;
}

export interface PaymentStats {
  capturedAmount: number;
  capturedCount: number;
  failedAmount: number;
  failedCount: number;
  refundedAmount: number;
  refundedCount: number;
}

/** Gateway totals over every payment, independent of the page. */
export async function getPaymentStats(): Promise<PaymentStats> {
  const db = await getDb();
  const rows = await db.payments
    .aggregate<{ _id: string; count: number; amount: number }>([
      { $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$amount" } } },
    ])
    .toArray();
  const byStatus = new Map(rows.map((row) => [row._id, row]));
  const read = (status: string) => ({ count: byStatus.get(status)?.count ?? 0, amount: byStatus.get(status)?.amount ?? 0 });
  const captured = read("captured");
  const failed = read("failed");
  const refunded = read("refunded");
  return {
    capturedAmount: captured.amount,
    capturedCount: captured.count,
    failedAmount: failed.amount,
    failedCount: failed.count,
    refundedAmount: refunded.amount,
    refundedCount: refunded.count,
  };
}

export async function listAdminPayments(
  filter: AdminCatalogFilter & { status?: string },
): Promise<AdminPage<AdminPaymentRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  if (filter.status && ["created", "authorized", "captured", "failed", "refunded"].includes(filter.status)) {
    query.status = filter.status;
  }
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.payments.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.payments
    .find(query)
    .sort({ created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const payments = rows as PaymentDoc[];
  const orderIds = [...new Set(payments.map((payment) => payment.order_id))];
  const orders = orderIds.length ? await db.orders.find({ _id: { $in: orderIds } }).toArray() : [];
  const orderMap = new Map(orders.map((order) => [order._id, order]));

  const items = payments.map((payment) => {
    const order = orderMap.get(payment.order_id);
    return {
      id: payment._id,
      order_id: payment.order_id,
      order_number: order?.number ?? null,
      email: order?.email ?? null,
      provider: payment.provider,
      provider_payment_id: payment.provider_payment_id,
      provider_order_id: payment.provider_order_id,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      error_description: payment.error_description,
      created_at: payment.created_at,
    };
  });

  return { items, ...meta };
}

export const SUPPORT_STATUSES = ["new", "read", "archived"] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export interface AdminSupportRow {
  id: string;
  name: string;
  email: string;
  subject: string | null;
  message: string;
  status: string;
  created_at: string;
}

export async function getSupportCounts(): Promise<Record<string, number>> {
  const db = await getDb();
  const rows = await db.contact_messages
    .aggregate<{ _id: string; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }])
    .toArray();
  return Object.fromEntries(rows.map((row) => [row._id, row.count]));
}

export async function listAdminSupportMessages(
  filter: AdminCatalogFilter & { status?: string },
): Promise<AdminPage<AdminSupportRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  if (filter.status && (SUPPORT_STATUSES as readonly string[]).includes(filter.status)) {
    query.status = filter.status;
  }
  if (filter.q) {
    const rx = contains(filter.q);
    query.$or = [{ name: rx }, { email: rx }, { subject: rx }, { message: rx }];
  }
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.contact_messages.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.contact_messages
    .find(query)
    .sort({ created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const items = rows.map((row) => ({
    id: row._id,
    name: row.name,
    email: row.email,
    subject: row.subject,
    message: row.message,
    status: row.status,
    created_at: row.created_at,
  }));

  return { items, ...meta };
}
