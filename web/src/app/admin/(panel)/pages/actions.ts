"use server";

import { revalidatePath } from "next/cache";
import { backWith, field, optionalField, requireCapabilityPage } from "@/lib/admin-guard";
import { deletePageOverride, MANAGED_PAGES, savePage } from "@/lib/services/content";
import { recordAudit } from "@/lib/services/audit";

export async function savePageAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/pages");
  const slug = field(formData, "slug");
  const title = field(formData, "title");
  const body = field(formData, "body");
  const known = MANAGED_PAGES.find((page) => page.slug === slug);

  if (!known) backWith("/admin/pages", "error", "Unknown page.");
  if (title.length < 2) backWith("/admin/pages", "error", "The page needs a title.");
  if (body.length < 20) backWith("/admin/pages", "error", "Write at least a paragraph of content.");

  await savePage({ slug, title, summary: optionalField(formData, "summary"), body });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "page.updated",
    entityType: "page",
    entityId: slug,
    summary: `Updated page ${slug} (${body.length} characters)`,
  });

  revalidatePath(known.publicPath ?? `/pages/${slug}`);
  revalidatePath("/admin/pages");
  backWith("/admin/pages", "notice", `"${title}" published.`);
}

export async function resetPageAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/pages");
  const slug = field(formData, "slug");
  const known = MANAGED_PAGES.find((page) => page.slug === slug);
  if (!known) backWith("/admin/pages", "error", "Unknown page.");

  await deletePageOverride(slug);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "page.reset",
    entityType: "page",
    entityId: slug,
    summary: `Restored the built-in ${slug} page`,
  });

  revalidatePath(known.publicPath ?? `/pages/${slug}`);
  revalidatePath("/admin/pages");
  backWith("/admin/pages", "notice", `"${known.title}" restored to the built-in content.`);
}
