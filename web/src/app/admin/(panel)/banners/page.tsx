import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom } from "@/lib/admin-guard";
import { listBanners } from "@/lib/services/content";
import { listAdminBanners } from "@/lib/services/admin-content-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";
import {
  createBannerAction,
  deleteBannerAction,
  toggleBannerAction,
  updateBannerAction,
} from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Banners", robots: { index: false, follow: false } };

export default async function AdminBannersPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const params = await searchParams;
  const flash = messageFrom(params);
  const [result, allBanners] = await Promise.all([
    listAdminBanners({
      from: parseDateBound(params.from, "start"),
      to: parseDateBound(params.to, "end"),
      page: parsePageNumber(params.page),
    }),
    listBanners(),
  ]);
  const banners = result.items;
  const live = allBanners.filter((banner) => banner.isActive);

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl">Banners</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Announcement strips across the top of the storefront. Active banners rotate in position order.
          </p>
        </div>
        <Link href="/" className="text-xs text-clay hover:underline">
          View storefront →
        </Link>
      </div>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <div className="mt-4">
        <AdminListSummary
          total={result.total}
          page={result.page}
          perPage={result.perPage}
          singular="banner"
          order="position order"
        />
      </div>
      <AdminDateFilter
        base="/admin/banners"
        from={params.from}
        to={params.to}
        hasFilter={Boolean(params.from || params.to)}
      />

      {live.length > 0 ? (
        <div className="mt-6 bg-ink px-4 py-2 text-center text-xs uppercase tracking-[0.14em] text-ivory">
          {live.map((banner) => banner.message).join(" · ")}
        </div>
      ) : null}

      <form action={createBannerAction} className="mt-6 grid gap-3 border border-line p-4 sm:grid-cols-6">
        <h2 className="text-lg sm:col-span-6">New banner</h2>
        <label className="block sm:col-span-2">
          <span className="eyebrow">Title</span>
          <input name="title" required className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-4">
          <span className="eyebrow">Message</span>
          <input name="message" required className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-3">
          <span className="eyebrow">Link (optional)</span>
          <input name="href" placeholder="/shop?category=gifting" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Position</span>
          <input name="position" inputMode="numeric" defaultValue={live.length} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="flex items-center gap-2 pt-5 text-xs text-ink-soft">
          <input type="checkbox" name="isActive" defaultChecked />
          Live
        </label>
        <div className="flex items-end">
          <button type="submit" className="w-full bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">
            Add banner
          </button>
        </div>
      </form>

      {banners.length === 0 ? (
        <p className="mt-6 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
          {params.from || params.to ? "No banners in that date range." : "No banners yet."}
        </p>
      ) : (
        <ul className="mt-8 space-y-4">
          {banners.map((banner) => (
            <li key={banner.id} className="border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{banner.title}</p>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 text-xs uppercase tracking-wider ${banner.isActive ? "bg-sage/15 text-sage" : "bg-sand text-ink-soft"}`}>
                    {banner.isActive ? "Live" : "Paused"}
                  </span>
                  <form action={toggleBannerAction}>
                    <input type="hidden" name="id" value={banner.id} />
                    <button type="submit" className="border border-line px-2.5 py-1 text-[0.625rem] uppercase tracking-wider hover:border-ink">
                      {banner.isActive ? "Pause" : "Activate"}
                    </button>
                  </form>
                  <form action={deleteBannerAction}>
                    <input type="hidden" name="id" value={banner.id} />
                    <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">
                      Delete
                    </button>
                  </form>
                </div>
              </div>
              <form action={updateBannerAction} className="mt-3 grid gap-2 sm:grid-cols-6">
                <input type="hidden" name="id" value={banner.id} />
                <label className="block sm:col-span-2">
                  <span className="eyebrow">Title</span>
                  <input name="title" defaultValue={banner.title} required className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
                </label>
                <label className="block sm:col-span-4">
                  <span className="eyebrow">Message</span>
                  <input name="message" defaultValue={banner.message} required className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
                </label>
                <label className="block sm:col-span-3">
                  <span className="eyebrow">Link</span>
                  <input name="href" defaultValue={banner.href ?? ""} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
                </label>
                <label className="block">
                  <span className="eyebrow">Position</span>
                  <input name="position" inputMode="numeric" defaultValue={banner.position} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
                </label>
                <label className="flex items-center gap-2 pt-5 text-xs text-ink-soft">
                  <input type="checkbox" name="isActive" defaultChecked={banner.isActive} />
                  Live
                </label>
                <div className="flex items-end">
                  <button type="submit" className="w-full border border-ink px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-sand">
                    Save
                  </button>
                </div>
              </form>
            </li>
          ))}
        </ul>
      )}

      <AdminPager
        base="/admin/banners"
        page={result.page}
        pages={result.pages}
        filters={{ from: params.from?.trim(), to: params.to?.trim() }}
      />
    </div>
  );
}
