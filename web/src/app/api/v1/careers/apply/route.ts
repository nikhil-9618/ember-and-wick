import { getDb } from "@/lib/db";
import { assertSameOrigin, apiRoute, clientIp, json, readJson } from "@/lib/http";
import { jobApplicationSchema } from "@/lib/validation";
import { badRequest, rateLimited } from "@/lib/errors";
import { checkRateLimit } from "@/lib/rate-limit";
import { createJobApplication, getJobById, listJobApplications } from "@/lib/services/cms";

const MAX_CV_BYTES = 16 * 1024;

export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();

  const limit = await checkRateLimit(db, `careers:${clientIp(request)}`, 5, 60 * 60);
  if (!limit.allowed) throw rateLimited("You have sent several applications. Please try again later.");

  const input = await readJson(request, jobApplicationSchema);
  const job = await getJobById(input.jobId);
  if (!job || job.status !== "open") throw badRequest("That role is no longer open.");

  // One email address may apply once to the same role.
  const existing = await listJobApplications({ jobId: job.id });
  if (existing.some((row) => row.email === input.email.toLowerCase())) {
    throw badRequest("We already have your application for this role. We will write to you.");
  }

  if (input.coverLetter.length > MAX_CV_BYTES) throw badRequest("The cover letter is too long.");

  await createJobApplication({
    jobId: job.id,
    jobTitle: job.title,
    name: input.name,
    email: input.email,
    phone: input.phone,
    portfolioUrl: input.portfolioUrl || null,
    coverLetter: input.coverLetter,
  });

  return json({ ok: true, message: "Thank you for applying. We reply within five business days." }, { status: 201 });
});
