"use server";

import { revalidatePath } from "next/cache";
import { backWith, field, requireCapabilityPage } from "@/lib/admin-guard";
import { saveHomepage, type HomepageUsp } from "@/lib/services/content";
import { recordAudit } from "@/lib/services/audit";

function parseUsps(value: string): HomepageUsp[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [title = "", ...rest] = line.split("|").map((part) => part.trim());
      return { title: title.slice(0, 80), text: rest.join(" | ").slice(0, 240) };
    })
    .filter((item) => item.title.length > 0 && item.text.length > 0)
    .slice(0, 6);
}

export async function saveHomepageAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/homepage");
  const headline = field(formData, "headline");
  const subheadline = field(formData, "subheadline");
  if (headline.length < 5) backWith("/admin/homepage", "error", "The headline needs at least 5 characters.");
  if (subheadline.length < 10) backWith("/admin/homepage", "error", "The sub-headline needs at least 10 characters.");
  const introTitle = field(formData, "introTitle");
  const introBody = field(formData, "introBody");
  if (introTitle.length < 5) backWith("/admin/homepage", "error", "The introduction title needs at least 5 characters.");
  if (introBody.length < 20) backWith("/admin/homepage", "error", "The introduction text needs at least 20 characters.");

  await saveHomepage({
    eyebrow: field(formData, "eyebrow"),
    headline,
    subheadline,
    primaryLabel: field(formData, "primaryLabel") || "Shop the collection",
    primaryHref: field(formData, "primaryHref") || "/shop",
    secondaryLabel: field(formData, "secondaryLabel"),
    secondaryHref: field(formData, "secondaryHref"),
    introEyebrow: field(formData, "introEyebrow"),
    introTitle,
    introBody,
    usps: parseUsps(field(formData, "usps")),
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
