"use server";

import { revalidatePath } from "next/cache";
import { backWith, field, requireCapabilityPage } from "@/lib/admin-guard";
import { saveAbout, type AboutMilestone, type AboutTeamMember } from "@/lib/services/cms";
import { recordAudit } from "@/lib/services/audit";

function lines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseMilestones(value: string): AboutMilestone[] {
  return lines(value)
    .map((line) => {
      const [year = "", title = "", ...rest] = line.split("|").map((part) => part.trim());
      return { year: year.slice(0, 20), title: title.slice(0, 120), detail: rest.join(" | ").slice(0, 300) };
    })
    .filter((item) => item.title.length > 0)
    .slice(0, 12);
}

function parseTeam(value: string): AboutTeamMember[] {
  return lines(value)
    .map((line) => {
      const [name = "", role = "", ...rest] = line.split("|").map((part) => part.trim());
      return { name: name.slice(0, 80), role: role.slice(0, 80), bio: rest.join(" | ").slice(0, 300) };
    })
    .filter((item) => item.name.length > 0)
    .slice(0, 16);
}

export async function saveAboutAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/about");
  const headline = field(formData, "headline");
  const intro = field(formData, "intro");
  const mission = field(formData, "mission");
  const vision = field(formData, "vision");
  if (headline.length < 5) backWith("/admin/about", "error", "The headline needs at least 5 characters.");
  if (intro.length < 20) backWith("/admin/about", "error", "The introduction needs at least 20 characters.");
  if (mission.length < 10 || vision.length < 10) backWith("/admin/about", "error", "Add both a mission and a vision.");
  if (field(formData, "story").length > 12000) backWith("/admin/about", "error", "The story is too long. Keep it under 12,000 characters.");

  await saveAbout({
    eyebrow: field(formData, "eyebrow").slice(0, 80),
    headline: headline.slice(0, 160),
    intro: intro.slice(0, 1200),
    imageUrl: field(formData, "imageUrl").slice(0, 500),
    mission: mission.slice(0, 1000),
    vision: vision.slice(0, 1000),
    story: field(formData, "story"),
    achievements: lines(field(formData, "achievements")).map((line) => line.slice(0, 240)),
    milestones: parseMilestones(field(formData, "milestones")),
    team: parseTeam(field(formData, "team")),
  });

  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "about.updated",
    entityType: "setting",
    entityId: "about_content",
    summary: `About page set to "${headline}"`,
  });

  revalidatePath("/about");
  revalidatePath("/admin/about");
  backWith("/admin/about", "notice", "About page updated and live.");
}
