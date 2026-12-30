"use server";

import { revalidatePath } from "next/cache";
import { backWith, field, requireCapabilityPage } from "@/lib/admin-guard";
import { jobOpeningSchema } from "@/lib/validation";
import {
  createJob,
  deleteJob,
  getJobById,
  updateJob,
  updateJobApplicationStatus,
  type ApplicationStatus,
} from "@/lib/services/cms";
import { recordAudit } from "@/lib/services/audit";

function readJob(formData: FormData) {
  return jobOpeningSchema.safeParse({
    slug: field(formData, "slug"),
    title: field(formData, "title"),
    department: field(formData, "department"),
    location: field(formData, "location"),
    employmentType: field(formData, "employmentType") || "full_time",
    description: field(formData, "description"),
    responsibilities: field(formData, "responsibilities"),
    requirements: field(formData, "requirements"),
    status: field(formData, "status") || "open",
  });
}

function firstIssue(result: { success: false; error: { issues: { message: string }[] } }): string {
  return result.error.issues[0]?.message ?? "Check the fields and try again.";
}

export async function createJobAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/careers");
  const parsed = readJob(formData);
  if (!parsed.success) backWith("/admin/careers", "error", firstIssue(parsed));
  try {
    const id = await createJob({
      slug: parsed.data.slug,
      title: parsed.data.title,
      department: parsed.data.department || null,
      location: parsed.data.location,
      employmentType: parsed.data.employmentType,
      description: parsed.data.description,
      responsibilities: parsed.data.responsibilities || null,
      requirements: parsed.data.requirements || null,
      status: parsed.data.status,
    });
    await recordAudit({
      actor: { id: admin.id, email: admin.email },
      action: "job.created",
      entityType: "job_opening",
      entityId: id,
      summary: `Created job opening "${parsed.data.title}" (${parsed.data.status})`,
    });
  } catch (error) {
    backWith("/admin/careers", "error", error instanceof Error ? error.message : "The opening could not be saved.");
  }
  revalidatePath("/careers");
  revalidatePath(`/careers/${parsed.data.slug}`);
  revalidatePath("/admin/careers");
  backWith("/admin/careers", "notice", "Job opening added.");
}

export async function updateJobAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/careers");
  const id = field(formData, "id");
  if (!id) backWith("/admin/careers", "error", "Choose a job opening.");
  const parsed = readJob(formData);
  if (!parsed.success) backWith("/admin/careers", "error", firstIssue(parsed));
  const before = await getJobById(id);
  try {
    await updateJob(id, {
      slug: parsed.data.slug,
      title: parsed.data.title,
      department: parsed.data.department || null,
      location: parsed.data.location,
      employmentType: parsed.data.employmentType,
      description: parsed.data.description,
      responsibilities: parsed.data.responsibilities || null,
      requirements: parsed.data.requirements || null,
      status: parsed.data.status,
    });
    await recordAudit({
      actor: { id: admin.id, email: admin.email },
      action: "job.updated",
      entityType: "job_opening",
      entityId: id,
      summary: `Updated job opening "${parsed.data.title}" (${parsed.data.status})`,
    });
  } catch (error) {
    backWith("/admin/careers", "error", error instanceof Error ? error.message : "The opening could not be saved.");
  }
  revalidatePath("/careers");
  if (before) revalidatePath(`/careers/${before.slug}`);
  revalidatePath(`/careers/${parsed.data.slug}`);
  revalidatePath("/admin/careers");
  backWith("/admin/careers", "notice", "Job opening saved.");
}

export async function deleteJobAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/careers");
  const id = field(formData, "id");
  const before = await getJobById(id);
  if (!before) backWith("/admin/careers", "error", "That job opening no longer exists.");
  await deleteJob(id);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "job.deleted",
    entityType: "job_opening",
    entityId: id,
    summary: `Deleted job opening "${before.title}"`,
  });
  revalidatePath("/careers");
  revalidatePath(`/careers/${before.slug}`);
  revalidatePath("/admin/careers");
  backWith("/admin/careers", "notice", "Job opening deleted.");
}

const APPLICATION_STATUSES: ApplicationStatus[] = ["new", "reviewed", "shortlisted", "rejected"];

export async function updateApplicationStatusAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/careers");
  const id = field(formData, "id");
  const status = field(formData, "status") as ApplicationStatus;
  if (!id || !APPLICATION_STATUSES.includes(status)) {
    backWith("/admin/careers", "error", "Choose a valid application status.");
  }
  await updateJobApplicationStatus(id, status);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "job_application.updated",
    entityType: "job_application",
    entityId: id,
    summary: `Application marked ${status}`,
  });
  revalidatePath("/admin/careers");
  backWith("/admin/careers", "notice", "Application updated.");
}
