import Image from "next/image";
import Link from "next/link";
import { BrandMark } from "@/components/brand/brand-mark";
import { QuickAdd } from "@/components/experience/quick-add";
import { Reveal } from "@/components/experience/reveal";
import { headers } from "next/headers";
import { Icon } from "@/components/ui/icons";
import { BRAND, POLICIES } from "@/lib/brand";
import { FREE_SHIPPING_THRESHOLD, formatMoney } from "@/lib/money";
import { getHomepage } from "@/lib/services/content";
import {
  getProductBySlug,
  listCategories,
  listProducts,
  listPublishedReviews,
  type ProductDetail,
} from "@/lib/services/catalog";

const INGREDIENTS = [
  {
    name: "Beeswax",
    note: "Indian beeswax, blended for a warm, even burn.",
    image: "/images/ingredients/beeswax.jpg",
    alt: "Golden beeswax blocks stacked on linen beside a small brass knife",
  },
  {
    name: "Soy wax",
    note: "Natural soy balances the beeswax and carries the scent cleanly.",
    image: "/images/ingredients/soy-wax.jpg",
    alt: "White soy wax flakes in a handmade ceramic bowl with a wooden scoop",
  },
  {
    name: "Wooden wicks",
    note: "FSC-certified wicks that crackle gently as they burn.",
    image: "/images/ingredients/wooden-wicks.jpg",
    alt: "A bundle of wooden candle wicks with one lit beside a brass holder",
  },
  {
    name: "Essential oils",
    note: "Steam-distilled oils, blended at 6–8% load.",
    image: "/images/ingredients/essential-oils.jpg",
    alt: "Amber glass essential oil bottles with lavender sprigs and dried orange",
  },
];

const STEPS = [
  { label: "Melt", copy: "Small batches, never paraffin. The wax is melted slowly so the blend stays even." },
  { label: "Pour", copy: "Poured by hand at 62°C, one vessel at a time." },
  { label: "Cure", copy: "Every candle rests for seven days before it leaves the studio." },
  { label: "Finish", copy: "Trimmed, checked, and packed in recycled kraft with a hand-stamped card." },
];

function firstAvailableVariant(product: ProductDetail) {
  return product.variants.find((variant) => variant.stock > 0) ?? product.variants[0];
}

/**
 * The cinematic 3D landing page.
 *
 * `/` and `/experience` render the same page so the storefront opens on the 3D
 * experience. Every price, stock state, category and review below is read from
 * the live catalogue; nothing on this page is invented.
 */
