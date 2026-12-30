import type { Metadata } from "next";
import Link from "next/link";
import { messageFrom, requireCapabilityPage } from "@/lib/admin-guard";
import { APPLICATION_STATUS_LABELS, EMPLOYMENT_LABELS, listJobApplications, listJobs, type ApplicationStatus, type EmploymentType, type JobOpening } from "@/lib/services/cms";
import { createJobAction, deleteJobAction, updateApplicationStatusAction, updateJobAction } from "./actions";

export const metadata: Metadata = { title: "Careers", robots: { index: false, follow: false } };

function JobFields({ job }: { job?: JobOpening }) {
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="eyebrow">Job title</span>
          <input name="title" defaultValue={job?.title ?? ""} required minLength={3} maxLength={120} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Link (slug)</span>
          <input name="slug" defaultValue={job?.slug ?? ""} required placeholder="studio-assistant" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Department (optional)</span>
          <input name="department" defaultValue={job?.department ?? ""} maxLength={80} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="eyebrow">Location</span>
          <input name="location" defaultValue={job?.location ?? "Bengaluru, India"} required className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Type</span>
          <select name="employmentType" defaultValue={job?.employmentType ?? "full_time"} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm">
            {(Object.keys(EMPLOYMENT_LABELS) as EmploymentType[]).map((type) => (
              <option key={type} value={type}>{EMPLOYMENT_LABELS[type]}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="eyebrow">Status</span>
          <select name="status" defaultValue={job?.status ?? "open"} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm">
            <option value="open">Open (live)</option>
            <option value="closed">Closed (hidden)</option>
          </select>
        </label>
      </div>
      <label className="block">
        <span className="eyebrow">Role description (shown first on the role page)</span>
        <textarea name="description" defaultValue={job?.description ?? ""} required minLength={20} rows={4} placeholder={"Blank lines start a new paragraph.\n## Heading\n- List item"} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="eyebrow">Responsibilities (optional)</span>
          <textarea name="responsibilities" defaultValue={job?.responsibilities ?? ""} rows={4} placeholder={"- Pour and cure candles\n- Pack orders"} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Requirements (optional)</span>
          <textarea name="requirements" defaultValue={job?.requirements ?? ""} rows={4} placeholder={"- Careful with hands\n- Own transport"} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
        </label>
      </div>
    </>
  );
}

export default async function AdminCareersPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireCapabilityPage("cms", "read");
  const flash = messageFrom(await searchParams);
  const [jobs, applications] = await Promise.all([listJobs(false), listJobApplications()]);
  const open = jobs.filter((job) => job.status === "open").length;
  const fresh = applications.filter((app) => app.status === "new").length;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl">Careers</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Open roles appear on <Link href="/careers" className="text-clay hover:underline">/careers</Link> with an online application form.
          </p>
        </div>
        <p className="text-xs text-ink-soft">{open} open · {jobs.length - open} closed · {fresh} new {fresh === 1 ? "application" : "applications"}</p>
      </div>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <form action={createJobAction} className="mt-6 grid gap-3 border border-line p-4">
        <h2 className="text-lg">New job opening</h2>
        <JobFields />
        <div>
          <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">Add opening</button>
        </div>
      </form>

      <section className="mt-10">
        <h2 className="text-lg">Openings</h2>
        {jobs.length === 0 ? (
          <p className="mt-3 border border-line bg-sand/30 p-5 text-sm text-ink-soft">No openings yet.</p>
        ) : (
          <ul className="mt-4 space-y-5">
            {jobs.map((job) => (
              <li key={job.id} className="border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">{job.title}</p>
                    <p className="text-xs text-ink-soft">
                      /careers/{job.slug} · {EMPLOYMENT_LABELS[job.employmentType]} · {job.status === "open" ? "Open" : "Closed"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {job.status === "open" ? (
                      <Link href={`/careers/${job.slug}`} className="text-xs text-clay hover:underline">View</Link>
                    ) : null}
                    <form action={deleteJobAction}>
                      <input type="hidden" name="id" value={job.id} />
                      <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">Delete</button>
                    </form>
                  </div>
                </div>
                <form action={updateJobAction} className="mt-3 grid gap-2">
                  <input type="hidden" name="id" value={job.id} />
                  <JobFields job={job} />
                  <div>
                    <button type="submit" className="border border-ink px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-sand">Save</button>
                  </div>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-lg">Applications</h2>
        {applications.length === 0 ? (
          <p className="mt-3 border border-line bg-sand/30 p-5 text-sm text-ink-soft">No applications yet.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {applications.map((app) => (
              <li key={app.id} className="border border-line p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{app.name} — {app.jobTitle}</p>
                    <p className="text-xs text-ink-soft">
                      {app.email} · {app.phone} · {new Date(app.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                    </p>
                    {app.portfolioUrl ? (
                      <p className="mt-1 text-xs"><a href={app.portfolioUrl} target="_blank" rel="noopener noreferrer" className="text-clay hover:underline">{app.portfolioUrl}</a></p>
                    ) : null}
                  </div>
                  <form action={updateApplicationStatusAction} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={app.id} />
                    <select name="status" defaultValue={app.status} className="border border-line bg-ivory px-2 py-1 text-xs">
                      {(Object.keys(APPLICATION_STATUS_LABELS) as ApplicationStatus[]).map((status) => (
                        <option key={status} value={status}>{APPLICATION_STATUS_LABELS[status]}</option>
                      ))}
                    </select>
                    <button type="submit" className="border border-ink px-2.5 py-1 text-[0.625rem] uppercase tracking-wider hover:bg-sand">Save</button>
                  </form>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-sm text-ink-soft">{app.coverLetter}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
