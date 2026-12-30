import { randomId } from "../crypto";
import { getDb } from "../db";

/**
 * Website content the studio manages from the admin panel: the About page,
 * Insights (blog), Careers, Partners, Testimonials and the media library.
 *
 * Every public page reads these functions and every admin action writes them,
 * so an edit is live on the next request. Text is stored as plain text and is
 * never rendered as HTML.
 */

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

/* ------------------------------------------------------------------- about */

export interface AboutMilestone {
  year: string;
  title: string;
  detail: string;
}

export interface AboutTeamMember {
  name: string;
  role: string;
  bio: string;
}

export interface AboutContent {
  eyebrow: string;
  headline: string;
  intro: string;
  imageUrl: string;
  mission: string;
  vision: string;
  story: string;
  achievements: string[];
  milestones: AboutMilestone[];
  team: AboutTeamMember[];
}

export const ABOUT_DEFAULTS: AboutContent = {
  eyebrow: "Since 2021",
  headline: "A small studio, a slow craft.",
  intro:
    "Ember & Wick began with one pouring jug, a block of beeswax and a rented kitchen in Indiranagar. We wanted a candle that smelled like a room rather than a perfume counter, and that burned cleanly enough to sit on a dinner table.",
  imageUrl: "/images/atelier.jpg",
  mission:
    "To pour clean, honest candles in small batches, using natural wax, wooden wicks and essential oils, and to make every order feel handled by a person.",
  vision:
    "A home lit by clean wax and objects worth keeping. We want refillable vessels and refill culture to become the normal way to buy candles in India.",
  story:
    "Our Signature blends are a 70/30 mix of Indian beeswax and natural soy wax. The beeswax brings a warm honeyed base and a slower burn; the soy keeps the pour smooth and the scent even. Our Pure Beeswax line is exactly that, nothing else.\n\nWe use FSC-certified wooden wicks, which crackle quietly and need trimming to 3-4 mm before each burn. Scents come from steam-distilled essential oils, blended at 6-8% load. No paraffin, no phthalates, no synthetic musk.\n\nWax is melted in 12 kg batches and poured by hand at 62°C. Every candle cures for seven days before it is wicked, labelled and boxed. That week matters: it lets the fragrance bind to the wax so the first burn smells the way the twentieth does.\n\nVessels are amber or ivory glass, chosen so they can be washed and reused as brush pots or spice jars. Shipping boxes are recycled kraft with paper tape, with no bubble wrap and no plastic film.",
  achievements: [
    "Hand-poured more than 12,000 candles from our Bengaluru studio.",
    "Plastic-free packaging since 2022.",
    "Every candle cured for seven days before dispatch.",
    "Refill programme for amber and ivory vessels in pilot.",
  ],
  milestones: [
    { year: "2021", title: "First pour", detail: "One pouring jug and a block of beeswax in a rented Indiranagar kitchen." },
    { year: "2022", title: "Plastic-free packing", detail: "Moved every order to recycled kraft, paper tape and a hand-stamped card." },
    { year: "2024", title: "The Signature line", detail: "Launched our 70/30 beeswax and soy blends with wooden wicks." },
    { year: "2026", title: "Online studio", detail: "Opened our own store with hand-poured dispatch across India." },
  ],
  team: [
    { name: "Meera Iyer", role: "Founder and head chandler", bio: "Trained in aromatherapy and obsessed with an even melt pool." },
    { name: "Arjun Rao", role: "Studio lead", bio: "Runs the pouring bench, the cure room and every quality check." },
    { name: "Sana Khan", role: "Customer care", bio: "Answers every message and packs the gift notes by hand." },
    { name: "Dev Patel", role: "Dispatch", bio: "Matches every parcel to its route and tracking number." },
  ],
};

export async function getAbout(): Promise<AboutContent> {
  const saved = await readJsonSetting<AboutContent>("about_content", ABOUT_DEFAULTS);
  return {
    ...ABOUT_DEFAULTS,
    ...saved,
    achievements: Array.isArray(saved.achievements) ? saved.achievements : ABOUT_DEFAULTS.achievements,
    milestones: Array.isArray(saved.milestones) ? saved.milestones : ABOUT_DEFAULTS.milestones,
    team: Array.isArray(saved.team) ? saved.team : ABOUT_DEFAULTS.team,
  };
}

