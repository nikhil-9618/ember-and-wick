import type { Metadata } from "next";
import Link from "next/link";
import { CmsProse } from "@/components/site/cms-prose";
import { EMPLOYMENT_LABELS, listJobs } from "@/lib/services/cms";
import { getPage } from "@/lib/services/content";

export const metadata: Metadata = {
  title: "Careers",
  description: "Work at Ember & Wick. Current job openings, internships and the online application form.",
  alternates: { canonical: "/careers" },
};

const SHIPPED_INTRO =
  "We are a small studio in Bengaluru that pours candles by hand. We hire slowly and train well. Every role starts on the pouring bench, so you learn the craft before you own a process.\n\nWe list full-time roles, part-time roles and internships here. If nothing fits today, write to us with your CV and we will keep it on file.";

export default async function CareersPage() {
  const [jobs, page] = await Promise.all([listJobs(true), getPage("careers")]);
  const intro = page?.body.trim() ? page.body : SHIPPED_INTRO;

  return (
    <div className="shell max-w-4xl py-12 md:py-16">
      <p className="eyebrow">Careers</p>
      <h1 className="mt-3 text-4xl md:text-5xl">{page?.overridden && page.title ? page.title : "Work at the studio."}</h1>
      <CmsProse text={intro} className="mt-5 max-w-2xl" />

      <section className="mt-12">
        <h2 className="text-2xl text-ivory md:text-3xl">Open roles</h2>
        {jobs.length === 0 ? (
          <p className="mt-5 border border-ivory/12 bg-ivory/[0.03] p-6 text-sm text-sand/70">
            There are no open roles right now. Send your CV through our{" "}
            <Link href="/contact" className="text-[#d99055] underline underline-offset-4">
              contact page
            </Link>{" "}
            and we will write when something opens.
          </p>
        ) : (
          <ul className="mt-6 space-y-4">
            {jobs.map((job) => (
              <li key={job.id} className="border border-ivory/12 bg-ivory/[0.03] p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-xl text-ivory">{job.title}</h3>
                  <span className="text-[0.625rem] uppercase tracking-[0.16em] text-clay">
                    {EMPLOYMENT_LABELS[job.employmentType]}
                  </span>
                </div>
                <p className="mt-1 text-xs text-sand/60">
                  {job.department ? `${job.department} · ` : ""}
                  {job.location}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-sand/70">{job.description.split("\n")[0]}</p>
                <Link
                  href={`/careers/${job.slug}`}
                  className="mt-4 inline-block text-xs uppercase tracking-[0.16em] text-clay hover:underline"
                >
                  View role and apply →
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
