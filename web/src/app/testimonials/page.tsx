import type { Metadata } from "next";
import Link from "next/link";
import { StarRating } from "@/components/site/star-rating";
import { listAllPublishedReviews, listTestimonials } from "@/lib/services/cms";

export const metadata: Metadata = {
  title: "Testimonials & reviews",
  description: "What customers say about Ember & Wick candles: reviews, ratings and success stories.",
  alternates: { canonical: "/testimonials" },
};

export default async function TestimonialsPage() {
  const [testimonials, reviews] = await Promise.all([listTestimonials(true), listAllPublishedReviews(24)]);
  const average =
    reviews.length > 0 ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : null;

  return (
    <div className="shell max-w-5xl py-12 md:py-16">
      <p className="eyebrow">Testimonials &amp; reviews</p>
      <h1 className="mt-3 text-4xl md:text-5xl">Words from our customers.</h1>
      <p className="mt-4 max-w-2xl text-sand/70">
        Real feedback from people who burn our candles. Product reviews come from signed-in customers after a
        purchase.
        {average !== null ? ` Average product rating: ${average.toFixed(1)} out of 5 from ${reviews.length} ${reviews.length === 1 ? "review" : "reviews"}.` : ""}
      </p>

      {testimonials.length > 0 ? (
        <section className="mt-12">
          <h2 className="eyebrow">Customer stories</h2>
          <div className="mt-5 grid gap-6 md:grid-cols-2">
            {testimonials.map((item) => (
              <figure key={item.id} className="flex h-full flex-col justify-between border border-ivory/12 bg-ivory/[0.04] p-6">
                <div>
                  <StarRating value={item.rating} />
                  <blockquote className="mt-4 text-[0.9375rem] leading-relaxed text-sand/80">“{item.quote}”</blockquote>
                </div>
                <figcaption className="mt-6 flex items-center gap-3">
                  {item.avatarUrl ? (
                    <img src={item.avatarUrl} alt="" loading="lazy" className="h-10 w-10 rounded-full object-cover" />
                  ) : null}
                  <div>
                    <p className="text-sm text-ivory">{item.authorName}</p>
                    {item.authorRole || item.company ? (
                      <p className="text-xs text-sand/60">
                        {[item.authorRole, item.company].filter(Boolean).join(", ")}
                      </p>
                    ) : null}
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-12">
        <h2 className="eyebrow">Product reviews</h2>
        {reviews.length === 0 ? (
          <p className="mt-5 border border-ivory/12 bg-ivory/[0.03] p-6 text-sm text-sand/70">
            No product reviews are published yet. Bought a candle?{" "}
            <Link href="/account/reviews" className="text-[#d99055] underline underline-offset-4">
              Write a review
            </Link>{" "}
            from your account.
          </p>
        ) : (
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {reviews.map((review) => (
              <figure key={review.id} className="border border-ivory/12 bg-ivory/[0.03] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StarRating value={review.rating} />
                  <span className="text-[0.625rem] uppercase tracking-[0.14em] text-sand/50">
                    Verified purchase
                  </span>
                </div>
                {review.title ? <p className="mt-3 font-display text-lg text-ivory">{review.title}</p> : null}
                <blockquote className="mt-2 text-sm leading-relaxed text-sand/70">{review.body}</blockquote>
                <figcaption className="mt-4 text-[0.625rem] uppercase tracking-[0.16em] text-sand/50">
                  {review.author} ·{" "}
                  {review.productSlug ? (
                    <Link href={`/products/${review.productSlug}`} className="hover:text-ivory">
                      {review.productName}
                    </Link>
                  ) : (
                    review.productName
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
