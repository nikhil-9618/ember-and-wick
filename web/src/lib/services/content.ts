import { BRAND } from "../brand";
import { randomId } from "../crypto";
import { getDb } from "../db";
import { insertInventoryMovement } from "./inventory";

/**
 * Storefront content and merchandising records the studio edits from the admin
 * panel: the homepage copy, announcement banners, FAQs, managed pages, email
 * campaigns and production batches.
 *
 * Everything here is stored in MongoDB. Singleton documents (homepage, store
 * settings) live in `settings` as JSON; the rest are their own collections. The
 * storefront reads the same functions, so an edit in admin is visible on the
 * public site after revalidation instead of being a dead form.
 */

export interface HomepageUsp {
  title: string;
  text: string;
}

export interface HomepageContent {
  eyebrow: string;
  headline: string;
  subheadline: string;
  primaryLabel: string;
  primaryHref: string;
  secondaryLabel: string;
  secondaryHref: string;
  /** Company introduction block below the hero. */
  introEyebrow: string;
  introTitle: string;
  introBody: string;
  /** Unique selling points, shown in a short grid. */
  usps: HomepageUsp[];
}

export const HOMEPAGE_DEFAULTS: HomepageContent = {
  eyebrow: "Small-batch · Poured in Bengaluru",
  headline: "Candles that behave like furniture.",
  subheadline:
    "Pure beeswax and natural soy, wooden wicks, and steam-distilled essential oils. Poured by hand, cured for a week, and made to burn slowly enough to notice.",
  primaryLabel: "Shop the collection",
  primaryHref: "/shop",
  secondaryLabel: "Our story",
  secondaryHref: "/about",
  introEyebrow: "Who we are",
  introTitle: "A small candle studio with a long view.",
  introBody:
    "Ember & Wick is a Bengaluru studio that pours candles by hand in small batches. Our vision is simple: a home lit by clean wax, honest scents and objects worth keeping. Every candle is made from beeswax, natural soy, FSC wooden wicks and steam-distilled essential oils.",
  usps: [
    { title: "Clean wax only", text: "Beeswax and natural soy. No paraffin, no phthalates, no synthetic musk." },
    { title: "Poured in small batches", text: "12 kg at a time, by hand at 62°C, then cured for seven days." },
    { title: "Wooden wicks", text: "FSC-certified wicks that crackle gently and burn evenly." },
    { title: "Refill and reuse", text: "Amber and ivory glass vessels you can wash and keep as brush pots or spice jars." },
  ],
};

export interface StoreSettings {
  announcement: string;
  supportEmail: string;
  supportPhone: string;
  supportAddress: string;
  supportHours: string;
  giftNoteTemplate: string;
}

export const STORE_SETTINGS_DEFAULTS: StoreSettings = {
  announcement: "",
  supportEmail: BRAND.supportEmail,
  supportPhone: BRAND.supportPhone,
  supportAddress: BRAND.address,
  supportHours: "Mon-Sat, 10am-6pm IST",
  giftNoteTemplate:
    "Wrapped in recycled kraft with a hand-stamped card. Write the customer's note by hand, tuck it under the ribbon and initial the back.",
};

async function readJsonSetting<T extends object>(id: string, fallback: T): Promise<T> {
  const db = await getDb();
  const doc = await db.settings.findOne({ _id: id });
  if (!doc?.value) return fallback;
  try {
    const parsed = JSON.parse(doc.value) as Partial<T>;
    return { ...fallback, ...parsed } as T;
  } catch {
    return fallback;
  }
}

async function writeJsonSetting(id: string, value: Record<string, unknown>): Promise<void> {
  const db = await getDb();
  await db.settings.updateOne({ _id: id }, { $set: { value: JSON.stringify(value) } }, { upsert: true });
}

export async function getHomepage(): Promise<HomepageContent> {
  return readJsonSetting<HomepageContent>("homepage_content", HOMEPAGE_DEFAULTS);
}

export async function saveHomepage(input: HomepageContent): Promise<void> {
  const usps = input.usps
    .map((item) => ({ title: item.title.trim(), text: item.text.trim() }))
    .filter((item) => item.title.length > 0 && item.text.length > 0)
    .slice(0, 6);
  await writeJsonSetting("homepage_content", { ...input, usps } as Record<string, unknown>);
}

export async function getStoreSettings(): Promise<StoreSettings> {
  return readJsonSetting<StoreSettings>("store_settings", STORE_SETTINGS_DEFAULTS);
}

