import type { Metadata } from "next";
import { messageFrom, requireCapabilityPage } from "@/lib/admin-guard";
import { listMedia } from "@/lib/services/cms";
import { MediaUploader } from "@/components/admin/media-uploader";
import { addVideoLinkAction, deleteMediaAction } from "./actions";

export const metadata: Metadata = { title: "Media Library", robots: { index: false, follow: false } };

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

export default async function AdminMediaPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const flash = messageFrom(await searchParams);
  const assets = await listMedia(200);

  return (
    <div>
      <h1 className="text-2xl">Media Library</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Upload images for article covers, partner logos, testimonials and banners. Copy a link and paste it into any image field. Video links are stored as links.
      </p>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <MediaUploader />

      <form action={addVideoLinkAction} className="mt-4 grid gap-3 border border-line p-4 sm:grid-cols-6">
        <h2 className="text-lg sm:col-span-6">Add a video link</h2>
        <label className="block sm:col-span-2">
          <span className="eyebrow">Name</span>
          <input name="name" required minLength={2} maxLength={120} placeholder="Studio tour" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-4">
          <span className="eyebrow">Video link (https://...)</span>
          <input name="url" type="url" required placeholder="https://www.youtube.com/watch?v=..." className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block sm:col-span-4">
          <span className="eyebrow">Description (optional)</span>
          <input name="alt" maxLength={200} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <div className="flex items-end sm:col-span-2">
          <button type="submit" className="w-full bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">Add video link</button>
        </div>
      </form>

      {assets.length === 0 ? (
        <p className="mt-8 border border-line bg-sand/30 p-6 text-sm text-ink-soft">No media yet. Upload an image above.</p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {assets.map((asset) => (
            <li key={asset.id} className="border border-line p-3">
              <div className="flex h-36 items-center justify-center overflow-hidden border border-line bg-sand/30">
                {asset.kind === "image" && asset.url ? (
                  <img src={asset.url} alt={asset.alt ?? asset.name} loading="lazy" className="max-h-36 max-w-full object-contain" />
                ) : (
                  <span className="break-all px-3 text-center text-xs text-ink-soft">{asset.url}</span>
                )}
              </div>
              <p className="mt-2 break-words text-sm font-medium">{asset.name}</p>
              <p className="text-xs text-ink-soft">
                {asset.kind === "image" ? `Image · ${formatBytes(asset.sizeBytes)}` : "Video link"} ·{" "}
                {new Date(asset.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
              </p>
              {asset.url ? (
                <input
                  readOnly
                  value={asset.url}
                  aria-label={`Link for ${asset.name}`}
                  className="mt-2 w-full border border-line bg-ivory px-2 py-1 font-mono text-[0.6875rem]"
                />
              ) : null}
              <form action={deleteMediaAction} className="mt-3">
                <input type="hidden" name="id" value={asset.id} />
                <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">Delete</button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
