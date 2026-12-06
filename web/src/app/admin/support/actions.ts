"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { backWith, field, requireCapabilityPage } from "@/lib/admin-guard";
import { recordAudit } from "@/lib/services/audit";

const STATUSES = ["new", "read", "archived"] as const;
type MessageStatus = (typeof STATUSES)[number];

export async function setSupportStatusAction(formData: FormData) {
  const admin = await requireCapabilityPage("support", "write", "/admin/support");
  const id = field(formData, "id");
  const status = field(formData, "status") as MessageStatus;
  if (!STATUSES.includes(status)) backWith("/admin/support", "error", "Unknown message status.");

  const db = await getDb();
  const message = await db.contact_messages.findOne({ _id: id });
  if (!message) backWith("/admin/support", "error", "That message no longer exists.");
  const m = message as any;

  await db.contact_messages.updateOne({ _id: id }, { $set: { status } });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "support.status_changed",
    entityType: "contact_message",
    entityId: id,
    summary: `${m.email}: ${m.status} → ${status}`,
  });

  revalidatePath("/admin/support");
  backWith("/admin/support", "notice", `Message marked ${status}.`);
}
