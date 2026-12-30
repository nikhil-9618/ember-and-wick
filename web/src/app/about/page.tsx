import type { Metadata } from "next";
import Link from "next/link";
import { CmsProse } from "@/components/site/cms-prose";
import { getAbout } from "@/lib/services/cms";

export const metadata: Metadata = {
  title: "About us",
  description:
    "Ember & Wick is a small candle studio in Bengaluru pouring beeswax and soy candles with wooden wicks and essential oils. Our story, mission, team and journey.",
  alternates: { canonical: "/about" },
};

export default async function AboutPage() {
  const about = await getAbout();
  const story = about.story.trim();

  return (
    <article className="shell max-w-4xl py-12 md:py-16">
      <p className="eyebrow">{about.eyebrow}</p>
      <h1 className="mt-3 text-4xl md:text-5xl">{about.headline}</h1>
      <p className="mt-5 max-w-2xl text-lg text-sand/70">{about.intro}</p>

      {about.imageUrl ? (
        <div className="relative mt-10 aspect-16/9 overflow-hidden bg-[#171310]">
          {/* Admin-managed image: a plain img accepts both local and uploaded library links. */}
          <img src={about.imageUrl} alt="The Ember & Wick studio" className="h-full w-full object-cover" />
        </div>
      ) : null}

      <section className="mt-12 grid gap-6 border-y border-ivory/12 py-8 md:grid-cols-2">
        <div>
          <h2 className="eyebrow">Our mission</h2>
          <p className="mt-3 leading-relaxed text-sand/70">{about.mission}</p>
        </div>
        <div>
          <h2 className="eyebrow">Our vision</h2>
          <p className="mt-3 leading-relaxed text-sand/70">{about.vision}</p>
        </div>
      </section>

      {story ? (
        <section className="mt-12">
          <h2 className="text-2xl text-ivory md:text-3xl">Our story</h2>
          <CmsProse text={story} className="mt-4 max-w-3xl" />
        </section>
      ) : null}

      {about.achievements.length > 0 ? (
        <section className="mt-12">
          <h2 className="text-2xl text-ivory md:text-3xl">What we are proud of</h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {about.achievements.map((item, index) => (
              <li key={index} className="border border-ivory/12 bg-ivory/[0.03] p-4 text-sm text-sand/70">
                {item}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {about.milestones.length > 0 ? (
        <section className="mt-12">
          <h2 className="text-2xl text-ivory md:text-3xl">Our journey</h2>
          <ol className="mt-6 space-y-6">
            {about.milestones.map((item, index) => (
              <li key={index} className="grid gap-1 border-t border-ivory/12 pt-5 sm:grid-cols-[6rem_1fr] sm:gap-4">
                <span className="font-display text-lg text-clay">{item.year}</span>
                <div>
                  <h3 className="text-lg text-ivory">{item.title}</h3>
                  {item.detail ? <p className="mt-1 text-sm leading-relaxed text-sand/70">{item.detail}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {about.team.length > 0 ? (
        <section className="mt-12">
          <h2 className="text-2xl text-ivory md:text-3xl">The people in the studio</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {about.team.map((member, index) => (
              <div key={index} className="border border-ivory/12 p-5">
                <p className="font-display text-xl text-ivory">{member.name}</p>
                {member.role ? <p className="mt-1 text-xs uppercase tracking-[0.16em] text-clay">{member.role}</p> : null}
                {member.bio ? <p className="mt-3 text-sm leading-relaxed text-sand/70">{member.bio}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-12 flex flex-wrap gap-3 border-t border-ivory/12 pt-8">
        <Link href="/shop" className="bg-ivory px-6 py-3 text-sm text-ink hover:bg-sand">
          Shop the collection
        </Link>
        <Link href="/contact" className="border border-ivory/30 px-6 py-3 text-sm text-ivory hover:border-ivory">
          Contact us
        </Link>
      </div>
    </article>
  );
}
