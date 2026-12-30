"use server";

import { revalidatePath } from "next/cache";
import { backWith, field, requireCapabilityPage } from "@/lib/admin-guard";
import { mediaLinkSchema } from "@/lib/validation";
import { createMediaLink, deleteMediaAsset } from "@/lib/services/cms";
import { recordAudit } from "@/lib/services/audit";

export async function addVideoLinkAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/media");
  const parsed = mediaLinkSchema.safeParse({
    name: field(formData, "name"),
    kind: "video",
    url: field(formData, "url"),
    alt: field(formData, "alt"),
  });
  if (!parsed.success) {
    backWith("/admin/media", "error", parsed.error.issues[0]?.message ?? "Check the fields and try again.");
  }
  const asset = await createMediaLink({
    name: parsed.data.name,
    url: parsed.data.url,
    kind: "video",
    alt: parsed.data.alt || null,
    createdBy: admin.id,
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "media.created",
    entityType: "media",
    entityId: asset.id,
    summary: `Added video link "${asset.name}"`,
  });
  revalidatePath("/admin/media");
  backWith("/admin/media", "notice", "Video link added.");
}

export async function deleteMediaAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/media");
  const id = field(formData, "id");
  if (!id) backWith("/admin/media", "error", "Choose an item to delete.");
  await deleteMediaAsset(id);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "media.deleted",
    entityType: "media",
    entityId: id,
    summary: `Deleted media item ${id}`,
  });
  revalidatePath("/admin/media");
  backWith("/admin/media", "notice", "Media item deleted.");
}
