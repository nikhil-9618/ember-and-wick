import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom } from "@/lib/admin-guard";
import { listPages, MANAGED_PAGES } from "@/lib/services/content";
import { resetPageAction, savePageAction } from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Pages & policies", robots: { index: false, follow: false } };

export default async function AdminPagesPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const flash = messageFrom(await searchParams);
  const pages = await listPages();

  return (
    <div>
      <h1 className="text-2xl">Pages &amp; policies</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Edit the legal and help pages. Saving publishes your text on the public page; resetting restores the version that
        ships with the store. Blank lines start a new paragraph.
      </p>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <ul className="mt-6 space-y-6">
        {pages.map((page) => {
          const meta = MANAGED_PAGES.find((entry) => entry.slug === page.slug);
          return (
            <li key={page.slug} className="border border-line p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{page.title}</p>
                  <p className="text-xs text-ink-soft">
                    {meta?.publicPath} ·{" "}
                    {page.overridden
                      ? `Edited ${page.updatedAt ? new Date(page.updatedAt).toLocaleDateString("en-IN", { dateStyle: "medium" }) : ""}`
                      : "Built-in content"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`px-2 py-0.5 text-xs uppercase tracking-wider ${page.overridden ? "bg-clay/10 text-clay-dark" : "bg-sand text-ink-soft"}`}>
                    {page.overridden ? "Custom" : "Default"}
                  </span>
                  {meta?.publicPath ? (
                    <Link href={meta.publicPath} className="text-xs text-clay hover:underline">
                      View
                    </Link>
                  ) : null}
                </div>
              </div>

              <form action={savePageAction} className="mt-3 grid gap-2">
                <input type="hidden" name="slug" value={page.slug} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block">
                    <span className="eyebrow">Title</span>
                    <input name="title" defaultValue={page.title} required className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
                  </label>
                  <label className="block">
                    <span className="eyebrow">Summary</span>
                    <input name="summary" defaultValue={page.summary} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
                  </label>
                </div>
                <label className="block">
                  <span className="eyebrow">Body</span>
                  <textarea
                    name="body"
                    defaultValue={page.body}
                    rows={8}
                    placeholder="Leave empty to keep the built-in page until you publish your own text."
                    className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 font-mono text-xs"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <button type="submit" className="bg-ink px-4 py-2 text-xs uppercase tracking-wider text-ivory hover:bg-clay-dark">
                    Publish
                  </button>
                </div>
              </form>
              {page.overridden ? (
                <form action={resetPageAction} className="mt-2">
                  <input type="hidden" name="slug" value={page.slug} />
                  <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">
                    Reset to built-in content
                  </button>
                </form>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
