"use server";

import { revalidatePath } from "next/cache";
import { randomId } from "@/lib/crypto";
import { getDb, isDuplicateKeyError } from "@/lib/db";
import { backWith, field, intField, optionalField, requireCapabilityPage } from "@/lib/admin-guard";
import { recordAudit } from "@/lib/services/audit";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export async function createCollectionAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/collections");
  const name = field(formData, "name");
  if (name.length < 2) backWith("/admin/collections", "error", "A collection needs a name of at least 2 characters.");

  const db = await getDb();
  const slug = field(formData, "slug") || slugify(name);
  const id = randomId("cat");
  try {
    await db.categories.insertOne({
      _id: id,
      slug,
      name,
      description: optionalField(formData, "description"),
      image_url: optionalField(formData, "imageUrl"),
      position: intField(formData, "position", 0),
      created_at: new Date().toISOString(),
    } as any);
  } catch (error) {
    if (isDuplicateKeyError(error)) backWith("/admin/collections", "error", `The slug "${slug}" is already used.`);
    throw error;
  }

  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "collection.created",
    entityType: "category",
    entityId: id,
    summary: `Created collection ${name} (/shop?category=${slug})`,
  });

  revalidatePath("/admin/collections");
  revalidatePath("/");
  revalidatePath("/shop");
  backWith("/admin/collections", "notice", `Collection "${name}" created.`);
}

export async function updateCollectionAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/collections");
  const id = field(formData, "id");
  const name = field(formData, "name");
  if (!id || name.length < 2) backWith("/admin/collections", "error", "A collection needs a name of at least 2 characters.");

  const db = await getDb();
  const existing = await db.categories.findOne({ _id: id });
  if (!existing) backWith("/admin/collections", "error", "That collection no longer exists.");

  await db.categories.updateOne(
    { _id: id },
    {
      $set: {
        name,
        description: optionalField(formData, "description"),
        image_url: optionalField(formData, "imageUrl"),
        position: intField(formData, "position", 0),
      },
    },
  );

  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "collection.updated",
    entityType: "category",
    entityId: id,
    summary: `Updated collection ${name}`,
  });

  revalidatePath("/admin/collections");
  revalidatePath("/");
  revalidatePath("/shop");
  backWith("/admin/collections", "notice", `Collection "${name}" updated.`);
}

export async function deleteCollectionAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/collections");
  const id = field(formData, "id");
  const db = await getDb();
  const existing = await db.categories.findOne({ _id: id });
  if (!existing) backWith("/admin/collections", "error", "That collection no longer exists.");

  const products = await db.products.countDocuments({ category_id: id });
  if (products > 0) {
    backWith(
      "/admin/collections",
      "error",
      `Move the ${products} product${products === 1 ? "" : "s"} in this collection before deleting it.`,
    );
  }

  await db.categories.deleteOne({ _id: id });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "collection.deleted",
    entityType: "category",
    entityId: id,
    summary: `Deleted empty collection ${(existing as any).name}`,
  });

  revalidatePath("/admin/collections");
  revalidatePath("/");
  revalidatePath("/shop");
  backWith("/admin/collections", "notice", "Collection deleted.");
}
