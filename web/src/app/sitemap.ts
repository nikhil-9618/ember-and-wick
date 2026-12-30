import type { MetadataRoute } from "next";
import { listProducts } from "@/lib/services/catalog";
import { listBlogPosts, listJobs } from "@/lib/services/cms";
import { SITE_URL } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Always the public domain, never the deployment host: the sitemap must agree
  // with the canonical tags on the pages.
  const base = SITE_URL;
  const now = new Date();
  const staticPages = [
    "",
    "/experience",
    "/shop",
    "/services",
    "/about",
    "/blog",
    "/careers",
    "/partners",
    "/testimonials",
    "/contact",
    "/faq",
    "/privacy",
    "/terms",
    "/refund-policy",
  ].map((path) => ({
    url: `${base}${path}`,
    lastModified: now,
    changeFrequency: path === "" || path === "/shop" ? ("daily" as const) : ("monthly" as const),
    priority: path === "" ? 1 : 0.7,
  }));

  const extra: MetadataRoute.Sitemap = [];
  try {
    const products = await listProducts({ sort: "newest", page: 1, perPage: 48 });
    for (const product of products.items) {
      extra.push({
        url: `${base}/products/${product.slug}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  } catch {
    // Catalogue unavailable: keep the static pages.
  }
  try {
    const posts = await listBlogPosts(false);
    for (const post of posts) {
      extra.push({
        url: `${base}/blog/${post.slug}`,
        lastModified: new Date(post.updatedAt),
        changeFrequency: "monthly",
        priority: 0.6,
      });
    }
  } catch {
    // Blog unavailable: keep the rest.
  }
  try {
    const jobs = await listJobs(true);
    for (const job of jobs) {
      extra.push({
        url: `${base}/careers/${job.slug}`,
        lastModified: new Date(job.updatedAt),
        changeFrequency: "weekly",
        priority: 0.5,
      });
    }
  } catch {
    // Careers unavailable: keep the rest.
  }
  return [...staticPages, ...extra];
}
