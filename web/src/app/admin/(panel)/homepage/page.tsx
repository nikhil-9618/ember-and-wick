import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom } from "@/lib/admin-guard";
import { getHomepage } from "@/lib/services/content";
import { saveHomepageAction } from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Homepage", robots: { index: false, follow: false } };

export default async function AdminHomepagePage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const flash = messageFrom(await searchParams);
  const content = await getHomepage();

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl">Homepage</h1>
          <p className="mt-1 text-sm text-ink-soft">The hero copy at the top of the storefront. Changes publish immediately.</p>
        </div>
        <Link href="/" className="text-xs text-clay hover:underline">
          View homepage →
        </Link>
      </div>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <form action={saveHomepageAction} className="mt-6 space-y-4 border border-line p-4">
        <label className="block">
          <span className="eyebrow">Eyebrow</span>
          <input
            name="eyebrow"
            defaultValue={content.eyebrow}
            maxLength={80}
            className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="eyebrow">Headline</span>
          <input
            name="headline"
            defaultValue={content.headline}
            required
            minLength={5}
            maxLength={120}
            className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="eyebrow">Sub-headline</span>
          <textarea
            name="subheadline"
            defaultValue={content.subheadline}
            required
            minLength={10}
            rows={3}
            maxLength={400}
            className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="eyebrow">Primary button label</span>
            <input
              name="primaryLabel"
              defaultValue={content.primaryLabel}
              maxLength={40}
              className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="eyebrow">Primary button link</span>
            <input
              name="primaryHref"
              defaultValue={content.primaryHref}
              maxLength={200}
              className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="eyebrow">Secondary button label</span>
            <input
              name="secondaryLabel"
              defaultValue={content.secondaryLabel}
              maxLength={40}
              className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="eyebrow">Secondary button link</span>
            <input
              name="secondaryHref"
              defaultValue={content.secondaryHref}
              maxLength={200}
              className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
            />
          </label>
        </div>
        <p className="text-xs text-ink-soft">
          Leave a secondary label empty to hide that button. Links can be storefront paths such as /shop or /about.
        </p>
        <div className="border-t border-line pt-4">
          <h2 className="text-lg">Company introduction &amp; USPs</h2>
          <p className="mt-1 text-xs text-ink-soft">Shown directly below the hero: who we are, our vision and what makes the studio different.</p>
        </div>
        <label className="block">
          <span className="eyebrow">Introduction eyebrow</span>
          <input name="introEyebrow" defaultValue={content.introEyebrow} maxLength={80} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Introduction title</span>
          <input name="introTitle" defaultValue={content.introTitle} required minLength={5} maxLength={160} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Introduction text</span>
          <textarea name="introBody" defaultValue={content.introBody} required minLength={20} maxLength={1200} rows={4} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">USPs (one per line: Title | Short text)</span>
          <textarea
            name="usps"
            defaultValue={content.usps.map((item) => `${item.title} | ${item.text}`).join("\n")}
            rows={5}
            placeholder="Clean wax only | Beeswax and natural soy, with no paraffin."
            className="mt-1 w-full border border-line bg-ivory px-3 py-2 font-mono text-xs"
          />
          <span className="mt-1 block text-xs text-ink-soft">Up to 6 lines. Leave a line empty to remove that USP.</span>
        </label>
        <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">
          Save homepage
        </button>
      </form>

      <section className="mt-10">
        <h2 className="text-lg">Preview</h2>
        {/* The storefront hero is dark, so the preview uses its real colours. */}
        <div className="mt-3 bg-[#0f0c0a] p-8 text-[#f4efe6]">
          <p className="text-[0.6875rem] uppercase tracking-[0.18em] text-[#f4efe6]/70">{content.eyebrow}</p>
          <p className="mt-3 font-display text-3xl leading-tight">{content.headline}</p>
          <p className="mt-3 max-w-xl text-sm text-[#f4efe6]/80">{content.subheadline}</p>
          <div className="mt-5 flex flex-wrap gap-3 text-xs">
            <span className="bg-[#f4efe6] px-4 py-2 text-[#0f0c0a]">{content.primaryLabel}</span>
            {content.secondaryLabel ? (
              <span className="border border-[#f4efe6]/40 px-4 py-2">{content.secondaryLabel}</span>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
