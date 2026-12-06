"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { backWith, field, requireCapabilityPage } from "@/lib/admin-guard";
import {
  campaignRecipients,
  createCampaign,
  deleteCampaign,
  SEGMENT_LABELS,
  type Campaign,
} from "@/lib/services/content";
import { emailConfigIssue, sendCampaignEmail } from "@/lib/services/email";
import { recordAudit } from "@/lib/services/audit";

const SEGMENTS = Object.keys(SEGMENT_LABELS) as Campaign["segment"][];

export async function createCampaignAction(formData: FormData) {
  const admin = await requireCapabilityPage("campaigns", "write", "/admin/campaigns");
  const name = field(formData, "name");
  const subject = field(formData, "subject");
  const body = field(formData, "body");
  const segment = field(formData, "segment") as Campaign["segment"];

  if (name.length < 2) backWith("/admin/campaigns", "error", "Give the campaign a name.");
  if (subject.length < 3) backWith("/admin/campaigns", "error", "Give the email a subject.");
  if (body.length < 20) backWith("/admin/campaigns", "error", "Write at least a sentence or two of copy.");
  if (!SEGMENTS.includes(segment)) backWith("/admin/campaigns", "error", "Choose an audience.");

  const id = await createCampaign({ name, subject, body, segment });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "campaign.created",
    entityType: "campaign",
    entityId: id,
    summary: `Drafted campaign "${name}" for ${SEGMENT_LABELS[segment].toLowerCase()}`,
  });

  revalidatePath("/admin/campaigns");
  backWith("/admin/campaigns", "notice", `Campaign "${name}" saved as a draft.`);
}

export async function sendCampaignAction(formData: FormData) {
  const admin = await requireCapabilityPage("campaigns", "write", "/admin/campaigns");
  const id = field(formData, "id");
  const db = await getDb();
  const row = await db.campaigns.findOne({ _id: id });
  if (!row) backWith("/admin/campaigns", "error", "That campaign no longer exists.");
  const campaign = row as any;
  if (campaign.status === "sent") backWith("/admin/campaigns", "error", "This campaign has already been sent.");

  const issue = await emailConfigIssue();
  if (issue) backWith("/admin/campaigns", "error", issue);

  const recipients = await campaignRecipients(campaign.segment);
  if (recipients.length === 0) {
    backWith("/admin/campaigns", "error", "No customer addresses match this audience yet.");
  }

  await db.campaigns.updateOne({ _id: id }, { $set: { status: "sending", error: null } });

  const paragraphs = String(campaign.body)
    .split(/\n{2,}/)
    .map((block: string) => block.trim())
    .filter(Boolean);
  const text = paragraphs.join("\n\n");
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;color:#1b1917;line-height:1.6">${paragraphs
    .map((block: string) => `<p>${block.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br />")}</p>`)
    .join("")}</div>`;

  let sent = 0;
  let failed = 0;
  let lastError: string | null = null;
  for (const email of recipients) {
    try {
      await sendCampaignEmail(email, { subject: campaign.subject, text, html });
      sent += 1;
    } catch (error) {
      failed += 1;
      lastError = error instanceof Error ? error.message : "Delivery failed";
    }
  }

  await db.campaigns.updateOne(
    { _id: id },
    {
      $set: {
        status: sent > 0 ? "sent" : "failed",
        sent_count: sent,
        failed_count: failed,
        error: lastError,
        sent_at: sent > 0 ? new Date().toISOString() : null,
      },
    },
  );
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "campaign.sent",
    entityType: "campaign",
    entityId: id,
    summary: `Sent "${campaign.name}" to ${sent} of ${recipients.length} recipients (${failed} failed)`,
  });

  revalidatePath("/admin/campaigns");
  backWith(
    "/admin/campaigns",
    sent > 0 ? "notice" : "error",
    sent > 0
      ? `Sent to ${sent} recipient${sent === 1 ? "" : "s"}${failed ? `, ${failed} failed` : ""}.`
      : `Delivery failed${lastError ? `: ${lastError}` : ""}.`,
  );
}

export async function deleteCampaignAction(formData: FormData) {
  const admin = await requireCapabilityPage("campaigns", "write", "/admin/campaigns");
  const id = field(formData, "id");
  const db = await getDb();
  const row = await db.campaigns.findOne({ _id: id });
  if (!row) backWith("/admin/campaigns", "error", "That campaign no longer exists.");
  if ((row as any).status === "sent") backWith("/admin/campaigns", "error", "Sent campaigns are kept as a record.");

  await deleteCampaign(id);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "campaign.deleted",
    entityType: "campaign",
    entityId: id,
    summary: `Deleted draft campaign ${(row as any).name}`,
  });

  revalidatePath("/admin/campaigns");
  backWith("/admin/campaigns", "notice", "Draft deleted.");
}

export async function audienceSizeAction(segment: string): Promise<number> {
  await requireCapabilityPage("campaigns", "write", "/admin/campaigns");
  if (!SEGMENTS.includes(segment as Campaign["segment"])) return 0;
  return (await campaignRecipients(segment as Campaign["segment"], 5000)).length;
}
