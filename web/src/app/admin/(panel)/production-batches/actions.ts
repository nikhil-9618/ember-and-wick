"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { backWith, field, intField, optionalField, requireCapabilityPage } from "@/lib/admin-guard";
import { createBatch, deleteBatch, releaseBatch } from "@/lib/services/content";
import { recordAudit } from "@/lib/services/audit";

export async function createBatchAction(formData: FormData) {
  const admin = await requireCapabilityPage("inventory", "write", "/admin/production-batches");
  const variantId = field(formData, "variantId");
  const quantity = intField(formData, "quantity", 0);
  const pouredOn = field(formData, "pouredOn") || new Date().toISOString().slice(0, 10);
  const cureDays = intField(formData, "cureDays", 7);

  if (!variantId) backWith("/admin/production-batches", "error", "Choose the variant this batch fills.");
  if (quantity <= 0) backWith("/admin/production-batches", "error", "A batch needs a quantity above zero.");
  if (cureDays < 0 || cureDays > 90) backWith("/admin/production-batches", "error", "Cure days must be between 0 and 90.");

  const db = await getDb();
  const variant = await db.product_variants.findOne({ _id: variantId });
  if (!variant) backWith("/admin/production-batches", "error", "That variant no longer exists.");
  const v = variant as any;

  const code =
    field(formData, "code") ||
    `${pouredOn.replace(/-/g, "").slice(2)}-${String(v.sku).slice(0, 12).toUpperCase()}`;

  const id = await createBatch({
    code,
    productId: v.product_id,
    variantId,
    quantity,
    pouredOn,
    cureDays,
    notes: optionalField(formData, "notes"),
  });

  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "batch.created",
    entityType: "production_batch",
    entityId: id,
    summary: `Poured batch ${code}: ${quantity} × ${v.sku}`,
    detail: { quantity, cureDays, pouredOn },
  });

  revalidatePath("/admin/production-batches");
  backWith("/admin/production-batches", "notice", `Batch ${code} recorded.`);
}

export async function releaseBatchAction(formData: FormData) {
  const admin = await requireCapabilityPage("inventory", "write", "/admin/production-batches");
  const id = field(formData, "id");
  if (!id) backWith("/admin/production-batches", "error", "Choose a batch to release.");

  const db = await getDb();
  const batch = await db.production_batches.findOne({ _id: id });
  if (!batch) backWith("/admin/production-batches", "error", "That batch no longer exists.");
  const b = batch as any;

  try {
    await releaseBatch(id, { id: admin.id, email: admin.email });
  } catch (error) {
    backWith("/admin/production-batches", "error", error instanceof Error ? error.message : "Could not release the batch.");
  }

  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "batch.released",
    entityType: "production_batch",
    entityId: id,
    summary: `Released batch ${b.code} (${b.quantity} units) to stock`,
  });

  revalidatePath("/admin/production-batches");
  revalidatePath("/admin/inventory");
  revalidatePath("/shop");
  backWith("/admin/production-batches", "notice", `Batch ${b.code} added to stock.`);
}

export async function deleteBatchAction(formData: FormData) {
  const admin = await requireCapabilityPage("inventory", "write", "/admin/production-batches");
  const id = field(formData, "id");
  const db = await getDb();
  const batch = await db.production_batches.findOne({ _id: id });
  if (!batch) backWith("/admin/production-batches", "error", "That batch no longer exists.");
  const b = batch as any;
  if (b.status === "released") {
    backWith("/admin/production-batches", "error", "A released batch stays in the record. Adjust stock in Inventory instead.");
  }

  await deleteBatch(id);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "batch.deleted",
    entityType: "production_batch",
    entityId: id,
    summary: `Deleted batch ${b.code}`,
  });

  revalidatePath("/admin/production-batches");
  backWith("/admin/production-batches", "notice", "Batch deleted.");
}