export async function saveStoreSettings(input: StoreSettings): Promise<void> {
  await writeJsonSetting("store_settings", { ...input } as Record<string, unknown>);
}

/* ------------------------------------------------------------------ banners */

export interface Banner {
  id: string;
  title: string;
  message: string;
  href: string | null;
  position: number;
  isActive: boolean;
  createdAt: string;
}

function mapBanner(row: any): Banner {
  return {
    id: row._id,
    title: row.title,
    message: row.message,
    href: row.href,
    position: row.position ?? 0,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
  };
}

export async function listBanners(activeOnly = false): Promise<Banner[]> {
  const db = await getDb();
  const rows = await db.banners
    .find(activeOnly ? ({ is_active: 1 } as any) : {})
    .sort({ position: 1, created_at: 1 })
    .toArray();
  return (rows as any[]).map(mapBanner);
}

export async function createBanner(input: {
  title: string;
  message: string;
  href?: string | null;
  position?: number;
  isActive?: boolean;
}): Promise<string> {
  const db = await getDb();
  const id = randomId("bnr");
  await db.banners.insertOne({
    _id: id,
    title: input.title,
    message: input.message,
    href: input.href ?? null,
    position: input.position ?? 0,
    is_active: input.isActive === false ? 0 : 1,
    created_at: new Date().toISOString(),
  } as any);
  return id;
}

export async function updateBanner(
  id: string,
  input: { title?: string; message?: string; href?: string | null; position?: number; isActive?: boolean },
): Promise<void> {
  const db = await getDb();
  const set: Record<string, unknown> = {};
  if (input.title !== undefined) set.title = input.title;
  if (input.message !== undefined) set.message = input.message;
  if (input.href !== undefined) set.href = input.href;
  if (input.position !== undefined) set.position = input.position;
  if (input.isActive !== undefined) set.is_active = input.isActive ? 1 : 0;
  if (Object.keys(set).length === 0) return;
  await db.banners.updateOne({ _id: id }, { $set: set });
}

export async function deleteBanner(id: string): Promise<void> {
  const db = await getDb();
  await db.banners.deleteOne({ _id: id });
}

/* --------------------------------------------------------------------- faqs */

export interface Faq {
  id: string;
  question: string;
  answer: string;
  category: string | null;
  position: number;
  isPublished: boolean;
  createdAt: string;
}

function mapFaq(row: any): Faq {
  return {
    id: row._id,
    question: row.question,
    answer: row.answer,
    category: row.category,
    position: row.position ?? 0,
    isPublished: row.is_published === 1,
    createdAt: row.created_at,
  };
}

export async function listFaqs(publishedOnly = false): Promise<Faq[]> {
  const db = await getDb();
  const rows = await db.faqs
    .find(publishedOnly ? ({ is_published: 1 } as any) : {})
    .sort({ position: 1, created_at: 1 })
    .toArray();
  return (rows as any[]).map(mapFaq);
}

export async function createFaq(input: {
  question: string;
  answer: string;
  category?: string | null;
  position?: number;
  isPublished?: boolean;
}): Promise<string> {
  const db = await getDb();
  const id = randomId("faq");
  const now = new Date().toISOString();
  await db.faqs.insertOne({
    _id: id,
    question: input.question,
    answer: input.answer,
    category: input.category ?? null,
    position: input.position ?? 0,
    is_published: input.isPublished === false ? 0 : 1,
    created_at: now,
    updated_at: now,
  } as any);
  return id;
}

export async function updateFaq(
  id: string,
  input: { question?: string; answer?: string; category?: string | null; position?: number; isPublished?: boolean },
): Promise<void> {
  const db = await getDb();
  const set: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.question !== undefined) set.question = input.question;
  if (input.answer !== undefined) set.answer = input.answer;
  if (input.category !== undefined) set.category = input.category;
  if (input.position !== undefined) set.position = input.position;
  if (input.isPublished !== undefined) set.is_published = input.isPublished ? 1 : 0;
  await db.faqs.updateOne({ _id: id }, { $set: set });
}

export async function deleteFaq(id: string): Promise<void> {
  const db = await getDb();
  await db.faqs.deleteOne({ _id: id });
}

/* -------------------------------------------------------------------- pages */

export interface ManagedPage {
  slug: string;
  title: string;
  summary: string;
  body: string;
  updatedAt: string | null;
  overridden: boolean;
}

