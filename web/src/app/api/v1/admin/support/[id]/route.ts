import { getDb } from "@/lib/db";
import { assertSameOrigin, apiRoute, json } from "@/lib/http";
import { notFound } from "@/lib/errors";
import { requireAdminCapability } from "@/lib/auth";
import { auditActor, insertAuditLog } from "@/lib/services/audit";

/** Permanently removes one contact-form message. Support writers only. */
export const DELETE = apiRoute<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  assertSameOrigin(request);
  const auth = await requireAdminCapability(request, "support");
  const { id } = await params;
  const db = await getDb();

  const message = (await db.contact_messages.findOne({ _id: id })) as
    | { _id: string; email: string; subject: string | null }
    | null;
  if (!message) throw notFound("Message not found.");

  await db.contact_messages.deleteOne({ _id: id });
  await insertAuditLog(db, {
    actor: auditActor(auth),
    action: "support.deleted",
    entityType: "contact_message",
    entityId: id,
    summary: `Deleted support message from ${message.email}: ${message.subject ?? "No subject"}`,
  });

  return json({ ok: true });
});
