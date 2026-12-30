import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Store } from "./db";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./test/mongo";
import {
  createBlogPost,
  createJob,
  createJobApplication,
  createMediaImage,
  createPartner,
  createTestimonial,
  deleteBlogPost,
  deleteMediaAsset,
  deletePartner,
  getAbout,
  getBlogPostBySlug,
  getMediaBinary,
  getJobById,
  listBlogPosts,
  listJobApplications,
  listJobs,
  listMedia,
  listPartners,
  listTestimonials,
  saveAbout,
  updateBlogPost,
  updateJobApplicationStatus,
  updatePartner,
} from "./services/cms";

/**
 * The website CMS: articles, careers, partners, testimonials, the About page
 * and the media library. Each test runs against a real MongoDB replica set.
 */

let store: Store;

beforeAll(async () => {
  store = await startTestDatabase();
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await clearTestDatabase(store);
});

describe("blog", () => {
  test("drafts stay hidden until published", async () => {
    const id = await createBlogPost({
      slug: "monsoon-candle-care",
      title: "Candle care in the monsoon",
      body: "Wick trimming matters more when the air is damp. Keep the wick at 3-4 mm before every burn and store the candle with its lid on.",
      status: "draft",
    });
    expect(await listBlogPosts(false)).toHaveLength(0);
    expect(await getBlogPostBySlug("monsoon-candle-care")).toBeNull();
    expect(await listBlogPosts(true)).toHaveLength(1);
    expect(await getBlogPostBySlug("monsoon-candle-care", true)).not.toBeNull();

    await updateBlogPost(id, {
      slug: "monsoon-candle-care",
      title: "Candle care in the monsoon",
      excerpt: "Keep the flame steady in damp weather.",
      body: "Wick trimming matters more when the air is damp. Keep the wick at 3-4 mm before every burn and store the candle with its lid on.",
      coverImageUrl: "/api/v1/media/med_example",
      author: "Meera Iyer",
      category: "Candle care",
      status: "published",
    });

    const live = await listBlogPosts(false);
    expect(live).toHaveLength(1);
    expect(live[0]?.excerpt).toBe("Keep the flame steady in damp weather.");
    expect(live[0]?.publishedAt).not.toBeNull();
    expect(live[0]?.coverImageUrl).toBe("/api/v1/media/med_example");
  });

  test("rejects a duplicate link and deletes a post", async () => {
    const first = await createBlogPost({ slug: "first-post", title: "First post", body: "x".repeat(40), status: "published" });
    await expect(createBlogPost({ slug: "first-post", title: "Second post", body: "y".repeat(40), status: "draft" })).rejects.toThrow(/already uses/);
    await deleteBlogPost(first);
    expect(await listBlogPosts(true)).toHaveLength(0);
  });
});

describe("careers", () => {
  test("lists open jobs, stores applications and tracks status", async () => {
    const openId = await createJob({
      slug: "studio-assistant",
      title: "Studio assistant",
      department: "Production",
      location: "Bengaluru, India",
      employmentType: "full_time",
      description: "Help with pouring, curing and packing candles in our Indiranagar studio.",
      status: "open",
    });
    await createJob({
      slug: "design-intern",
      title: "Design intern",
      location: "Remote",
      employmentType: "internship",
      description: "Work with the founder on labels, packaging and product photography.",
      status: "closed",
    });
    expect((await listJobs(true)).map((job) => job.slug)).toEqual(["studio-assistant"]);
    expect(await listJobs(false)).toHaveLength(2);
    expect(await getJobById(openId)).not.toBeNull();

    const applicationId = await createJobApplication({
      jobId: openId,
      jobTitle: "Studio assistant",
      name: "Anita Sharma",
      email: "anita@example.com",
      phone: "+91 98450 00000",
      portfolioUrl: null,
      coverLetter: "I have packed and shipped handmade products before and I live nearby.",
    });
    const applications = await listJobApplications({ jobId: openId });
    expect(applications).toHaveLength(1);
    expect(applications[0]?.status).toBe("new");

    await updateJobApplicationStatus(applicationId, "shortlisted");
    expect((await listJobApplications({ jobId: openId }))[0]?.status).toBe("shortlisted");
  });
});

describe("partners and testimonials", () => {
  test("only published entries appear on the public pages", async () => {
    await createPartner({ name: "Cafe Sienna", kind: "client", logoUrl: "/api/v1/media/med_logo", isPublished: true });
    const hiddenId = await createPartner({ name: "Draft Studio", kind: "partner", isPublished: false });
    expect((await listPartners(true)).map((item) => item.name)).toEqual(["Cafe Sienna"]);
    expect(await listPartners(false)).toHaveLength(2);

    await updatePartner(hiddenId, { name: "Draft Studio", kind: "alliance", isPublished: true });
    expect((await listPartners(true)).map((item) => item.name).sort()).toEqual(["Cafe Sienna", "Draft Studio"]);
    await deletePartner(hiddenId);
    expect(await listPartners(false)).toHaveLength(1);

    await createTestimonial({ authorName: "Riya Sen", quote: "The fig candle filled the whole room.", rating: 5, isPublished: true });
    await createTestimonial({ authorName: "Hidden Guest", quote: "This one stays hidden for now.", rating: 4, isPublished: false });
    const live = await listTestimonials(true);
    expect(live).toHaveLength(1);
    expect(live[0]?.authorName).toBe("Riya Sen");
  });
});

describe("about page", () => {
  test("returns defaults, then saved content", async () => {
    const defaults = await getAbout();
    expect(defaults.milestones.length).toBeGreaterThan(0);
    expect(defaults.mission.length).toBeGreaterThan(10);

    await saveAbout({
      ...defaults,
      headline: "Poured slowly in Bengaluru.",
      team: [{ name: "Asha Rao", role: "Founder", bio: "Chandler since 2021." }, { name: "  ", role: "x", bio: "y" }],
      milestones: [{ year: "2021", title: "First pour", detail: "One jug." }, { year: "", title: "", detail: "" }],
      achievements: ["Plastic-free packing", "  "],
    });
    const saved = await getAbout();
    expect(saved.headline).toBe("Poured slowly in Bengaluru.");
    expect(saved.team).toHaveLength(1);
    expect(saved.milestones).toHaveLength(1);
    expect(saved.achievements).toEqual(["Plastic-free packing"]);
  });
});

describe("media library", () => {
  test("stores an image and serves the same bytes back", async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const asset = await createMediaImage({ name: "banner.png", mimeType: "image/png", data: png, alt: "Banner" });
    expect(asset.url).toBe(`/api/v1/media/${asset.id}`);
    const binary = await getMediaBinary(asset.id);
    expect(binary?.mimeType).toBe("image/png");
    expect(binary?.data.equals(png)).toBe(true);
    expect((await listMedia()).some((item) => item.id === asset.id)).toBe(true);

    await deleteMediaAsset(asset.id);
    expect(await getMediaBinary(asset.id)).toBeNull();
  });
});