export async function saveAbout(input: AboutContent): Promise<void> {
  await writeJsonSetting("about_content", {
    ...input,
    achievements: input.achievements.map((line) => line.trim()).filter(Boolean).slice(0, 12),
    milestones: input.milestones
      .map((item) => ({ year: item.year.trim(), title: item.title.trim(), detail: item.detail.trim() }))
      .filter((item) => item.year || item.title)
      .slice(0, 12),
    team: input.team
      .map((item) => ({ name: item.name.trim(), role: item.role.trim(), bio: item.bio.trim() }))
      .filter((item) => item.name)
      .slice(0, 16),
  });
}

/* -------------------------------------------------------------------- blog */

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  coverImageUrl: string | null;
  author: string;
  category: string | null;
  status: "draft" | "published";
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function mapBlogPost(row: any): BlogPost {
  return {
    id: row._id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt ?? "",
    body: row.body,
    coverImageUrl: row.cover_image_url ?? null,
    author: row.author ?? "Ember & Wick",
    category: row.category ?? null,
    status: row.status,
    publishedAt: row.published_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** `/blog` lists all published posts by date, newest first. */
export async function listBlogPosts(includeDrafts = false): Promise<BlogPost[]> {
  const db = await getDb();
  const query = includeDrafts ? {} : ({ status: "published" } as any);
  const rows = await db.blog_posts.find(query).sort({ published_at: -1, created_at: -1 }).limit(200).toArray();
  return (rows as any[]).map(mapBlogPost);
}

export async function getBlogPostBySlug(slug: string, includeDrafts = false): Promise<BlogPost | null> {
  const db = await getDb();
  const row = await db.blog_posts.findOne(includeDrafts ? { slug } : ({ slug, status: "published" } as any));
  return row ? mapBlogPost(row) : null;
}

export async function getBlogPostById(id: string): Promise<BlogPost | null> {
  const db = await getDb();
  const row = await db.blog_posts.findOne({ _id: id });
  return row ? mapBlogPost(row) : null;
}

export interface BlogPostInput {
  slug: string;
  title: string;
  excerpt?: string | null;
  body: string;
  coverImageUrl?: string | null;
  author?: string | null;
  category?: string | null;
  status: "draft" | "published";
}

async function assertPostSlugFree(slug: string, exceptId?: string): Promise<void> {
  const db = await getDb();
  const existing = await db.blog_posts.findOne({ slug });
  if (existing && (existing as any)._id !== exceptId) throw new Error("Another post already uses that link.");
}

export async function createBlogPost(input: BlogPostInput): Promise<string> {
  await assertPostSlugFree(input.slug);
  const db = await getDb();
  const id = randomId("post");
  const now = new Date().toISOString();
  await db.blog_posts.insertOne({
    _id: id,
    slug: input.slug,
    title: input.title,
    excerpt: input.excerpt ?? "",
    body: input.body,
    cover_image_url: input.coverImageUrl ?? null,
    author: input.author || "Ember & Wick",
    category: input.category ?? null,
    status: input.status,
    published_at: input.status === "published" ? now : null,
    created_at: now,
    updated_at: now,
  } as any);
  return id;
}

export async function updateBlogPost(id: string, input: BlogPostInput): Promise<void> {
  await assertPostSlugFree(input.slug, id);
  const db = await getDb();
  const current = await db.blog_posts.findOne({ _id: id });
  if (!current) throw new Error("That post no longer exists.");
  const now = new Date().toISOString();
  const wasPublished = (current as any).published_at;
  await db.blog_posts.updateOne(
    { _id: id },
    {
      $set: {
        slug: input.slug,
        title: input.title,
        excerpt: input.excerpt ?? "",
        body: input.body,
        cover_image_url: input.coverImageUrl ?? null,
        author: input.author || "Ember & Wick",
        category: input.category ?? null,
        status: input.status,
        published_at: input.status === "published" ? (wasPublished ?? now) : null,
        updated_at: now,
      },
    },
  );
}

export async function deleteBlogPost(id: string): Promise<void> {
  const db = await getDb();
  await db.blog_posts.deleteOne({ _id: id });
}

/* ------------------------------------------------------------------- jobs */

export type EmploymentType = "full_time" | "part_time" | "internship" | "contract";

export const EMPLOYMENT_LABELS: Record<EmploymentType, string> = {
  full_time: "Full time",
  part_time: "Part time",
  internship: "Internship",
  contract: "Contract",
};

export interface JobOpening {
  id: string;
  slug: string;
  title: string;
  department: string | null;
  location: string;
  employmentType: EmploymentType;
  description: string;
  responsibilities: string | null;
  requirements: string | null;
  status: "open" | "closed";
  createdAt: string;
  updatedAt: string;
}

function mapJob(row: any): JobOpening {
  return {
    id: row._id,
    slug: row.slug,
    title: row.title,
    department: row.department ?? null,
    location: row.location,
    employmentType: row.employment_type,
    description: row.description,
    responsibilities: row.responsibilities ?? null,
    requirements: row.requirements ?? null,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listJobs(openOnly = false): Promise<JobOpening[]> {
  const db = await getDb();
  const query = openOnly ? ({ status: "open" } as any) : {};
  const rows = await db.job_openings.find(query).sort({ created_at: -1 }).limit(100).toArray();
  return (rows as any[]).map(mapJob);
}

export async function getJobBySlug(slug: string, openOnly = false): Promise<JobOpening | null> {
  const db = await getDb();
  const row = await db.job_openings.findOne(openOnly ? ({ slug, status: "open" } as any) : { slug });
  return row ? mapJob(row) : null;
}

export async function getJobById(id: string): Promise<JobOpening | null> {
  const db = await getDb();
  const row = await db.job_openings.findOne({ _id: id });
  return row ? mapJob(row) : null;
}

export interface JobOpeningInput {
  slug: string;
  title: string;
  department?: string | null;
  location: string;
  employmentType: EmploymentType;
  description: string;
  responsibilities?: string | null;
  requirements?: string | null;
  status: "open" | "closed";
}

async function assertJobSlugFree(slug: string, exceptId?: string): Promise<void> {
  const db = await getDb();
  const existing = await db.job_openings.findOne({ slug });
  if (existing && (existing as any)._id !== exceptId) throw new Error("Another opening already uses that link.");
}

export async function createJob(input: JobOpeningInput): Promise<string> {
  await assertJobSlugFree(input.slug);
  const db = await getDb();
  const id = randomId("job");
  const now = new Date().toISOString();
  await db.job_openings.insertOne({
    _id: id,
    slug: input.slug,
    title: input.title,
    department: input.department ?? null,
    location: input.location,
    employment_type: input.employmentType,
    description: input.description,
    responsibilities: input.responsibilities ?? null,
    requirements: input.requirements ?? null,
    status: input.status,
    created_at: now,
    updated_at: now,
  } as any);
  return id;
}

export async function updateJob(id: string, input: JobOpeningInput): Promise<void> {
  await assertJobSlugFree(input.slug, id);
  const db = await getDb();
  await db.job_openings.updateOne(
    { _id: id },
    {
      $set: {
        slug: input.slug,
        title: input.title,
        department: input.department ?? null,
        location: input.location,
        employment_type: input.employmentType,
        description: input.description,
        responsibilities: input.responsibilities ?? null,
        requirements: input.requirements ?? null,
        status: input.status,
        updated_at: new Date().toISOString(),
      },
    },
  );
}

export async function deleteJob(id: string): Promise<void> {
  const db = await getDb();
  await db.job_openings.deleteOne({ _id: id });
}

/* ------------------------------------------------------------ applications */

export type ApplicationStatus = "new" | "reviewed" | "shortlisted" | "rejected";

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  new: "New",
  reviewed: "Reviewed",
  shortlisted: "Shortlisted",
  rejected: "Not moving forward",
};

export interface JobApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  name: string;
  email: string;
  phone: string;
  portfolioUrl: string | null;
  coverLetter: string;
  status: ApplicationStatus;
  createdAt: string;
}

function mapApplication(row: any): JobApplication {
  return {
    id: row._id,
    jobId: row.job_id,
    jobTitle: row.job_title,
    name: row.name,
    email: row.email,
    phone: row.phone,
    portfolioUrl: row.portfolio_url ?? null,
    coverLetter: row.cover_letter,
    status: row.status,
    createdAt: row.created_at,
  };
}

export async function createJobApplication(input: {
  jobId: string;
  jobTitle: string;
  name: string;
  email: string;
  phone: string;
  portfolioUrl?: string | null;
  coverLetter: string;
}): Promise<string> {
  const db = await getDb();
  const id = randomId("app");
  const now = new Date().toISOString();
  await db.job_applications.insertOne({
    _id: id,
    job_id: input.jobId,
    job_title: input.jobTitle,
    name: input.name,
    email: input.email,
    phone: input.phone,
    portfolio_url: input.portfolioUrl ?? null,
    cover_letter: input.coverLetter,
    status: "new",
    created_at: now,
    updated_at: now,
  } as any);
  return id;
}

export async function listJobApplications(filter: { jobId?: string; status?: ApplicationStatus } = {}): Promise<JobApplication[]> {
  const db = await getDb();
  const query: Record<string, unknown> = {};
  if (filter.jobId) query.job_id = filter.jobId;
  if (filter.status) query.status = filter.status;
  const rows = await db.job_applications.find(query as any).sort({ created_at: -1 }).limit(300).toArray();
  return (rows as any[]).map(mapApplication);
}

export async function updateJobApplicationStatus(id: string, status: ApplicationStatus): Promise<void> {
  const db = await getDb();
  await db.job_applications.updateOne(
    { _id: id },
    { $set: { status, updated_at: new Date().toISOString() } },
  );
}

/* ---------------------------------------------------------------- partners */

export type PartnerKind = "client" | "partner" | "alliance";

export const PARTNER_KIND_LABELS: Record<PartnerKind, string> = {
  client: "Client",
  partner: "Business partner",
  alliance: "Strategic alliance",
};

export interface Partner {
  id: string;
  name: string;
  kind: PartnerKind;
  logoUrl: string | null;
  websiteUrl: string | null;
  description: string | null;
  position: number;
  isPublished: boolean;
  createdAt: string;
}

function mapPartner(row: any): Partner {
  return {
    id: row._id,
    name: row.name,
    kind: row.kind,
    logoUrl: row.logo_url ?? null,
    websiteUrl: row.website_url ?? null,
    description: row.description ?? null,
    position: row.position ?? 0,
    isPublished: row.is_published === 1,
    createdAt: row.created_at,
  };
}

export async function listPartners(publishedOnly = false): Promise<Partner[]> {
  const db = await getDb();
  const query = publishedOnly ? ({ is_published: 1 } as any) : {};
  const rows = await db.partners.find(query).sort({ position: 1, created_at: 1 }).limit(200).toArray();
  return (rows as any[]).map(mapPartner);
}

export async function createPartner(input: {
  name: string;
  kind: PartnerKind;
  logoUrl?: string | null;
  websiteUrl?: string | null;
  description?: string | null;
  position?: number;
  isPublished?: boolean;
}): Promise<string> {
  const db = await getDb();
  const id = randomId("prt");
  const now = new Date().toISOString();
  await db.partners.insertOne({
    _id: id,
    name: input.name,
    kind: input.kind,
    logo_url: input.logoUrl ?? null,
    website_url: input.websiteUrl ?? null,
    description: input.description ?? null,
    position: input.position ?? 0,
    is_published: input.isPublished === false ? 0 : 1,
    created_at: now,
    updated_at: now,
  } as any);
  return id;
}

export async function updatePartner(
  id: string,
  input: {
    name: string;
    kind: PartnerKind;
    logoUrl?: string | null;
    websiteUrl?: string | null;
    description?: string | null;
    position?: number;
    isPublished?: boolean;
  },
): Promise<void> {
  const db = await getDb();
  await db.partners.updateOne(
    { _id: id },
    {
      $set: {
        name: input.name,
        kind: input.kind,
        logo_url: input.logoUrl ?? null,
        website_url: input.websiteUrl ?? null,
        description: input.description ?? null,
        position: input.position ?? 0,
        is_published: input.isPublished ? 1 : 0,
        updated_at: new Date().toISOString(),
      },
    },
  );
}

export async function deletePartner(id: string): Promise<void> {
  const db = await getDb();
  await db.partners.deleteOne({ _id: id });
}

/* ------------------------------------------------------------ testimonials */

export interface Testimonial {
  id: string;
  authorName: string;
  authorRole: string | null;
  company: string | null;
  quote: string;
  rating: number;
  avatarUrl: string | null;
  position: number;
  isPublished: boolean;
  createdAt: string;
}

function mapTestimonial(row: any): Testimonial {
  return {
    id: row._id,
    authorName: row.author_name,
    authorRole: row.author_role ?? null,
    company: row.company ?? null,
    quote: row.quote,
    rating: row.rating ?? 5,
    avatarUrl: row.avatar_url ?? null,
    position: row.position ?? 0,
    isPublished: row.is_published === 1,
    createdAt: row.created_at,
  };
}

export async function listTestimonials(publishedOnly = false): Promise<Testimonial[]> {
  const db = await getDb();
  const query = publishedOnly ? ({ is_published: 1 } as any) : {};
  const rows = await db.testimonials.find(query).sort({ position: 1, created_at: 1 }).limit(200).toArray();
  return (rows as any[]).map(mapTestimonial);
}

export async function createTestimonial(input: {
  authorName: string;
  authorRole?: string | null;
  company?: string | null;
  quote: string;
  rating: number;
  avatarUrl?: string | null;
  position?: number;
  isPublished?: boolean;
}): Promise<string> {
  const db = await getDb();
  const id = randomId("tst");
  const now = new Date().toISOString();
  await db.testimonials.insertOne({
    _id: id,
    author_name: input.authorName,
    author_role: input.authorRole ?? null,
    company: input.company ?? null,
    quote: input.quote,
    rating: input.rating,
    avatar_url: input.avatarUrl ?? null,
    position: input.position ?? 0,
    is_published: input.isPublished === false ? 0 : 1,
    created_at: now,
    updated_at: now,
  } as any);
  return id;
}

export async function updateTestimonial(
  id: string,
  input: {
    authorName: string;
    authorRole?: string | null;
    company?: string | null;
    quote: string;
    rating: number;
    avatarUrl?: string | null;
    position?: number;
    isPublished?: boolean;
  },
): Promise<void> {
  const db = await getDb();
  await db.testimonials.updateOne(
    { _id: id },
    {
      $set: {
        author_name: input.authorName,
        author_role: input.authorRole ?? null,
        company: input.company ?? null,
        quote: input.quote,
        rating: input.rating,
        avatar_url: input.avatarUrl ?? null,
        position: input.position ?? 0,
        is_published: input.isPublished ? 1 : 0,
        updated_at: new Date().toISOString(),
      },
    },
  );
}

export async function deleteTestimonial(id: string): Promise<void> {
  const db = await getDb();
  await db.testimonials.deleteOne({ _id: id });
}

/** Published product reviews across the catalogue, for the public reviews page. */
export async function listAllPublishedReviews(limit = 24): Promise<
  { id: string; rating: number; title: string | null; body: string; author: string; productName: string; productSlug: string | null; createdAt: string }[]
> {
  const db = await getDb();
  const rows = await db.reviews.find({ status: "published" } as any).sort({ created_at: -1 }).limit(limit).toArray();
  const reviews = rows as any[];
  if (reviews.length === 0) return [];
  const productIds = [...new Set(reviews.map((row) => row.product_id))];
  const userIds = [...new Set(reviews.map((row) => row.user_id))];
  const [products, users] = await Promise.all([
    db.products.find({ _id: { $in: productIds } } as any).toArray(),
    db.users.find({ _id: { $in: userIds } } as any).toArray(),
  ]);
  const productMap = new Map((products as any[]).map((row) => [row._id, row]));
  const userMap = new Map((users as any[]).map((row) => [row._id, row]));
  return reviews.map((row) => ({
    id: row._id,
    rating: row.rating,
    title: row.title ?? null,
    body: row.body,
    author: (userMap.get(row.user_id)?.name ?? "Customer").split(" ")[0]!,
    productName: productMap.get(row.product_id)?.name ?? "Candle",
    productSlug: productMap.get(row.product_id)?.slug ?? null,
    createdAt: row.created_at,
  }));
}

/* ------------------------------------------------------------ media library */

export interface MediaAsset {
  id: string;
  name: string;
  kind: "image" | "video";
  mimeType: string | null;
  url: string | null;
  alt: string | null;
  sizeBytes: number;
  createdAt: string;
}

function mapMedia(row: any): MediaAsset {
  return {
    id: row._id,
    name: row.name,
    kind: row.kind,
    mimeType: row.mime_type ?? null,
    url: row.url ?? null,
    alt: row.alt ?? null,
    sizeBytes: row.size_bytes ?? 0,
    createdAt: row.created_at,
  };
}

export async function listMedia(limit = 100): Promise<MediaAsset[]> {
  const db = await getDb();
  const rows = await db.media_assets
    .find({}, { projection: { data: 0 } } as any)
    .sort({ created_at: -1 })
    .limit(limit)
    .toArray();
  return (rows as any[]).map(mapMedia);
}

export async function createMediaImage(input: {
  name: string;
  mimeType: string;
  data: Buffer;
  alt?: string | null;
  createdBy?: string | null;
}): Promise<MediaAsset> {
  const db = await getDb();
  const id = randomId("med");
  const now = new Date().toISOString();
  const safeName = input.name.replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 120) || "image";
  await db.media_assets.insertOne({
    _id: id,
    name: safeName,
    kind: "image",
    mime_type: input.mimeType,
    url: `/api/v1/media/${id}`,
    data: input.data,
    alt: input.alt ?? null,
    size_bytes: input.data.length,
    created_by: input.createdBy ?? null,
    created_at: now,
  } as any);
  return {
    id,
    name: safeName,
    kind: "image",
    mimeType: input.mimeType,
    url: `/api/v1/media/${id}`,
    alt: input.alt ?? null,
    sizeBytes: input.data.length,
    createdAt: now,
  };
}

export async function createMediaLink(input: {
  name: string;
  url: string;
  kind: "video";
  alt?: string | null;
  createdBy?: string | null;
}): Promise<MediaAsset> {
  const db = await getDb();
  const id = randomId("med");
  const now = new Date().toISOString();
  const name = input.name.trim().slice(0, 120);
  await db.media_assets.insertOne({
    _id: id,
    name,
    kind: input.kind,
    mime_type: null,
    url: input.url,
    data: null,
    alt: input.alt ?? null,
    size_bytes: 0,
    created_by: input.createdBy ?? null,
    created_at: now,
  } as any);
  return {
    id,
    name,
    kind: input.kind,
    mimeType: null,
    url: input.url,
    alt: input.alt ?? null,
    sizeBytes: 0,
    createdAt: now,
  };
}

/** MongoDB returns binary fields as BSON Binary; accept Buffer, Uint8Array or Binary. */
function toBuffer(value: unknown): Buffer | null {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  const maybe = value as { buffer?: Uint8Array } | null;
  if (maybe && typeof maybe === "object" && maybe.buffer) return Buffer.from(maybe.buffer);
  return null;
}

export async function getMediaBinary(
  id: string,
): Promise<{ mimeType: string; data: Buffer; name: string } | null> {
  const db = await getDb();
  const row = await db.media_assets.findOne({ _id: id });
  if (!row) return null;
  const r = row as any;
  if (r.kind !== "image" && r.kind !== "video") return null;
  const data = toBuffer(r.data);
  if (!data) return null;
  return { mimeType: r.mime_type ?? "application/octet-stream", data, name: r.name };
}

export async function deleteMediaAsset(id: string): Promise<void> {
  const db = await getDb();
  await db.media_assets.deleteOne({ _id: id });
}
