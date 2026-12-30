"use server";

import { revalidatePath } from "next/cache";
import { backWith, field, requireCapabilityPage } from "@/lib/admin-guard";
import { getStoreSettings, saveStoreSettings } from "@/lib/services/content";
import { recordAudit } from "@/lib/services/audit";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function saveStoreSettingsAction(formData: FormData) {
  const admin = await requireCapabilityPage("settings", "manage", "/admin/settings");
  const current = await getStoreSettings();
  const supportEmail = field(formData, "supportEmail").toLowerCase();
  if (!EMAIL.test(supportEmail)) backWith("/admin/settings", "error", "Enter a valid support email address.");

  const announcement = field(formData, "announcement").slice(0, 160);
  const supportPhone = field(formData, "supportPhone").slice(0, 40);
  const supportAddress = field(formData, "supportAddress").slice(0, 240) || current.supportAddress;
  const supportHours = field(formData, "supportHours").slice(0, 120);
  const giftNoteTemplate = field(formData, "giftNoteTemplate").slice(0, 1000);

  await saveStoreSettings({
    announcement,
    supportEmail,
    supportPhone,
    supportAddress,
    supportHours,
    giftNoteTemplate: giftNoteTemplate || current.giftNoteTemplate,
  });

  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "settings.updated",
    entityType: "setting",
    entityId: "store_settings",
    summary: `Store settings updated (support ${supportEmail}${announcement ? ", announcement live" : ""})`,
  });

  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");
  backWith("/admin/settings", "notice", "Settings saved.");
}
