"use server";

import { revalidatePath } from "next/cache";
import { backWith, boolField, field, intField, requireCapabilityPage } from "@/lib/admin-guard";
import { testimonialSchema } from "@/lib/validation";
import { createTestimonial, deleteTestimonial, updateTestimonial } from "@/lib/services/cms";
import { recordAudit } from "@/lib/services/audit";

function readTestimonial(formData: FormData) {
  return testimonialSchema.safeParse({
    authorName: field(formData, "authorName"),
    authorRole: field(formData, "authorRole"),
    company: field(formData, "company"),
    quote: field(formData, "quote"),
    rating: intField(formData, "rating", 5),
    avatarUrl: field(formData, "avatarUrl"),
    position: intField(formData, "position", 0),
    isPublished: boolField(formData, "isPublished"),
  });
}

export async function createTestimonialAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/testimonials");
  const parsed = readTestimonial(formData);
  if (!parsed.success) backWith("/admin/testimonials", "error", parsed.error.issues[0]?.message ?? "Check the fields and try again.");
  const id = await createTestimonial({
    authorName: parsed.data.authorName,
    authorRole: parsed.data.authorRole || null,
    company: parsed.data.company || null,
    quote: parsed.data.quote,
    rating: parsed.data.rating,
    avatarUrl: parsed.data.avatarUrl || null,
    position: parsed.data.position,
    isPublished: parsed.data.isPublished,
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "testimonial.created",
    entityType: "testimonial",
    entityId: id,
    summary: `Added testimonial from "${parsed.data.authorName}"`,
  });
  revalidatePath("/testimonials");
  revalidatePath("/admin/testimonials");
  backWith("/admin/testimonials", "notice", "Testimonial added.");
}

export async function updateTestimonialAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/testimonials");
  const id = field(formData, "id");
  if (!id) backWith("/admin/testimonials", "error", "Choose a testimonial.");
  const parsed = readTestimonial(formData);
  if (!parsed.success) backWith("/admin/testimonials", "error", parsed.error.issues[0]?.message ?? "Check the fields and try again.");
  await updateTestimonial(id, {
    authorName: parsed.data.authorName,
    authorRole: parsed.data.authorRole || null,
    company: parsed.data.company || null,
    quote: parsed.data.quote,
    rating: parsed.data.rating,
    avatarUrl: parsed.data.avatarUrl || null,
    position: parsed.data.position,
    isPublished: parsed.data.isPublished,
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "testimonial.updated",
    entityType: "testimonial",
    entityId: id,
    summary: `Updated testimonial from "${parsed.data.authorName}"`,
  });
  revalidatePath("/testimonials");
  revalidatePath("/admin/testimonials");
  backWith("/admin/testimonials", "notice", "Testimonial saved.");
}

export async function deleteTestimonialAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/testimonials");
  const id = field(formData, "id");
  if (!id) backWith("/admin/testimonials", "error", "Choose a testimonial.");
  await deleteTestimonial(id);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "testimonial.deleted",
    entityType: "testimonial",
    entityId: id,
    summary: `Deleted testimonial ${id}`,
  });
  revalidatePath("/testimonials");
  revalidatePath("/admin/testimonials");
  backWith("/admin/testimonials", "notice", "Testimonial deleted.");
}