/** Pages the studio can edit. A stored document overrides the shipped layout. */
export const MANAGED_PAGES: { slug: string; title: string; summary: string; publicPath: string | null }[] = [
  { slug: "privacy", title: "Privacy policy", summary: "What we collect, why, and how long we keep it.", publicPath: "/privacy" },
  { slug: "terms", title: "Terms of service", summary: "The agreement between you and the studio.", publicPath: "/terms" },
  { slug: "refund-policy", title: "Returns & refund policy", summary: "The return window and how refunds are paid.", publicPath: "/refund-policy" },
  { slug: "shipping", title: "Shipping & delivery", summary: "Dispatch times, couriers and delivery estimates.", publicPath: "/pages/shipping" },
  { slug: "care", title: "Candle care guide", summary: "How to trim, burn and store a wooden-wick candle.", publicPath: "/pages/care" },
  { slug: "services", title: "Products & services", summary: "What we make, how we price it and how we work with customers.", publicPath: "/services" },
  { slug: "contact", title: "Contact us", summary: "How to reach the studio and what to expect when you write.", publicPath: "/contact" },
  { slug: "careers", title: "Careers", summary: "Working at the studio and how we hire.", publicPath: "/careers" },
];

export async function listPages(): Promise<ManagedPage[]> {
  const db = await getDb();
  const rows = await db.pages.find({}).toArray();
  const bySlug = new Map((rows as any[]).map((row) => [row.slug, row]));
  return MANAGED_PAGES.map((page) => {
    const row = bySlug.get(page.slug);
    return {
      slug: page.slug,
      title: row?.title ?? page.title,
      summary: row?.summary ?? page.summary,
      body: row?.body ?? "",
      updatedAt: row?.updated_at ?? null,
      overridden: Boolean(row),
    };
  });
}

export async function getPage(slug: string): Promise<ManagedPage | null> {
  const db = await getDb();
  const row = await db.pages.findOne({ slug });
  if (!row) {
    const known = MANAGED_PAGES.find((page) => page.slug === slug);
    return known
      ? { slug, title: known.title, summary: known.summary, body: "", updatedAt: null, overridden: false }
      : null;
  }
  const r = row as any;
  return { slug: r.slug, title: r.title, summary: r.summary, body: r.body, updatedAt: r.updated_at, overridden: true };
}

export async function savePage(input: {
  slug: string;
  title: string;
  summary?: string | null;
  body: string;
}): Promise<void> {
  const db = await getDb();
  await db.pages.updateOne(
    { slug: input.slug },
    {
      $set: {
        title: input.title,
        summary: input.summary ?? null,
        body: input.body,
        updated_at: new Date().toISOString(),
      },
      $setOnInsert: { _id: randomId("pg") },
    },
    { upsert: true },
  );
}

export async function deletePageOverride(slug: string): Promise<void> {
  const db = await getDb();
  await db.pages.deleteOne({ slug });
}

/* ---------------------------------------------------------------- campaigns */

export interface Campaign {
  id: string;
  name: string;
  subject: string;
  body: string;
  segment: "all_customers" | "buyers" | "non_buyers";
  status: "draft" | "sending" | "sent" | "failed";
  sentCount: number;
  failedCount: number;
  error: string | null;
  sentAt: string | null;
  createdAt: string;
}

export const SEGMENT_LABELS: Record<Campaign["segment"], string> = {
  all_customers: "All customers",
  buyers: "Customers with a paid order",
  non_buyers: "Customers without an order",
};

function mapCampaign(row: any): Campaign {
  return {
    id: row._id,
    name: row.name,
    subject: row.subject,
    body: row.body,
    segment: row.segment,
    status: row.status,
    sentCount: row.sent_count ?? 0,
    failedCount: row.failed_count ?? 0,
    error: row.error,
    sentAt: row.sent_at,
    createdAt: row.created_at,
  };
}

export async function listCampaigns(): Promise<Campaign[]> {
  const db = await getDb();
  const rows = await db.campaigns.find({}).sort({ created_at: -1 }).limit(100).toArray();
  return (rows as any[]).map(mapCampaign);
}

export async function createCampaign(input: {
  name: string;
  subject: string;
  body: string;
  segment: Campaign["segment"];
}): Promise<string> {
  const db = await getDb();
  const id = randomId("cmp");
  await db.campaigns.insertOne({
    _id: id,
    name: input.name,
    subject: input.subject,
    body: input.body,
    segment: input.segment,
    status: "draft",
    sent_count: 0,
    failed_count: 0,
    error: null,
    sent_at: null,
    created_at: new Date().toISOString(),
  } as any);
  return id;
}

