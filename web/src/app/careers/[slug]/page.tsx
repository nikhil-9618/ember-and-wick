import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CareersApplyForm } from "@/components/site/careers-apply-form";
import { CmsProse } from "@/components/site/cms-prose";
import { EMPLOYMENT_LABELS, getJobBySlug } from "@/lib/services/cms";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const job = await getJobBySlug(slug, true).catch(() => null);
  if (!job) return { title: "Careers" };
  return {
    title: `${job.title} — Careers`,
    description: job.description.slice(0, 160),
    alternates: { canonical: `/careers/${job.slug}` },
  };
}

export default async function JobPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const job = await getJobBySlug(slug, true);
  if (!job) notFound();

  return (
    <div className="shell grid max-w-5xl gap-12 py-12 md:py-16 lg:grid-cols-[1fr_26rem]">
      <article>
        <p className="text-xs text-sand/50">
          <Link href="/careers" className="hover:text-ivory">
            Careers
          </Link>{" "}
          / {job.title}
        </p>
        <h1 className="mt-4 text-4xl md:text-5xl">{job.title}</h1>
        <p className="mt-3 text-xs uppercase tracking-[0.16em] text-clay">
          {EMPLOYMENT_LABELS[job.employmentType]}
          {job.department ? ` · ${job.department}` : ""} · {job.location}
        </p>

        <CmsProse text={job.description} className="mt-8" />
        {job.responsibilities ? (
          <section className="mt-8">
            <h2 className="text-2xl text-ivory">What you will do</h2>
            <CmsProse text={job.responsibilities} className="mt-3" />
          </section>
        ) : null}
        {job.requirements ? (
          <section className="mt-8">
            <h2 className="text-2xl text-ivory">What we look for</h2>
            <CmsProse text={job.requirements} className="mt-3" />
          </section>
        ) : null}
      </article>

      <aside>
        <CareersApplyForm jobId={job.id} jobTitle={job.title} />
      </aside>
    </div>
  );
}
