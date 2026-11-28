"use server";

import { revalidatePath } from "next/cache";
import { getDb, isDuplicateKeyError } from "@/lib/db";
import { randomId } from "@/lib/crypto";
import { hashPassword } from "@/lib/password";
import { backWith, field, requireAdminPage } from "@/lib/admin-guard";
import { recordAudit } from "@/lib/services/audit";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function createStaffAction(formData: FormData) {
  const admin = await requireAdminPage("/admin/staff");
  const name = field(formData, "name");
  const email = field(formData, "email").toLowerCase();
  const password = field(formData, "password");

  if (name.length < 2) backWith("/admin/staff", "error", "Enter the staff member's name.");
  if (!EMAIL.test(email)) backWith("/admin/staff", "error", "Enter a valid email address.");
  if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    backWith("/admin/staff", "error", "The temporary password needs 8+ characters with a letter and a number.");
  }

  const db = await getDb();
  const id = randomId("usr");
  const now = new Date().toISOString();
  try {
    await db.users.insertOne({
      _id: id,
      email,
      password_hash: await hashPassword(password),
      name,
      phone: null,
      role: "admin",
      created_at: now,
      updated_at: now,
      email_verified_at: now,
    } as any);
  } catch (error) {
    if (isDuplicateKeyError(error)) backWith("/admin/staff", "error", "An account with that email already exists.");
    throw error;
  }

  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "staff.created",
    entityType: "user",
    entityId: id,
    summary: `Created admin account ${email}`,
  });

  revalidatePath("/admin/staff");
  backWith("/admin/staff", "notice", `${name} can now sign in with admin access. Share the password over a secure channel.`);
}

export async function promoteStaffAction(formData: FormData) {
  const admin = await requireAdminPage("/admin/staff");
  const email = field(formData, "email").toLowerCase();
  if (!EMAIL.test(email)) backWith("/admin/staff", "error", "Enter the email of an existing customer.");

  const db = await getDb();
  const user = await db.users.findOne({ email });
  if (!user) backWith("/admin/staff", "error", "No account uses that email. Create the account first.");
  const u = user as any;
  if (u.role === "admin") backWith("/admin/staff", "error", "That account is already an admin.");

  await db.users.updateOne({ _id: u._id }, { $set: { role: "admin", updated_at: new Date().toISOString() } });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "staff.promoted",
    entityType: "user",
    entityId: u._id,
    summary: `Promoted ${email} to admin`,
  });

  revalidatePath("/admin/staff");
  backWith("/admin/staff", "notice", `${email} is now an admin.`);
}

export async function demoteStaffAction(formData: FormData) {
  const admin = await requireAdminPage("/admin/staff");
  const id = field(formData, "id");
  if (id === admin.id) backWith("/admin/staff", "error", "You cannot remove your own admin access.");

  const db = await getDb();
  const user = await db.users.findOne({ _id: id });
  if (!user) backWith("/admin/staff", "error", "That account no longer exists.");
  const u = user as any;
  if (u.role !== "admin") backWith("/admin/staff", "error", "That account is not an admin.");

  const admins = await db.users.countDocuments({ role: "admin" });
  if (admins <= 1) backWith("/admin/staff", "error", "The store needs at least one admin.");

  await db.users.updateOne({ _id: id }, { $set: { role: "customer", updated_at: new Date().toISOString() } });
  await db.sessions.updateMany({ user_id: id, revoked_at: null }, { $set: { revoked_at: new Date().toISOString() } });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "staff.demoted",
    entityType: "user",
    entityId: id,
    summary: `Removed admin access from ${u.email}`,
  });

  revalidatePath("/admin/staff");
  backWith("/admin/staff", "notice", `${u.email} is a customer again and their sessions were ended.`);
}
