import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom } from "@/lib/admin-guard";
import { listFaqs } from "@/lib/services/content";
import { listAdminFaqs } from "@/lib/services/admin-content-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";
import { createFaqAction, deleteFaqAction, updateFaqAction } from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "FAQs", robots: { index: false, follow: false } };

export default async function AdminFaqsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const params = await searchParams;
  const flash = messageFrom(params);
  const [result, allFaqs] = await Promise.all([
    listAdminFaqs({
      from: parseDateBound(params.from, "start"),
      to: parseDateBound(params.to, "end"),
      page: parsePageNumber(params.page),
    }),
    listFaqs(),
  ]);
  const faqs = result.items;
  const published = allFaqs.filter((faq) => faq.isPublished).length;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl">FAQs</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Published answers appear on <Link href="/faq" className="text-clay hover:underline">/faq</Link> and in the customer
            panel. Unpublished ones stay as drafts.
          </p>
        </div>
        <p className="text-xs text-ink-soft">
          {published} published · {allFaqs.length - published} draft
        </p>
      </div>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <form action={createFaqAction} className="mt-6 grid gap-3 border border-line p-4 sm:grid-cols-6">
        <h2 className="text-lg sm:col-span-6">New question</h2>
        <label className="block sm:col-span-4">
          <span className="eyebrow">Question</span>
          <input name="question" required minLength={5} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-2">
          <span className="eyebrow">Category (optional)</span>
          <input name="category" placeholder="Shipping" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-6">
          <span className="eyebrow">Answer</span>
          <textarea name="answer" required minLength={10} rows={3} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Position</span>
          <input name="position" inputMode="numeric" defaultValue={faqs.length} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="flex items-center gap-2 pt-5 text-xs text-ink-soft">
          <input type="checkbox" name="isPublished" defaultChecked />
          Published
        </label>
        <div className="flex items-end sm:col-span-4">
          <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">
            Add FAQ
          </button>
        </div>
      </form>

      <div className="mt-4">
        <AdminListSummary total={result.total} page={result.page} perPage={result.perPage} singular="FAQ" plural="FAQs" order="position order" />
      </div>
      <AdminDateFilter
        base="/admin/faqs"
        from={params.from}
        to={params.to}
        hasFilter={Boolean(params.from || params.to)}
      />

      {faqs.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {params.from || params.to
            ? "No FAQs in that date range."
            : "No FAQs stored yet — the storefront is showing the built-in answers until you add one here."}
        </p>
      ) : (
        <ul className="mt-8 space-y-4">
          {faqs.map((faq) => (
            <li key={faq.id} className="border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{faq.question}</p>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 text-xs uppercase tracking-wider ${faq.isPublished ? "bg-sage/15 text-sage" : "bg-sand text-ink-soft"}`}>
                    {faq.isPublished ? "Published" : "Draft"}
                  </span>
                  <form action={deleteFaqAction}>
                    <input type="hidden" name="id" value={faq.id} />
                    <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">
                      Delete
                    </button>
                  </form>
                </div>
              </div>
              <form action={updateFaqAction} className="mt-3 grid gap-2 sm:grid-cols-6">
                <input type="hidden" name="id" value={faq.id} />
                <label className="block sm:col-span-4">
                  <span className="eyebrow">Question</span>
                  <input name="question" defaultValue={faq.question} required className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
                </label>
                <label className="block sm:col-span-2">
                  <span className="eyebrow">Category</span>
                  <input name="category" defaultValue={faq.category ?? ""} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
                </label>
                <label className="block sm:col-span-6">
                  <span className="eyebrow">Answer</span>
                  <textarea name="answer" defaultValue={faq.answer} required rows={3} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
                </label>
                <label className="block">
                  <span className="eyebrow">Position</span>
                  <input name="position" inputMode="numeric" defaultValue={faq.position} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
                </label>
                <label className="flex items-center gap-2 pt-5 text-xs text-ink-soft">
                  <input type="checkbox" name="isPublished" defaultChecked={faq.isPublished} />
                  Published
                </label>
                <div className="flex items-end sm:col-span-3">
                  <button type="submit" className="border border-ink px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-sand">
                    Save
                  </button>
                </div>
              </form>
            </li>
          ))}
        </ul>
      )}

      <AdminPager
        base="/admin/faqs"
        page={result.page}
        pages={result.pages}
        filters={{ from: params.from?.trim(), to: params.to?.trim() }}
      />
    </div>
  );
}
