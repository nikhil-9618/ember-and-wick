import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { StarRating } from "@/components/site/star-rating";

export const metadata: Metadata = { title: "My reviews", robots: { index: false, follow: false } };

const STATUS_LABEL: Record<string, string> = {
  pending: "Awaiting moderation",
  published: "Published",
  rejected: "Not published",
};

export default async function AccountReviewsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account/reviews");

  const db = await getDb();
  const reviews = (await db.reviews.find({ user_id: user.id }).sort({ created_at: -1 }).toArray()) as any[];
  const productIds = [...new Set(reviews.map((review) => review.product_id))];
  const products = productIds.length ? ((await db.products.find({ _id: { $in: productIds } }).toArray()) as any[]) : [];
  const productMap = new Map(products.map((product) => [product._id, product]));

  return (
    <div>
      <h2 className="text-xl">My reviews</h2>
      <p className="mt-1 text-sm text-sand/70">Reviews stay pending until the studio publishes them.</p>

      {reviews.length === 0 ? (
        <div className="mt-6 border border-ivory/12 bg-[#171310] p-8 text-center">
          <p className="text-sm text-sand/70">You haven&apos;t reviewed a candle yet.</p>
          <Link href="/account/orders" className="mt-4 inline-block bg-ivory px-5 py-2.5 text-sm text-ink">
            Review a delivered order
          </Link>
        </div>
      ) : (
        <ul className="mt-6 space-y-5">
          {reviews.map((review) => {
            const product = productMap.get(review.product_id);
            return (
              <li key={review._id} className="border border-ivory/12 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    {product ? (
                      <Link href={`/products/${product.slug}`} className="text-sm font-medium hover:text-[#d99055]">
                        {product.name}
                      </Link>
                    ) : (
                      <p className="text-sm font-medium">A retired candle</p>
                    )}
                    <p className="text-xs text-sand/70">
                      {new Date(review.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })} ·{" "}
                      {STATUS_LABEL[review.status] ?? review.status}
                    </p>
                  </div>
                  <StarRating value={review.rating} />
                </div>
                {review.title ? <p className="mt-2 text-sm font-medium">{review.title}</p> : null}
                <p className="mt-1 text-sm text-sand/70">{review.body}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
