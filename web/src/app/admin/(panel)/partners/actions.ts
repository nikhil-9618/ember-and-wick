"use server";

import { revalidatePath } from "next/cache";
import { backWith, boolField, field, intField, requireCapabilityPage } from "@/lib/admin-guard";
import { partnerSchema } from "@/lib/validation";
import { createPartner, deletePartner, updatePartner, type PartnerKind } from "@/lib/services/cms";
import { recordAudit } from "@/lib/services/audit";

function readPartner(formData: FormData) {
  return partnerSchema.safeParse({
    name: field(formData, "name"),
    kind: field(formData, "kind") || "client",
    logoUrl: field(formData, "logoUrl"),
    websiteUrl: field(formData, "websiteUrl"),
    description: field(formData, "description"),
    position: intField(formData, "position", 0),
    isPublished: boolField(formData, "isPublished"),
  });
}

export async function createPartnerAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/partners");
  const parsed = readPartner(formData);
  if (!parsed.success) backWith("/admin/partners", "error", parsed.error.issues[0]?.message ?? "Check the fields and try again.");
  const id = await createPartner({
    name: parsed.data.name,
    kind: parsed.data.kind as PartnerKind,
    logoUrl: parsed.data.logoUrl || null,
    websiteUrl: parsed.data.websiteUrl || null,
    description: parsed.data.description || null,
    position: parsed.data.position,
    isPublished: parsed.data.isPublished,
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "partner.created",
    entityType: "partner",
    entityId: id,
    summary: `Added ${parsed.data.kind} "${parsed.data.name}"`,
  });
  revalidatePath("/partners");
  revalidatePath("/admin/partners");
  backWith("/admin/partners", "notice", "Partner added.");
}

export async function updatePartnerAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/partners");
  const id = field(formData, "id");
  if (!id) backWith("/admin/partners", "error", "Choose a partner.");
  const parsed = readPartner(formData);
  if (!parsed.success) backWith("/admin/partners", "error", parsed.error.issues[0]?.message ?? "Check the fields and try again.");
  await updatePartner(id, {
    name: parsed.data.name,
    kind: parsed.data.kind as PartnerKind,
    logoUrl: parsed.data.logoUrl || null,
    websiteUrl: parsed.data.websiteUrl || null,
    description: parsed.data.description || null,
    position: parsed.data.position,
    isPublished: parsed.data.isPublished,
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "partner.updated",
    entityType: "partner",
    entityId: id,
    summary: `Updated partner "${parsed.data.name}"`,
  });
  revalidatePath("/partners");
  revalidatePath("/admin/partners");
  backWith("/admin/partners", "notice", "Partner saved.");
}

export async function deletePartnerAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/partners");
  const id = field(formData, "id");
  if (!id) backWith("/admin/partners", "error", "Choose a partner.");
  await deletePartner(id);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "partner.deleted",
    entityType: "partner",
    entityId: id,
    summary: `Deleted partner ${id}`,
  });
  revalidatePath("/partners");
  revalidatePath("/admin/partners");
  backWith("/admin/partners", "notice", "Partner deleted.");
}
