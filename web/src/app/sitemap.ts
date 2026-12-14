import type { MetadataRoute } from "next";
import { listProducts } from "@/lib/services/catalog";
import { SITE_URL } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Always the public domain, never the deployment host: the sitemap must agree
  // with the canonical tags on the pages.
  const base = SITE_URL;
  const staticPages = ["", "/experience", "/shop", "/about", "/contact", "/faq", "/privacy", "/terms", "/refund-policy"].map(
    (path) => ({
      url: `${base}${path}`,
      lastModified: new Date(),
      changeFrequency: path === "" || path === "/shop" ? ("daily" as const) : ("monthly" as const),
      priority: path === "" ? 1 : 0.7,
    }),
  );

  try {
    const products = await listProducts({ sort: "newest", page: 1, perPage: 48 });
    return [
      ...staticPages,
      ...products.items.map((product) => ({
        url: `${base}/products/${product.slug}`,
        lastModified: new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.8,
      })),
    ];
  } catch {
    return staticPages;
  }
}
