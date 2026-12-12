import { contains, getDb } from "../db";
import { dateRangeFilter, pageMeta, type AdminPage } from "../pagination";
import type { BannerDoc, CampaignDoc, FaqDoc, ProductionBatchDoc, ReviewDoc, UserDoc } from "../documents";
import { normaliseRole, type Role } from "../permissions";

/**
 * Paged read models for the CMS, review, shipping and staff admin lists.
 * Every count and page boundary is resolved by the database.
 */

export interface AdminContentFilter {
  q?: string;
  /** ISO start, inclusive. */
  from?: string;
  /** ISO end, inclusive. */
  to?: string;
  page?: number;
  perPage?: number;
}

export interface AdminBannerRow {
  id: string;
  title: string;
  message: string;
  href: string | null;
  position: number;
  isActive: boolean;
  createdAt: string;
}

export async function listAdminBanners(filter: AdminContentFilter): Promise<AdminPage<AdminBannerRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.banners.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.banners
    .find(query)
    .sort({ position: 1, created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const items = (rows as BannerDoc[]).map((banner) => ({
    id: banner._id,
    title: banner.title,
    message: banner.message,
    href: banner.href,
    position: banner.position,
    isActive: banner.is_active === 1,
    createdAt: banner.created_at,
  }));

  return { items, ...meta };
}

export interface AdminCampaignRow {
  id: string;
  name: string;
  subject: string;
  body: string;
  segment: CampaignDoc["segment"];
  status: string;
  sentCount: number;
  failedCount: number;
  error: string | null;
  sentAt: string | null;
  createdAt: string;
}

export async function listAdminCampaigns(filter: AdminContentFilter): Promise<AdminPage<AdminCampaignRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.campaigns.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.campaigns
    .find(query)
    .sort({ created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const items = (rows as CampaignDoc[]).map((campaign) => ({
    id: campaign._id,
    name: campaign.name,
    subject: campaign.subject,
    body: campaign.body,
    segment: campaign.segment,
    status: campaign.status,
    sentCount: campaign.sent_count,
    failedCount: campaign.failed_count,
    error: campaign.error,
    sentAt: campaign.sent_at,
    createdAt: campaign.created_at,
  }));

  return { items, ...meta };
}

export interface AdminCollectionRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  position: number;
  productCount: number;
  createdAt: string;
}

/** Collections keep their manual order after the date filter, so pages follow position. */
export async function listAdminCollections(filter: AdminContentFilter): Promise<AdminPage<AdminCollectionRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.categories.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.categories
    .find(query)
    .sort({ position: 1, name: 1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const counts = await db.products
    .aggregate<{ _id: string; count: number }>([{ $group: { _id: "$category_id", count: { $sum: 1 } } }])
    .toArray();
  const countMap = new Map(counts.map((row) => [row._id, row.count]));

  const items = rows.map((category) => ({
    id: category._id,
    slug: category.slug,
    name: category.name,
    description: category.description,
    imageUrl: category.image_url,
    position: category.position,
    productCount: countMap.get(category._id) ?? 0,
    createdAt: category.created_at,
  }));

  return { items, ...meta };
}

export interface AdminFaqRow {
  id: string;
  question: string;
  answer: string;
  category: string | null;
  position: number;
  isPublished: boolean;
  createdAt: string;
}

export async function listAdminFaqs(
  filter: AdminContentFilter & { published?: boolean },
): Promise<AdminPage<AdminFaqRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  if (filter.published === true) query.is_published = 1;
  if (filter.published === false) query.is_published = 0;
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.faqs.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.faqs
    .find(query)
    .sort({ position: 1, created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const items = (rows as FaqDoc[]).map((faq) => ({
    id: faq._id,
    question: faq.question,
    answer: faq.answer,
    category: faq.category,
    position: faq.position,
    isPublished: faq.is_published === 1,
    createdAt: faq.created_at,
  }));

  return { items, ...meta };
}

export interface AdminBatchRow {
  id: string;
  code: string;
  productId: string;
  variantId: string;
  quantity: number;
  pouredOn: string;
  cureUntil: string;
  status: string;
  notes: string | null;
  releasedAt: string | null;
}

/** Batches filter on the pour day, which is the date the operator records. */
export async function listAdminBatches(filter: AdminContentFilter): Promise<AdminPage<AdminBatchRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  const poured = dateRangeFilter(filter.from?.slice(0, 10), filter.to?.slice(0, 10));
  if (poured) query.poured_on = poured;

  const total = await db.production_batches.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.production_batches
    .find(query)
    .sort({ created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const items = (rows as ProductionBatchDoc[]).map((batch) => ({
    id: batch._id,
    code: batch.code,
    productId: batch.product_id,
    variantId: batch.variant_id,
    quantity: batch.quantity,
    pouredOn: batch.poured_on,
    cureUntil: batch.cure_until,
    status: batch.status,
    notes: batch.notes,
    releasedAt: batch.released_at,
  }));

  return { items, ...meta };
}

export interface AdminReviewRow {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  status: string;
  createdAt: string;
  productName: string;
  productId: string;
  author: string;
  email: string;
}

export async function listAdminReviews(
  filter: AdminContentFilter & { status?: string },
): Promise<AdminPage<AdminReviewRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  if (filter.status && ["pending", "published", "rejected"].includes(filter.status)) query.status = filter.status;
  if (filter.q) query.$or = [{ title: contains(filter.q) }, { body: contains(filter.q) }];
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.reviews.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.reviews
    .find(query)
    .sort({ created_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const reviews = rows as ReviewDoc[];
  const productIds = [...new Set(reviews.map((review) => review.product_id))];
  const userIds = [...new Set(reviews.map((review) => review.user_id))];
  const [products, users] = await Promise.all([
    productIds.length ? db.products.find({ _id: { $in: productIds } }).toArray() : Promise.resolve([]),
    userIds.length ? db.users.find({ _id: { $in: userIds } }).toArray() : Promise.resolve([]),
  ]);
  const productMap = new Map(products.map((product) => [product._id, product]));
  const userMap = new Map(users.map((user) => [user._id, user]));

  const items = reviews.map((review) => ({
    id: review._id,
    rating: review.rating,
    title: review.title,
    body: review.body,
    status: review.status,
    createdAt: review.created_at,
    productName: productMap.get(review.product_id)?.name ?? "",
    productId: review.product_id,
    author: userMap.get(review.user_id)?.name ?? "",
    email: userMap.get(review.user_id)?.email ?? "",
  }));

  return { items, ...meta };
}

export interface AdminShippingRow {
  id: string;
  number: string;
  email: string;
  status: string;
  carrier: string | null;
  tracking_number: string | null;
  shipped_at: string | null;
  created_at: string;
  item_count: number;
}

const SHIP_QUEUE = ["paid", "processing", "packed"];
const SHIP_TRANSIT = ["shipped"];

export async function listAdminShippingOrders(
  filter: AdminContentFilter & { group?: "awaiting" | "transit" },
): Promise<AdminPage<AdminShippingRow>> {
  const db = await getDb();
  const statuses = filter.group === "transit" ? SHIP_TRANSIT : filter.group === "awaiting" ? SHIP_QUEUE : [...SHIP_QUEUE, ...SHIP_TRANSIT];
  const query: Record<string, unknown> = { status: { $in: statuses } };
  if (filter.q) {
    const rx = contains(filter.q);
    query.$or = [{ number: rx }, { email: rx }, { tracking_number: rx }];
  }
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.orders.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.orders
    .find(query)
    .sort({ created_at: 1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const orderIds = rows.map((order) => order._id);
  const items = orderIds.length ? await db.order_items.find({ order_id: { $in: orderIds } }).toArray() : [];
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.order_id, (counts.get(item.order_id) ?? 0) + item.quantity);

  const mapped = rows.map((order) => ({
    id: order._id,
    number: order.number,
    email: order.email,
    status: order.status,
    carrier: order.carrier,
    tracking_number: order.tracking_number,
    shipped_at: order.shipped_at,
    created_at: order.created_at,
    item_count: counts.get(order._id) ?? 0,
  }));

  return { items: mapped, ...meta };
}

export interface AdminStaffRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  created_at: string;
  invitePending: boolean;
  lastSessionAt: string | null;
  activeSessions: number;
}

export async function listAdminStaff(filter: AdminContentFilter): Promise<AdminPage<AdminStaffRow>> {
  const db = await getDb();
  const query: Record<string, unknown> = { role: { $nin: ["customer"] } };
  const created = dateRangeFilter(filter.from, filter.to);
  if (created) query.created_at = created;

  const total = await db.users.countDocuments(query);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.users
    .find(query)
    .sort({ created_at: 1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();

  const users = rows as (UserDoc & { staff_invite_token_hash?: string | null })[];
  const ids = users.map((user) => user._id);
  const sessions = ids.length ? await db.sessions.find({ user_id: { $in: ids } }).sort({ created_at: -1 }).toArray() : [];
  const now = new Date().toISOString();
  const activity = new Map<string, { last: string | null; active: number }>();
  for (const id of ids) activity.set(id, { last: null, active: 0 });
  for (const session of sessions) {
    const entry = activity.get(session.user_id);
    if (!entry) continue;
    if (!entry.last || session.created_at > entry.last) entry.last = session.created_at;
    if (!session.revoked_at && session.expires_at > now) entry.active += 1;
  }

  const items = users.map((user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    role: normaliseRole(user.role),
    created_at: user.created_at,
    invitePending: Boolean(user.staff_invite_token_hash),
    lastSessionAt: activity.get(user._id)?.last ?? null,
    activeSessions: activity.get(user._id)?.active ?? 0,
  }));

  return { items, ...meta };
}
