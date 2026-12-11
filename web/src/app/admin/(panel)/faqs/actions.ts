"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { backWith, boolField, field, intField, optionalField, requireCapabilityPage } from "@/lib/admin-guard";
import { createFaq, deleteFaq, updateFaq } from "@/lib/services/content";
import { recordAudit } from "@/lib/services/audit";

export async function createFaqAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/faqs");
  const question = field(formData, "question");
  const answer = field(formData, "answer");
  if (question.length < 5) backWith("/admin/faqs", "error", "The question needs at least 5 characters.");
  if (answer.length < 10) backWith("/admin/faqs", "error", "The answer needs at least 10 characters.");

  const id = await createFaq({
    question,
    answer,
    category: optionalField(formData, "category"),
    position: intField(formData, "position", 0),
    isPublished: boolField(formData, "isPublished"),
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "faq.created",
    entityType: "faq",
    entityId: id,
    summary: `Added FAQ "${question.slice(0, 60)}"`,
  });

  revalidatePath("/faq");
  revalidatePath("/account/faqs");
  revalidatePath("/admin/faqs");
  backWith("/admin/faqs", "notice", "FAQ added.");
}

export async function updateFaqAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/faqs");
  const id = field(formData, "id");
  const question = field(formData, "question");
  const answer = field(formData, "answer");
  if (!id) backWith("/admin/faqs", "error", "Choose an FAQ.");
  if (question.length < 5 || answer.length < 10) backWith("/admin/faqs", "error", "Both the question and the answer are required.");

  await updateFaq(id, {
    question,
    answer,
    category: optionalField(formData, "category"),
    position: intField(formData, "position", 0),
    isPublished: boolField(formData, "isPublished"),
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "faq.updated",
    entityType: "faq",
    entityId: id,
    summary: `Updated FAQ "${question.slice(0, 60)}"`,
  });

  revalidatePath("/faq");
  revalidatePath("/account/faqs");
  revalidatePath("/admin/faqs");
  backWith("/admin/faqs", "notice", "FAQ saved.");
}

export async function deleteFaqAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/faqs");
  const id = field(formData, "id");
  const db = await getDb();
  const faq = await db.faqs.findOne({ _id: id });
  if (!faq) backWith("/admin/faqs", "error", "That FAQ no longer exists.");

  await deleteFaq(id);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "faq.deleted",
    entityType: "faq",
    entityId: id,
    summary: `Deleted FAQ "${(faq as any).question.slice(0, 60)}"`,
  });

  revalidatePath("/faq");
  revalidatePath("/account/faqs");
  revalidatePath("/admin/faqs");
  backWith("/admin/faqs", "notice", "FAQ deleted.");
}
