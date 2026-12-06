"use server";

import { revalidatePath } from "next/cache";
import { backWith, field, requireCapabilityPage } from "@/lib/admin-guard";
import { saveHomepage } from "@/lib/services/content";
import { recordAudit } from "@/lib/services/audit";

export async function saveHomepageAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/homepage");
  const headline = field(formData, "headline");
  const subheadline = field(formData, "subheadline");
  if (headline.length < 5) backWith("/admin/homepage", "error", "The headline needs at least 5 characters.");
  if (subheadline.length < 10) backWith("/admin/homepage", "error", "The sub-headline needs at least 10 characters.");

  await saveHomepage({
    eyebrow: field(formData, "eyebrow"),
    headline,
    subheadline,
    primaryLabel: field(formData, "primaryLabel") || "Shop the collection",
    primaryHref: field(formData, "primaryHref") || "/shop",
    secondaryLabel: field(formData, "secondaryLabel"),
    secondaryHref: field(formData, "secondaryHref"),
  });

  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "homepage.updated",
    entityType: "setting",
    entityId: "homepage_content",
    summary: `Homepage hero set to "${headline}"`,
  });

  revalidatePath("/");
  revalidatePath("/admin/homepage");
  backWith("/admin/homepage", "notice", "Homepage updated and live.");
}
