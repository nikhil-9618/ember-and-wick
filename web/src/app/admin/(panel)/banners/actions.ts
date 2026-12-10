"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { backWith, boolField, field, intField, optionalField, requireCapabilityPage } from "@/lib/admin-guard";
import { createBanner, deleteBanner, updateBanner } from "@/lib/services/content";
import { recordAudit } from "@/lib/services/audit";

export async function createBannerAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/banners");
  const title = field(formData, "title");
  const message = field(formData, "message");
  if (title.length < 2) backWith("/admin/banners", "error", "A banner needs a title.");
  if (message.length < 2) backWith("/admin/banners", "error", "A banner needs a message.");

  const id = await createBanner({
    title,
    message,
    href: optionalField(formData, "href"),
    position: intField(formData, "position", 0),
    isActive: boolField(formData, "isActive"),
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "banner.created",
    entityType: "banner",
    entityId: id,
    summary: `Created banner "${title}"`,
  });

  revalidatePath("/");
  revalidatePath("/admin/banners");
  backWith("/admin/banners", "notice", "Banner created.");
}

export async function updateBannerAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/banners");
  const id = field(formData, "id");
  const title = field(formData, "title");
  const message = field(formData, "message");
  if (!id) backWith("/admin/banners", "error", "Choose a banner.");
  if (title.length < 2 || message.length < 2) backWith("/admin/banners", "error", "Title and message are both required.");

  await updateBanner(id, {
    title,
    message,
    href: optionalField(formData, "href"),
    position: intField(formData, "position", 0),
    isActive: boolField(formData, "isActive"),
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "banner.updated",
    entityType: "banner",
    entityId: id,
    summary: `Updated banner "${title}"`,
  });

  revalidatePath("/");
  revalidatePath("/admin/banners");
  backWith("/admin/banners", "notice", "Banner saved.");
}

export async function toggleBannerAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/banners");
  const id = field(formData, "id");
  const db = await getDb();
  const banner = await db.banners.findOne({ _id: id });
  if (!banner) backWith("/admin/banners", "error", "That banner no longer exists.");
  const b = banner as any;
  const next = b.is_active === 1 ? 0 : 1;

  await updateBanner(id, { isActive: next === 1 });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "banner.toggled",
    entityType: "banner",
    entityId: id,
    summary: `${next === 1 ? "Activated" : "Paused"} banner "${b.title}"`,
  });

  revalidatePath("/");
  revalidatePath("/admin/banners");
  backWith("/admin/banners", "notice", next === 1 ? "Banner is live." : "Banner paused.");
}

export async function deleteBannerAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/banners");
  const id = field(formData, "id");
  const db = await getDb();
  const banner = await db.banners.findOne({ _id: id });
  if (!banner) backWith("/admin/banners", "error", "That banner no longer exists.");

  await deleteBanner(id);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "banner.deleted",
    entityType: "banner",
    entityId: id,
    summary: `Deleted banner "${(banner as any).title}"`,
  });

  revalidatePath("/");
  revalidatePath("/admin/banners");
  backWith("/admin/banners", "notice", "Banner deleted.");
}
