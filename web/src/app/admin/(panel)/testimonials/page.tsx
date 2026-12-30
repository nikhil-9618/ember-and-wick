import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom, requireCapabilityPage } from "@/lib/admin-guard";
import { listTestimonials } from "@/lib/services/cms";
import { createTestimonialAction, deleteTestimonialAction, updateTestimonialAction } from "./actions";

export const metadata: Metadata = { title: "Testimonials", robots: { index: false, follow: false } };

function TestimonialFields({ item }: { item?: { authorName: string; authorRole: string | null; company: string | null; quote: string; rating: number; avatarUrl: string | null; position: number; isPublished: boolean } }) {
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="eyebrow">Customer name</span>
          <input name="authorName" defaultValue={item?.authorName ?? ""} required minLength={2} maxLength={80} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Role (optional)</span>
          <input name="authorRole" defaultValue={item?.authorRole ?? ""} placeholder="Interior stylist" maxLength={100} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Company (optional)</span>
          <input name="company" defaultValue={item?.company ?? ""} maxLength={100} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
      </div>
      <label className="block">
        <span className="eyebrow">Testimonial</span>
        <textarea name="quote" defaultValue={item?.quote ?? ""} required minLength={10} maxLength={1200} rows={3} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
      </label>
      <div className="grid gap-2 sm:grid-cols-[8rem_1fr_8rem_8rem]">
        <label className="block">
          <span className="eyebrow">Rating</span>
          <select name="rating" defaultValue={String(item?.rating ?? 5)} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm">
            {[5, 4, 3, 2, 1].map((value) => (
              <option key={value} value={value}>{value} / 5</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="eyebrow">Photo link (optional)</span>
          <input name="avatarUrl" defaultValue={item?.avatarUrl ?? ""} placeholder="/api/v1/media/med_... or https://..." className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Position</span>
          <input name="position" inputMode="numeric" defaultValue={item?.position ?? 0} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="flex items-center gap-2 pt-5 text-xs text-ink-soft">
          <input type="checkbox" name="isPublished" defaultChecked={item?.isPublished ?? true} />
          Published
        </label>
      </div>
    </>
  );
}

export default async function AdminTestimonialsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const flash = messageFrom(await searchParams);
  const testimonials = await listTestimonials(false);
  const live = testimonials.filter((item) => item.isPublished).length;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl">Testimonials</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Published stories appear on <Link href="/testimonials" className="text-clay hover:underline">/testimonials</Link> next to real product reviews.
          </p>
        </div>
        <p className="text-xs text-ink-soft">{live} published · {testimonials.length - live} hidden</p>
      </div>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <form action={createTestimonialAction} className="mt-6 grid gap-3 border border-line p-4">
        <h2 className="text-lg">New testimonial</h2>
        <TestimonialFields />
        <div>
          <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">Add testimonial</button>
        </div>
      </form>

      {testimonials.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">No testimonials yet.</p>
      ) : (
        <ul className="mt-8 space-y-5">
          {testimonials.map((item) => (
            <li key={item.id} className="border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{item.authorName} · {item.rating}/5</p>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 text-xs uppercase tracking-wider ${item.isPublished ? "bg-sage/15 text-sage" : "bg-sand text-ink-soft"}`}>
                    {item.isPublished ? "Published" : "Hidden"}
                  </span>
                  <form action={deleteTestimonialAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">Delete</button>
                  </form>
                </div>
              </div>
              <form action={updateTestimonialAction} className="mt-3 grid gap-2">
                <input type="hidden" name="id" value={item.id} />
                <TestimonialFields item={item} />
                <div>
                  <button type="submit" className="border border-ink px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-sand">Save</button>
                </div>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
