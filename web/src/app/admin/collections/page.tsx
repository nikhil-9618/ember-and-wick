import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { messageFrom } from "@/lib/admin-guard";
import {
  createCollectionAction,
  deleteCollectionAction,
  updateCollectionAction,
} from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Collections", robots: { index: false, follow: false } };

export default async function AdminCollectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const flash = messageFrom(await searchParams);
  const db = await getDb();
  const categories = (await db.categories.find({}).sort({ position: 1, name: 1 }).toArray()) as any[];
  const productCounts = await db.products
    .aggregate<{ _id: string; count: number }>([{ $group: { _id: "$category_id", count: { $sum: 1 } } }])
    .toArray();
  const counts = new Map((productCounts as any[]).map((row) => [row._id, row.count]));

  return (
    <div>
      <h1 className="text-2xl">Collections</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Collections group the catalogue on the storefront. A product belongs to one collection, chosen on its edit page.
      </p>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <form action={createCollectionAction} className="mt-6 grid gap-3 border border-line p-4 sm:grid-cols-6">
        <label className="block sm:col-span-2">
          <span className="eyebrow">Name</span>
          <input name="name" required minLength={2} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-2">
          <span className="eyebrow">Slug (optional)</span>
          <input name="slug" placeholder="auto from the name" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Position</span>
          <input name="position" inputMode="numeric" defaultValue={0} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Image URL</span>
          <input name="imageUrl" placeholder="/images/..." className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-6">
          <span className="eyebrow">Description</span>
          <input name="description" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <div className="sm:col-span-6">
          <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">
            Add collection
          </button>
        </div>
      </form>

      {categories.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">No collections yet.</p>
      ) : (
        <ul className="mt-8 space-y-4">
          {categories.map((category) => (
            <li key={category._id} className="border border-line p-4">
              <form action={updateCollectionAction} className="grid gap-3 sm:grid-cols-6">
                <input type="hidden" name="id" value={category._id} />
                <div className="sm:col-span-6 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-mono text-xs text-ink-soft">
                    /shop?category={category.slug} · {counts.get(category._id) ?? 0} products
                  </p>
                  <p className="text-xs text-ink-soft">
                    Added {new Date(category.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                  </p>
                </div>
                <label className="block sm:col-span-2">
                  <span className="eyebrow">Name</span>
                  <input
                    name="name"
                    defaultValue={category.name}
                    required
                    minLength={2}
                    className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="eyebrow">Image URL</span>
                  <input
                    name="imageUrl"
                    defaultValue={category.image_url ?? ""}
                    className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">Position</span>
                  <input
                    name="position"
                    inputMode="numeric"
                    defaultValue={category.position ?? 0}
                    className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
                  />
                </label>
                <div className="flex items-end">
                  <button type="submit" className="w-full border border-ink px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-sand">
                    Save
                  </button>
                </div>
                <label className="block sm:col-span-6">
                  <span className="eyebrow">Description</span>
                  <input
                    name="description"
                    defaultValue={category.description ?? ""}
                    className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm"
                  />
                </label>
              </form>
              <form action={deleteCollectionAction} className="mt-2 text-right">
                <input type="hidden" name="id" value={category._id} />
                <button type="submit" className="text-xs text-clay-dark hover:underline">
                  Delete collection
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
