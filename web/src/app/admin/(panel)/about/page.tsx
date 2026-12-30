import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom, requireCapabilityPage } from "@/lib/admin-guard";
import { getAbout } from "@/lib/services/cms";
import { saveAboutAction } from "./actions";

export const metadata: Metadata = { title: "About page", robots: { index: false, follow: false } };

export default async function AdminAboutPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const flash = messageFrom(await searchParams);
  const about = await getAbout();
  const milestones = about.milestones.map((item) => `${item.year} | ${item.title} | ${item.detail}`).join("\n");
  const team = about.team.map((item) => `${item.name} | ${item.role} | ${item.bio}`).join("\n");

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl">About page</h1>
          <p className="mt-1 text-sm text-ink-soft">Company background, mission, vision, journey, achievements and team. Changes publish immediately.</p>
        </div>
        <Link href="/about" className="text-xs text-clay hover:underline">View page →</Link>
      </div>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <form action={saveAboutAction} className="mt-6 space-y-4 border border-line p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="eyebrow">Eyebrow (small line above the title)</span>
            <input name="eyebrow" defaultValue={about.eyebrow} maxLength={80} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="eyebrow">Headline</span>
            <input name="headline" defaultValue={about.headline} required minLength={5} maxLength={160} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
          </label>
        </div>
        <label className="block">
          <span className="eyebrow">Introduction</span>
          <textarea name="intro" defaultValue={about.intro} required minLength={20} maxLength={1200} rows={3} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Main image link</span>
          <input name="imageUrl" defaultValue={about.imageUrl} placeholder="/images/atelier.jpg or /api/v1/media/med_..." maxLength={500} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="eyebrow">Mission</span>
            <textarea name="mission" defaultValue={about.mission} required minLength={10} maxLength={1000} rows={3} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="eyebrow">Vision</span>
            <textarea name="vision" defaultValue={about.vision} required minLength={10} maxLength={1000} rows={3} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
          </label>
        </div>
        <label className="block">
          <span className="eyebrow">Story text</span>
          <textarea name="story" defaultValue={about.story} rows={10} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
          <span className="mt-1 block text-xs text-ink-soft">Blank lines start a new paragraph. Start a line with ## for a heading, or - for a list item.</span>
        </label>
        <label className="block">
          <span className="eyebrow">Achievements (one per line)</span>
          <textarea name="achievements" defaultValue={about.achievements.join("\n")} rows={4} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Journey (one per line: Year | Title | Detail)</span>
          <textarea name="milestones" defaultValue={milestones} rows={5} placeholder="2021 | First pour | One pouring jug and a block of beeswax." className="mt-1 w-full border border-line bg-ivory px-3 py-2 font-mono text-xs" />
        </label>
        <label className="block">
          <span className="eyebrow">Team (one per line: Name | Role | Short bio)</span>
          <textarea name="team" defaultValue={team} rows={5} placeholder="Meera Iyer | Founder | Trained in aromatherapy." className="mt-1 w-full border border-line bg-ivory px-3 py-2 font-mono text-xs" />
        </label>
        <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">Save about page</button>
      </form>
    </div>
  );
}