export async function deleteCampaign(id: string): Promise<void> {
  const db = await getDb();
  await db.campaigns.deleteOne({ _id: id });
}

/** Recipient addresses for a campaign segment, deduplicated and capped. */
export async function campaignRecipients(segment: Campaign["segment"], cap = 200): Promise<string[]> {
  const db = await getDb();
  const users = await db.users.find({ role: "customer" }).limit(2000).toArray();
  const emails = new Set<string>();
  if (segment === "all_customers") {
    for (const user of users as any[]) emails.add(user.email);
  } else {
    const paid = await db.orders.aggregate<{ _id: string }>([
      { $match: { payment_status: "paid", user_id: { $ne: null } } },
      { $group: { _id: "$user_id" } },
    ]).toArray();
    const buyers = new Set((paid as any[]).map((row) => row._id));
    for (const user of users as any[]) {
      const bought = buyers.has(user._id);
      if ((segment === "buyers" && bought) || (segment === "non_buyers" && !bought)) emails.add(user.email);
    }
  }
  return [...emails].slice(0, cap);
}

/* --------------------------------------------------------- production batches */

export interface ProductionBatch {
  id: string;
  code: string;
  productId: string;
  variantId: string;
  quantity: number;
  pouredOn: string;
  cureUntil: string;
  status: "curing" | "ready" | "released";
  notes: string | null;
  releasedAt: string | null;
  createdAt: string;
}

function mapBatch(row: any): ProductionBatch {
  return {
    id: row._id,
    code: row.code,
    productId: row.product_id,
    variantId: row.variant_id,
    quantity: row.quantity,
    pouredOn: row.poured_on,
    cureUntil: row.cure_until,
    status: row.status,
    notes: row.notes,
    releasedAt: row.released_at,
    createdAt: row.created_at,
  };
}

export async function listBatches(): Promise<ProductionBatch[]> {
  const db = await getDb();
  const rows = await db.production_batches.find({}).sort({ created_at: -1 }).limit(200).toArray();
  return (rows as any[]).map(mapBatch);
}

export async function createBatch(input: {
  code: string;
  productId: string;
  variantId: string;
  quantity: number;
  pouredOn: string;
  cureDays: number;
  notes?: string | null;
}): Promise<string> {
  const db = await getDb();
  const id = randomId("bat");
  const poured = new Date(`${input.pouredOn}T00:00:00Z`);
  const cureUntil = new Date(poured.getTime() + Math.max(input.cureDays, 0) * 24 * 60 * 60 * 1000);
  await db.production_batches.insertOne({
    _id: id,
    code: input.code,
    product_id: input.productId,
    variant_id: input.variantId,
    quantity: input.quantity,
    poured_on: input.pouredOn,
    cure_until: cureUntil.toISOString().slice(0, 10),
    status: cureUntil.getTime() <= Date.now() ? "ready" : "curing",
    notes: input.notes ?? null,
    released_at: null,
    created_at: new Date().toISOString(),
  } as any);
  return id;
}

/**
 * Adds a finished batch to sellable stock. The variant is incremented and an
 * inventory movement is written, so the change shows up in the inventory ledger
 * exactly like an order reservation does.
 */
export async function releaseBatch(batchId: string, actor: { id: string; email: string }): Promise<void> {
  const db = await getDb();
  const batch = await db.production_batches.findOne({ _id: batchId });
  if (!batch) throw new Error("Batch not found.");
  const b = batch as any;
  if (b.status === "released") throw new Error("This batch is already in stock.");
  await db.product_variants.updateOne({ _id: b.variant_id }, { $inc: { stock: b.quantity } } as any);
  await insertInventoryMovement(db, {
    variantId: b.variant_id,
    delta: b.quantity,
    reason: "restock",
    actor: { type: "admin", id: actor.id },
    referenceType: "production_batch",
    referenceId: b._id,
    note: `Batch ${b.code} released to stock`,
  });
  await db.production_batches.updateOne(
    { _id: b._id },
    { $set: { status: "released", released_at: new Date().toISOString() } },
  );
}

export async function deleteBatch(batchId: string): Promise<void> {
  const db = await getDb();
  await db.production_batches.deleteOne({ _id: batchId });
}
