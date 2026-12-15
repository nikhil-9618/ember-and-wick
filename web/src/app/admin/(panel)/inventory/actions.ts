"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { backWith, field, intField, optionalField, requireCapabilityPage } from "@/lib/admin-guard";
import { insertInventoryMovement } from "@/lib/services/inventory";
import { recordAudit } from "@/lib/services/audit";
import { alertStockLow } from "@/lib/services/owner-alerts";

/**
 * Stock is never written silently: every adjustment changes the variant and adds
 * a movement row with the reason, the admin and an optional note, so the ledger
 * always explains the number on the product page.
 */
export async function adjustStockAction(formData: FormData) {
  const admin = await requireCapabilityPage("inventory", "write", "/admin/inventory");
  const variantId = field(formData, "variantId");
  const delta = intField(formData, "delta", 0);
  const note = optionalField(formData, "note");

  if (!variantId) backWith("/admin/inventory", "error", "Choose a variant first.");
  if (delta === 0) backWith("/admin/inventory", "error", "Enter a non-zero adjustment.");

  const db = await getDb();
  const variant = await db.product_variants.findOne({ _id: variantId });
  if (!variant) backWith("/admin/inventory", "error", "That variant no longer exists.");
  const v = variant as any;
  if (v.stock + delta < 0) {
    backWith("/admin/inventory", "error", `${v.sku} only has ${v.stock} in stock, so it cannot go down by ${Math.abs(delta)}.`);
  }

  await db.product_variants.updateOne({ _id: variantId }, { $inc: { stock: delta } } as any);
  await insertInventoryMovement(db, {
    variantId,
    delta,
    reason: delta > 0 ? "restock" : "admin_adjustment",
    actor: { type: "admin", id: admin.id },
    referenceType: "manual_adjustment",
    note,
  });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "inventory.adjusted",
    entityType: "variant",
    entityId: variantId,
    summary: `${v.sku}: ${delta > 0 ? "+" : ""}${delta} (now ${v.stock + delta})`,
    detail: { note, previous: v.stock },
  });

  const nextStock = v.stock + delta;
  if (nextStock <= v.low_stock_threshold) {
    const product = await db.products.findOne({ _id: v.product_id });
    await alertStockLow({
      name: (product as any)?.name ?? null,
      variantName: v.name ?? null,
      sku: v.sku,
      stock: nextStock,
      threshold: v.low_stock_threshold,
      by: admin.email,
    });
  }

  revalidatePath("/admin/inventory");
  revalidatePath("/admin/products");
  revalidatePath("/shop");
  backWith("/admin/inventory", "notice", `${v.sku}: ${delta > 0 ? "+" : ""}${delta} applied.`);
}

export async function updateThresholdAction(formData: FormData) {
  const admin = await requireCapabilityPage("inventory", "write", "/admin/inventory");
  const variantId = field(formData, "variantId");
  const threshold = intField(formData, "threshold", 5);
  if (threshold < 0) backWith("/admin/inventory", "error", "The low-stock threshold cannot be negative.");

  const db = await getDb();
  await db.product_variants.updateOne({ _id: variantId }, { $set: { low_stock_threshold: threshold } });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "inventory.threshold_updated",
    entityType: "variant",
    entityId: variantId,
    summary: `Low-stock threshold set to ${threshold}`,
  });

  revalidatePath("/admin/inventory");
  backWith("/admin/inventory", "notice", "Threshold updated.");
}
