import type { Metadata } from "next";
import Link from "next/link";
import { CmsProse } from "@/components/site/cms-prose";
import { listCategories, listProducts } from "@/lib/services/catalog";
import { getPage } from "@/lib/services/content";
import { FREE_SHIPPING_THRESHOLD, formatMoney } from "@/lib/money";

export const metadata: Metadata = {
  title: "Products & services",
  description:
    "Ember & Wick products and services: hand-poured beeswax and soy candles, gifting, bulk and corporate orders, and wholesale enquiries.",
  alternates: { canonical: "/services" },
};

const SHIPPED_BODY = `We make two candle lines in our Bengaluru studio. Signature blends mix Indian beeswax with natural soy wax for a warm, even burn. Pure Beeswax is 100% beeswax with nothing added. Every candle uses an FSC-certified wooden wick and steam-distilled essential oils.

Each candle is poured by hand in small batches, cured for seven days and checked before it is packed in recycled kraft with a hand-stamped card. Prices include GST, and shipping is free above ${formatMoney(FREE_SHIPPING_THRESHOLD)}.`;

const SERVICES = [
  {
    title: "Retail candles",
    text: "Buy single candles or sets from the online collection. Every size, price and stock count is shown live on the product page.",
    href: "/shop",
    cta: "Shop the collection",
  },
  {
    title: "Gifting",
    text: "Every order ships gift-ready in recycled kraft with a hand-stamped card. Add a note at checkout and we write it by hand.",
    href: "/shop?category=gifting",
    cta: "Shop gifting",
  },
  {
    title: "Bulk & corporate orders",
    text: "Planning gifts for a team, a wedding or an event? Tell us the quantity and date and we will confirm what the studio can make.",
    href: "/contact",
    cta: "Ask for a quote",
  },
  {
    title: "Wholesale & stockists",
    text: "We work with a small number of cafes, hotels and stores. Write to us with your city and expected volume.",
    href: "/contact",
    cta: "Write to the studio",
  },
];

export default async function ServicesPage() {
  const [page, categories, featured] = await Promise.all([
    getPage("services"),
    listCategories().catch(() => []),
    listProducts({ sort: "featured", page: 1, perPage: 4 }).catch(() => ({ items: [] })),
  ]);
  const body = page?.body.trim() ? page.body : SHIPPED_BODY;

  return (
    <div className="shell max-w-5xl py-12 md:py-16">
      <p className="eyebrow">Products &amp; services</p>
      <h1 className="mt-3 text-4xl md:text-5xl">{page?.overridden && page.title ? page.title : "What we make, and how we work."}</h1>
      <CmsProse text={body} className="mt-5 max-w-3xl" />

      {categories.length > 0 ? (
        <section className="mt-12">
          <h2 className="text-2xl text-ivory md:text-3xl">Product lines</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((category) => (
              <Link
                key={category.id}
                href={`/shop?category=${encodeURIComponent(category.slug)}`}
                className="group border border-ivory/12 bg-ivory/[0.03] p-5 hover:border-ivory/30"
              >
                <p className="font-display text-xl text-ivory group-hover:text-clay">{category.name}</p>
                {category.description ? (
                  <p className="mt-2 text-sm leading-relaxed text-sand/70">{category.description}</p>
                ) : null}
                <p className="mt-4 text-[0.625rem] uppercase tracking-[0.16em] text-sand/50">
                  {category.productCount} {category.productCount === 1 ? "product" : "products"}
                </p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {featured.items.length > 0 ? (
        <section className="mt-12">
          <h2 className="text-2xl text-ivory md:text-3xl">Featured products</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featured.items.map((product) => (
              <Link
                key={product.id}
                href={`/products/${product.slug}`}
                className="group border border-ivory/12 bg-ivory/[0.03] p-4 hover:border-ivory/30"
              >
                <div className="aspect-4/5 overflow-hidden bg-[#171310]">
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.imageAlt ?? product.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                    />
                  ) : null}
                </div>
                <p className="mt-3 text-sm text-ivory">{product.name}</p>
                <p className="mt-1 text-xs text-sand/60">{formatMoney(product.price)}</p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-12">
        <h2 className="text-2xl text-ivory md:text-3xl">Services</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {SERVICES.map((service) => (
            <div key={service.title} className="border border-ivory/12 bg-ivory/[0.03] p-5">
              <h3 className="text-xl text-ivory">{service.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-sand/70">{service.text}</p>
              <Link
                href={service.href}
                className="mt-4 inline-block text-xs uppercase tracking-[0.16em] text-clay hover:underline"
              >
                {service.cta} →
              </Link>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-12 border-t border-ivory/12 pt-8">
        <Link href="/shop" className="bg-ivory px-6 py-3 text-sm text-ink hover:bg-sand">
          Browse all candles
        </Link>
      </div>
    </div>
  );
}