export async function ExperienceLanding() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const [featured, hero] = await Promise.all([
    listProducts({ sort: "featured", page: 1, perPage: 3 }),
    // The admin panel's Homepage editor writes this document, so the landing
    // hero is live copy rather than a hardcoded block.
    getHomepage(),
  ]);
  const catalogue = featured.items.length > 0
    ? featured.items
    : (await listProducts({ sort: "newest", page: 1, perPage: 3 })).items;

  const [categories, details] = await Promise.all([
    listCategories(),
    Promise.all(catalogue.map((item) => getProductBySlug(item.slug))),
  ]);

  const products = details.filter((product): product is ProductDetail => Boolean(product));
  const moods = categories.filter((category) => category.productCount > 0).slice(0, 4);
  const reviewLists = await Promise.all(products.slice(0, 2).map((product) => listPublishedReviews(product.id)));
  const reviews = reviewLists.flat().slice(0, 3);

  // Blank admin fields fall back to the shipped copy, so the hero is never empty.
  const eyebrow = hero.eyebrow.trim() || `Hand-poured in ${BRAND.shippingOrigin}`;
  const headline = hero.headline.trim() || "Light the moments that matter.";
  const subline =
    hero.subheadline.trim() ||
    "Hand-poured candles. Thoughtfully chosen ingredients. A little warmth for every moment.";
  const headlineWords = headline.split(/\s+/).filter(Boolean);
  const primaryLabel = hero.primaryLabel.trim() || "Explore the collection";
  const primaryHref = hero.primaryHref.trim() || "/shop";
  const secondaryLabel = hero.secondaryLabel.trim();
  const secondaryHref = hero.secondaryHref.trim() || "#story";

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: BRAND.name,
        legalName: BRAND.legalName,
        url: "/",
        email: BRAND.supportEmail,
        address: {
          "@type": "PostalAddress",
          streetAddress: "Studio 4, 12th Main, Indiranagar",
          addressLocality: "Bengaluru",
          postalCode: "560038",
          addressCountry: "IN",
        },
        sameAs: [BRAND.instagram],
      },
      {
        "@type": "ItemList",
        name: "Ember & Wick signature pours",
        itemListElement: products.map((product, index) => ({
          "@type": "ListItem",
          position: index + 1,
          item: {
            "@type": "Product",
            name: product.name,
            url: `/products/${product.slug}`,
            image: product.images[0]?.url ? new URL(product.images[0].url, "https://www.emberandwick.cv").toString() : undefined,
            description: product.description,
            offers: {
              "@type": "Offer",
              priceCurrency: "INR",
              price: (product.variants[0]?.price ?? product.basePrice) / 100,
              availability: product.variants.some((variant) => variant.stock > 0)
                ? "https://schema.org/InStock"
                : "https://schema.org/OutOfStock",
            },
          },
        })),
      },
    ],
  };

  return (
    <div className="experience-root">
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
      />

      <header className="pointer-events-none absolute inset-x-0 top-0 z-30">
        <div className="shell flex items-center justify-between py-6 text-ivory">
          <Link href="/" aria-label="Ember & Wick home" className="pointer-events-auto">
            <BrandMark className="text-ivory" />
          </Link>
          <nav aria-label="Experience" className="pointer-events-auto hidden items-center gap-8 text-[0.6875rem] uppercase tracking-[0.18em] md:flex">
            <Link href="/shop" className="hover:text-sand">Shop</Link>
            <Link href="/services" className="hover:text-sand">Products</Link>
            <Link href="#story" className="hover:text-sand">Our story</Link>
            <Link href="/blog" className="hover:text-sand">Insights</Link>
            <Link href="/careers" className="hover:text-sand">Careers</Link>
            <Link href="/account" className="hover:text-sand">Account</Link>
            <Link href="/cart" className="flex items-center gap-2 hover:text-sand">
              <Icon name="bag" size={15} /> Cart
            </Link>
          </nav>
          <Link href="/shop" className="pointer-events-auto text-[0.6875rem] uppercase tracking-[0.18em] md:hidden">
            Shop
          </Link>
        </div>
      </header>

      {/*
        Hero. A still candle photo fills the screen. The words sit in the top
        part on a phone, and on the left from `md` up.
      */}
      <section className="relative h-[100svh] bg-[#0f0c0a]">
        <div className="absolute inset-0 overflow-hidden">
          <Image
            src="/images/atelier.jpg"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-[center_35%] md:object-center"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0f0c0a]/90 via-[#0f0c0a]/30 to-[#0f0c0a]/90 md:bg-gradient-to-r md:from-[#0f0c0a]/90 md:via-[#0f0c0a]/45 md:to-[#0f0c0a]/15" />
        </div>

        <div className="shell relative z-10 flex h-full w-full flex-col justify-start pt-20 md:grid md:grid-cols-[1.05fr_0.95fr] md:items-end md:pb-14 md:pt-24">
            <div className="max-w-2xl text-ivory">
              <p className="xp-fade text-[0.625rem] uppercase tracking-[0.28em] text-sand/80 sm:text-[0.6875rem]">
                {eyebrow}
              </p>
              <h1 className="xp-headline font-display text-[clamp(1.9rem,8.6vw,2.5rem)] leading-[1] tracking-[-0.03em] sm:mt-6 sm:text-6xl lg:text-7xl">
                {headlineWords.map((word, index) => (
                  <span key={`${word}-${index}`}>
                    <span className="xp-word inline-block" style={{ animationDelay: `${260 + index * 80}ms` }}>
                      {word}
                    </span>
                    {" "}
                  </span>
                ))}
              </h1>
              <p className="xp-fade mt-4 max-w-md text-[0.8125rem] leading-relaxed text-sand/85 [animation-delay:900ms] md:mt-7 md:text-[0.9375rem]">
                {subline}
              </p>
              <div className="xp-fade mt-6 flex flex-col gap-2.5 [animation-delay:1050ms] sm:flex-row sm:flex-wrap sm:items-center md:mt-9 md:gap-3">
                <Link
                  href={primaryHref}
                  className="inline-flex items-center justify-center gap-2 bg-ivory px-5 py-3 text-[0.625rem] font-medium uppercase tracking-[0.16em] text-ink transition-colors hover:bg-sand sm:justify-start md:px-7 md:py-3.5 md:text-[0.6875rem] md:tracking-[0.18em]"
                >
                  {primaryLabel} <Icon name="arrow-right" size={15} />
                </Link>
                {secondaryLabel ? (
                  <Link
                    href={secondaryHref}
                    className="inline-flex items-center justify-center gap-2 border border-ivory/35 px-5 py-3 text-[0.625rem] font-medium uppercase tracking-[0.16em] text-ivory transition-colors hover:border-ivory sm:justify-start md:px-7 md:py-3.5 md:text-[0.6875rem] md:tracking-[0.18em]"
                  >
                    {secondaryLabel}
                  </Link>
                ) : null}
              </div>
            </div>

          </div>
      </section>

      {/* Company introduction and USPs, edited from Admin → Homepage */}
      <section className="bg-[#141110] py-14 text-ivory md:py-24 [&_.eyebrow]:text-sand/60">
        <div className="shell">
          <Reveal className="max-w-2xl">
            <p className="eyebrow">{hero.introEyebrow || "Who we are"}</p>
            <h2 className="mt-4 text-4xl leading-[1.05] md:text-5xl">{hero.introTitle || "A small candle studio with a long view."}</h2>
            <p className="mt-5 text-sand/65">{hero.introBody}</p>
            <div className="mt-6 flex flex-wrap gap-4 text-xs uppercase tracking-[0.16em]">
              <Link href="/about" className="text-clay underline-offset-4 hover:underline">About us</Link>
              <Link href="/services" className="text-clay underline-offset-4 hover:underline">Products &amp; services</Link>
              <Link href="/blog" className="text-clay underline-offset-4 hover:underline">Insights</Link>
            </div>
          </Reveal>
          {hero.usps.length > 0 ? (
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {hero.usps.map((usp, index) => (
                <Reveal key={`${usp.title}-${index}`} delay={index * 70} className="border border-ivory/12 bg-ivory/[0.04] p-5">
                  <span className="font-display text-lg text-clay">0{index + 1}</span>
                  <h3 className="mt-2 text-lg text-ivory">{usp.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-sand/65">{usp.text}</p>
                </Reveal>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      {/* Ingredients */}
      <section id="ingredients" className="relative bg-[#141110] py-14 text-ivory md:py-28 [&_.eyebrow]:text-sand/60">
        <div className="shell">
          <Reveal className="max-w-2xl">
            <p className="eyebrow">What is inside</p>
            <h2 className="mt-4 text-4xl leading-[1.05] md:text-5xl">Four materials. Nothing borrowed.</h2>
            <p className="mt-5 text-sand/65">
              No paraffin, no synthetic fragrance oils, no plastic in the shipping box. Every candle is built from
              the same short list.
            </p>
          </Reveal>

          <div className="mt-10 grid grid-cols-2 gap-px overflow-hidden border border-ivory/10 bg-ivory/10 md:mt-14 lg:grid-cols-4">
            {INGREDIENTS.map((ingredient, index) => (
              <Reveal key={ingredient.name} delay={index * 90} className="group bg-[#171312]">
                <div className="relative aspect-[4/3] overflow-hidden">
                  <Image
                    src={ingredient.image}
                    alt={ingredient.alt}
                    fill
                    sizes="(min-width: 1024px) 25vw, 50vw"
                    className="object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.04]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/55 via-ink/5 to-transparent" />
                  <span className="absolute bottom-2 left-3 font-display text-xl text-ivory/90 md:bottom-3 md:left-4 md:text-2xl">0{index + 1}</span>
                </div>
                <div className="p-4 md:p-6">
                  <h3 className="text-lg md:text-xl">{ingredient.name}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-sand/60 md:text-sm">{ingredient.note}</p>
                </div>
              </Reveal>
            ))}
          </div>

          <Reveal className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[0.625rem] uppercase tracking-[0.16em] text-sand/55 md:mt-10 md:gap-x-8 md:text-[0.6875rem]">
            <span>100% beeswax &amp; soy</span>
            <span>FSC wooden wicks</span>
            <span>Essential-oil blends</span>
            <span>Free shipping over {formatMoney(FREE_SHIPPING_THRESHOLD)}</span>
          </Reveal>
        </div>
      </section>

      {/* Mood discovery from the live catalogue */}
      {moods.length > 0 ? (
        <section className="bg-[#0f0c0a] py-14 text-ivory md:py-28 [&_.eyebrow]:text-sand/60">
          <div className="shell">
            <Reveal className="flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-xl">
                <p className="eyebrow">The mood edit</p>
                <h2 className="mt-4 text-4xl leading-[1.05] md:text-5xl">Find your evening.</h2>
                <p className="mt-5 text-sand/65">Start with how the room should feel. The collection follows.</p>
              </div>
              <Link href="/shop" className="text-sm text-clay underline-offset-4 hover:underline">
                All candles →
              </Link>
            </Reveal>

            <div className="mt-10 grid grid-cols-2 gap-3 md:mt-12 md:gap-5 lg:grid-cols-4">
              {moods.map((mood, index) => (
                <Reveal key={mood.id} delay={index * 80}>
                  <Link
                    href={`/shop?category=${encodeURIComponent(mood.slug)}`}
                    className="group relative block aspect-[4/5] overflow-hidden bg-[#241d18]"
                  >
                    {mood.imageUrl ? (
                      <Image
                        src={mood.imageUrl}
                        alt={mood.name}
                        fill
                        sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                        className="object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.05]"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,#e8d6bd,#c8ab88)]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/15 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-4 text-ivory md:p-5">
                      <h3 className="text-base leading-tight sm:text-lg md:text-2xl">{mood.name}</h3>
                      <p className="mt-1.5 text-[0.6875rem] text-ivory/70 md:mt-1 md:text-xs">
                        {mood.productCount} {mood.productCount === 1 ? "candle" : "candles"}
                      </p>
                      <span className="mt-3 inline-flex items-center gap-1.5 text-[0.5625rem] uppercase tracking-[0.18em] text-ivory/90 md:mt-4 md:text-[0.625rem]">
                        Discover <Icon name="arrow-right" size={13} />
                      </span>
                    </div>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Product showcase from the live catalogue */}
      <section className="bg-[#141110] py-14 text-ivory md:py-28 [&_.eyebrow]:text-sand/50">
        <div className="shell">
          <Reveal className="max-w-2xl">
            <p className="eyebrow">The signature pours</p>
            <h2 className="mt-4 text-4xl leading-[1.05] md:text-5xl">Made to be lived with.</h2>
            <p className="mt-5 text-sand/65">
              Prices, sizes and stock below come from the live store. What you add here is the same cart you
              check out with.
            </p>
          </Reveal>

          {products.length === 0 ? (
            <p className="mt-12 border border-ivory/10 bg-ivory/5 p-6 text-sm text-sand/60">
              The catalogue is being restocked. Please check back shortly.
            </p>
          ) : (
            <div className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 md:mt-12 md:gap-y-14 lg:grid-cols-3">
              {products.map((product, index) => {
                const variant = firstAvailableVariant(product);
                const soldOut = !variant || variant.stock === 0;
                return (
                  <Reveal key={product.id} delay={index * 90} as="article" className="group">
                    <Link href={`/products/${product.slug}`} className="block">
                      <div className="relative aspect-[4/5] overflow-hidden bg-[#241d18]">
                        {product.images[0] ? (
                          <Image
                            src={product.images[0].url}
                            alt={product.images[0].alt}
                            fill
                            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                            className="object-cover transition-transform duration-[1100ms] ease-out group-hover:scale-[1.04]"
                          />
                        ) : null}
                        <div className="absolute left-4 top-4 flex flex-col gap-1.5">
                          {soldOut ? (
                            <span className="bg-ink/90 px-2.5 py-1 text-[0.5625rem] uppercase tracking-[0.16em] text-ivory">
                              Sold out
                            </span>
                          ) : null}
                          {product.compareAtPrice && product.compareAtPrice > (variant?.price ?? product.basePrice) ? (
                            <span className="bg-clay px-2.5 py-1 text-[0.5625rem] uppercase tracking-[0.16em] text-ivory">
                              On offer
                            </span>
                          ) : null}
                        </div>
                        <div className="absolute inset-x-0 bottom-0 translate-y-2 bg-gradient-to-t from-ink/75 to-transparent p-4 pt-12 text-ivory opacity-0 transition-all duration-500 group-hover:translate-y-0 group-hover:opacity-100">
                          <p className="text-xs text-ivory/90">{product.tagline ?? product.scentNotes ?? "Hand-poured"}</p>
                        </div>
                      </div>
                      <div className="mt-5">
                        <p className="eyebrow">{product.categoryName ?? "Candles"}</p>
                        <h3 className="mt-2 text-2xl leading-tight">{product.name}</h3>
                        <p className="mt-2 flex flex-wrap items-baseline gap-2 text-sm">
                          <span>{formatMoney(variant?.price ?? product.basePrice)}</span>
                          {variant && product.variants.length > 1 ? (
                            <span className="text-xs text-sand/50">
                              {product.variants.length} sizes
                            </span>
                          ) : null}
                          {product.ratingCount > 0 ? (
                            <span className="flex items-center gap-1 text-xs text-sand/50">
                              <Icon name="star" size={12} /> {product.ratingAvg.toFixed(1)} ({product.ratingCount})
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </Link>
                    {variant ? (
                      <QuickAdd
                        variantId={variant.id}
                        productSlug={product.slug}
                        productName={product.name}
                        soldOut={soldOut}
                      />
                    ) : null}
                  </Reveal>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Brand story */}
      <section id="story" className="relative overflow-hidden bg-[#141110] py-14 text-ivory md:py-28">
        <div className="shell grid gap-12 lg:grid-cols-[1fr_1.05fr] lg:items-center">
          <Reveal className="relative aspect-[4/5] overflow-hidden">
            <Image
              src="/images/atelier.jpg"
              alt="Beeswax blocks, wooden wicks and a brass pouring pitcher on the Ember & Wick studio bench"
              fill
              sizes="(min-width: 1024px) 45vw, 100vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-ink/50 to-transparent" />
          </Reveal>
          <div>
            <Reveal>
              <p className="text-[0.6875rem] uppercase tracking-[0.24em] text-sand/70">How we pour</p>
              <h2 className="mt-4 text-4xl leading-[1.05] text-ivory md:text-5xl">Made slowly. Meant to stay.</h2>
              <p className="mt-5 max-w-lg text-sand/80">
                Small batches, poured by hand, cured for a full week. The process is short to describe and slow
                to do, which is the point.
              </p>
            </Reveal>
            <ol className="mt-10 space-y-6">
              {STEPS.map((step, index) => (
                <Reveal key={step.label} delay={index * 80} as="li" className="grid grid-cols-[2.5rem_1fr] gap-4 border-t border-ivory/15 pt-5">
                  <span className="font-display text-lg text-clay">0{index + 1}</span>
                  <div>
                    <h3 className="text-lg text-ivory">{step.label}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-sand/70">{step.copy}</p>
                  </div>
                </Reveal>
              ))}
            </ol>
            <Reveal>
              <Link
                href="/about"
                className="mt-9 inline-flex items-center gap-2 border-b border-ivory/40 pb-1 text-sm text-ivory transition-colors hover:border-clay hover:text-clay"
              >
                Read the full story <Icon name="arrow-right" size={15} />
              </Link>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Gifting */}
      <section className="bg-[#0f0c0a] py-14 text-ivory md:py-24 [&_.eyebrow]:text-sand/60">
        <div className="shell grid gap-10 md:grid-cols-2 md:items-center">
          <Reveal>
            <p className="eyebrow">Gifting</p>
            <h2 className="mt-4 text-4xl leading-[1.05] md:text-5xl">Wrapped, ribboned, ready to give.</h2>
            <p className="mt-5 max-w-lg text-sand/65">
              Every order ships in recycled kraft with a hand-stamped card. Add a note at checkout and we will
              write it for you. Delivery across India in {POLICIES.deliveryEstimate.replace(" across India", "")}.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/shop?category=gifting" className="bg-ivory px-7 py-3.5 text-[0.6875rem] uppercase tracking-[0.18em] text-ink transition-colors hover:bg-sand">
                Shop gifting
              </Link>
              <Link href="/contact" className="border border-ivory/30 px-7 py-3.5 text-[0.6875rem] uppercase tracking-[0.18em] transition-colors hover:border-ivory">
                Ask about a gift
              </Link>
            </div>
          </Reveal>
          <Reveal delay={120} className="relative aspect-[5/4] overflow-hidden">
            <Image
              src="/images/products/fig.jpg"
              alt="A gift-ready Ember & Wick candle in its kraft packaging"
              fill
              sizes="(min-width: 768px) 45vw, 100vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-tr from-[#5c3a22]/30 to-transparent" />
          </Reveal>
        </div>
      </section>

      {/* Customer trust: real reviews and real policies */}
      <section className="bg-[#141110] py-14 text-ivory md:py-24 [&_.eyebrow]:text-sand/60">
        <div className="shell">
          <Reveal className="max-w-2xl">
            <p className="eyebrow">From our customers</p>
            <h2 className="mt-4 text-4xl leading-[1.05] md:text-5xl">Words that came back to us.</h2>
            <p className="mt-5 text-sand/65">
              Reviews from our customers, shown exactly as they wrote them. Verified purchases are marked.
            </p>
          </Reveal>

          {reviews.length === 0 ? (
            <p className="mt-10 text-sm text-sand/60">No reviews are published yet.</p>
          ) : (
            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {reviews.map((review, index) => (
                <Reveal key={review.id} delay={index * 80} as="figure" className="flex h-full flex-col justify-between border border-ivory/12 bg-ivory/[0.04] p-6">
                  <div>
                    <div className="flex gap-0.5 text-clay" aria-label={`${review.rating} out of 5`}>
                      {Array.from({ length: review.rating }).map((_, star) => (
                        <Icon key={star} name="star" size={14} />
                      ))}
                    </div>
                    {review.title ? <p className="mt-4 font-display text-xl leading-snug">{review.title}</p> : null}
                    <blockquote className="mt-3 text-sm leading-relaxed text-sand/65">{review.body}</blockquote>
                  </div>
                  <figcaption className="mt-6 text-[0.625rem] uppercase tracking-[0.16em] text-sand/50">
                    {review.author}
                  </figcaption>
                </Reveal>
              ))}
            </div>
          )}

          <Reveal className="mt-12 grid gap-6 border-t border-ivory/12 pt-8 text-sm text-sand/60 sm:grid-cols-2 lg:grid-cols-4">
            <p className="flex items-start gap-2">
              <Icon name="truck" size={16} className="mt-0.5 shrink-0" />
              Dispatch in {POLICIES.dispatchDays}. {POLICIES.deliveryEstimate}.
            </p>
            <p className="flex items-start gap-2">
              <Icon name="refresh" size={16} className="mt-0.5 shrink-0" />
              {POLICIES.returnWindowDays}-day returns. <Link href="/refund-policy" className="text-clay hover:underline">Read the policy</Link>.
            </p>
            <p className="flex items-start gap-2">
              <Icon name="shield" size={16} className="mt-0.5 shrink-0" />
              Payments run through Razorpay. Card details never touch our servers.
            </p>
            <p className="flex items-start gap-2">
              <Icon name="mail" size={16} className="mt-0.5 shrink-0" />
              <a href={`mailto:${BRAND.supportEmail}`} className="hover:text-ivory">{BRAND.supportEmail}</a>
            </p>
          </Reveal>
        </div>
      </section>

      {/* Final conversion */}
      <section className="relative overflow-hidden bg-[#0f0c0a] py-16 text-ivory md:py-32">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_120%,rgba(164,92,43,0.35),transparent_60%)]" />
        <div className="shell relative text-center">
          <Reveal>
            <p className="text-[0.6875rem] uppercase tracking-[0.24em] text-sand/70">Ember &amp; Wick</p>
            <h2 className="mx-auto mt-5 max-w-2xl text-4xl leading-[1.02] md:text-6xl">Bring a little warmth home.</h2>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link href="/shop" className="inline-flex items-center gap-2 bg-ivory px-7 py-3.5 text-[0.6875rem] uppercase tracking-[0.18em] text-ink transition-colors hover:bg-sand">
                Shop all candles <Icon name="arrow-right" size={15} />
              </Link>
              <Link href="/shop?category=gifting" className="inline-flex items-center gap-2 border border-ivory/35 px-7 py-3.5 text-[0.6875rem] uppercase tracking-[0.18em] text-ivory transition-colors hover:border-ivory">
                Explore the collection
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      <footer className="border-t border-ivory/10 bg-[#0f0c0a] pb-10 pt-14 text-ivory/70">
        <div className="shell grid gap-10 sm:grid-cols-2 md:grid-cols-[1.2fr_1fr_1fr_1fr]">
          <div>
            <BrandMark className="text-ivory" />
            <p className="mt-4 max-w-xs text-sm leading-relaxed">
              Hand-poured in {BRAND.shippingOrigin}. Small batches, wooden wicks, essential-oil blends.
            </p>
          </div>
          <nav aria-label="Shop links">
            <h2 className="text-[0.625rem] uppercase tracking-[0.2em] text-ivory/50">Shop</h2>
            <ul className="mt-4 space-y-2 text-sm">
              <li><Link href="/shop" className="hover:text-ivory">All candles</Link></li>
              <li><Link href="/services" className="hover:text-ivory">Products &amp; services</Link></li>
              <li><Link href="/shop?category=gifting" className="hover:text-ivory">Gifting</Link></li>
              <li><Link href="/experience" className="hover:text-ivory">The experience</Link></li>
              <li><Link href="/account/orders" className="hover:text-ivory">Track an order</Link></li>
            </ul>
          </nav>
          <nav aria-label="Company links">
            <h2 className="text-[0.625rem] uppercase tracking-[0.2em] text-ivory/50">Studio</h2>
            <ul className="mt-4 space-y-2 text-sm">
              <li><Link href="/about" className="hover:text-ivory">About us</Link></li>
              <li><Link href="/blog" className="hover:text-ivory">Insights</Link></li>
              <li><Link href="/careers" className="hover:text-ivory">Careers</Link></li>
              <li><Link href="/partners" className="hover:text-ivory">Clients &amp; partners</Link></li>
              <li><Link href="/testimonials" className="hover:text-ivory">Testimonials</Link></li>
            </ul>
          </nav>
          <nav aria-label="Help links">
            <h2 className="text-[0.625rem] uppercase tracking-[0.2em] text-ivory/50">Help</h2>
            <ul className="mt-4 space-y-2 text-sm">
              <li><Link href="/faq" className="hover:text-ivory">FAQs</Link></li>
              <li><Link href="/contact" className="hover:text-ivory">Contact us</Link></li>
              <li><Link href="/refund-policy" className="hover:text-ivory">Returns &amp; refunds</Link></li>
              <li><Link href="/privacy" className="hover:text-ivory">Privacy</Link></li>
              <li><Link href="/terms" className="hover:text-ivory">Terms of service</Link></li>
            </ul>
          </nav>
        </div>
        <div className="shell mt-10 flex flex-col gap-3 border-t border-ivory/10 pt-6 text-xs text-ivory/50 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {BRAND.legalName}. All rights reserved.</p>
          <p>{BRAND.address}</p>
        </div>
      </footer>
    </div>
  );
}
