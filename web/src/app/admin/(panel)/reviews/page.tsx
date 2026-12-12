import type { Metadata } from "next";
import { ReviewActions } from "@/components/admin/review-actions";
import { StarRating } from "@/components/site/star-rating";
import { listAdminReviews } from "@/lib/services/admin-content-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Reviews", robots: { index: false, follow: false } };

export default async function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const params = await searchParams;
  const { status } = params;
  const filter = status && ["pending", "published", "rejected"].includes(status) ? status : "pending";
  const q = params.q?.trim() || undefined;
  const result = await listAdminReviews({
    status: filter,
    q,
    from: parseDateBound(params.from, "start"),
    to: parseDateBound(params.to, "end"),
    page: parsePageNumber(params.page),
  });
  const reviews = result.items;

  return (
    <div>
      <h1 className="text-2xl">Reviews</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Only published reviews appear on the storefront and count toward the product rating.
      </p>

      <nav aria-label="Filter reviews" className="mt-4 flex gap-2 text-xs">
        {["pending", "published", "rejected"].map((value) => (
          <a
            key={value}
            href={`/admin/reviews?status=${value}${q ? `&q=${encodeURIComponent(q)}` : ""}${params.from ? `&from=${params.from}` : ""}${params.to ? `&to=${params.to}` : ""}`}
            className={`border px-2.5 py-1 uppercase tracking-wider ${
              filter === value ? "border-ink bg-ink text-ivory" : "border-line text-ink-soft"
            }`}
          >
            {value}
          </a>
        ))}
      </nav>

      <div className="mt-4">
        <AdminListSummary total={result.total} page={result.page} perPage={result.perPage} singular="review" />
      </div>
      <AdminDateFilter
        base="/admin/reviews"
        from={params.from}
        to={params.to}
        hasFilter={Boolean(q || params.from || params.to)}
        clearHref={`/admin/reviews?status=${filter}`}
      >
        <input type="hidden" name="status" value={filter} />
        <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
          Search
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Title or text"
            className="w-48 border border-line bg-ivory px-3 py-1.5 text-sm normal-case tracking-normal text-ink"
          />
        </label>
      </AdminDateFilter>

      {reviews.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          No {filter} reviews{params.from || params.to ? " in that date range" : ""}
          {q ? ` matching “${q}”` : ""}.
        </p>
      ) : (
        <ul className="mt-6 space-y-6">
          {reviews.map((review) => (
            <li key={review.id} className="border border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{review.productName}</p>
                  <p className="text-xs text-ink-soft">
                    {review.author} · {review.email} ·{" "}
                    {new Date(review.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                  </p>
                </div>
                <StarRating value={review.rating} />
              </div>
              {review.title ? <p className="mt-2 text-sm font-medium">{review.title}</p> : null}
              <p className="mt-1 text-sm text-ink-soft">{review.body}</p>
              <ReviewActions reviewId={review.id} status={review.status} />
            </li>
          ))}
        </ul>
      )}

      <AdminPager
        base="/admin/reviews"
        page={result.page}
        pages={result.pages}
        filters={{ status: filter, q, from: params.from?.trim(), to: params.to?.trim() }}
      />
    </div>
  );
}
