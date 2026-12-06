"use server";

import { revalidatePath } from "next/cache";
import { getDb, isDuplicateKeyError } from "@/lib/db";
import { randomId } from "@/lib/crypto";
import { hashPassword } from "@/lib/password";
import { backWith, field, requireCapabilityPage } from "@/lib/admin-guard";
import { recordAudit } from "@/lib/services/audit";
import {
  ROLE_CATALOGUE,
  normaliseRole,
  roleLabel,
  type Role,
  type StaffRole,
} from "@/lib/permissions";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const STAFF_ROLES = ROLE_CATALOGUE.map((definition) => definition.role);

function staffRole(raw: string): StaffRole | null {
  const value = raw.trim();
  return (STAFF_ROLES as readonly string[]).includes(value) ? (value as StaffRole) : null;
}

/** Every staff role, including the legacy `admin` name of the Super Admin. */
const STAFF_FILTER = { role: { $in: [...STAFF_ROLES, "admin"] } };

export async function createStaffAction(formData: FormData) {
  const admin = await requireCapabilityPage("staff", "manage", "/admin/staff");
  const name = field(formData, "name");
  const email = field(formData, "email").toLowerCase();
  const password = field(formData, "password");
  const role = staffRole(field(formData, "role"));

  if (name.length < 2) backWith("/admin/staff", "error", "Enter the staff member's name.");
  if (!EMAIL.test(email)) backWith("/admin/staff", "error", "Enter a valid email address.");
  if (!role) backWith("/admin/staff", "error", "Choose one of the roles in the permission matrix.");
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
      role: role!,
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
    summary: `Created ${roleLabel(role!)} account ${email}`,
  });

  revalidatePath("/admin/staff");
  backWith(
    "/admin/staff",
    "notice",
    `${name} can now sign in as ${roleLabel(role!)}. Share the temporary password over a secure channel.`,
  );
}

export async function changeStaffRoleAction(formData: FormData) {
  const admin = await requireCapabilityPage("staff", "manage", "/admin/staff");
  const id = field(formData, "id");
  const role = staffRole(field(formData, "role"));

  if (!role) backWith("/admin/staff", "error", "Choose one of the roles in the permission matrix.");
  if (id === admin.id) {
    backWith("/admin/staff", "error", "You cannot change your own role. Ask another Super Admin.");
  }

  const db = await getDb();
  const user = await db.users.findOne({ _id: id });
  if (!user) backWith("/admin/staff", "error", "That account no longer exists.");
  const u = user as any;
  const current = normaliseRole(u.role as Role);
  if (current === role) backWith("/admin/staff", "error", `That account is already ${roleLabel(role!)}.`);

  const superAdmins = await db.users.countDocuments({
    role: { $in: ["super_admin", "admin"] },
  });
  if (current === "super_admin" && superAdmins <= 1) {
    backWith("/admin/staff", "error", "The store needs at least one Super Admin.");
  }

  const now = new Date().toISOString();
  await db.users.updateOne({ _id: id }, { $set: { role: role!, updated_at: now } });
  // A role change is a privilege change, so the account's sessions end and the
  // person signs in again with the new permissions.
  await db.sessions.updateMany(
    { user_id: id, revoked_at: null },
    { $set: { revoked_at: now } },
  );
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "staff.role_changed",
    entityType: "user",
    entityId: id,
    summary: `Changed ${u.email} from ${roleLabel(current as Role)} to ${roleLabel(role!)}`,
    detail: { from: current, to: role },
  });

  revalidatePath("/admin/staff");
  backWith(
    "/admin/staff",
    "notice",
    `${u.email} is now ${roleLabel(role!)} and their sessions were ended.`,
  );
}

export async function revokeStaffSessionsAction(formData: FormData) {
  const admin = await requireCapabilityPage("staff", "manage", "/admin/staff");
  const id = field(formData, "id");

  const db = await getDb();
  const user = await db.users.findOne({ _id: id });
  if (!user) backWith("/admin/staff", "error", "That account no longer exists.");
  if (id === admin.id) {
    backWith("/admin/staff", "error", "Use Sign out to end your own session.");
  }

  const now = new Date().toISOString();
  const result = await db.sessions.updateMany(
    { user_id: id, revoked_at: null },
    { $set: { revoked_at: now } },
  );
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "staff.sessions_revoked",
    entityType: "user",
    entityId: id,
    summary: `Revoked ${result.modifiedCount} session(s) for ${(user as any).email}`,
    detail: { revoked: result.modifiedCount },
  });

  revalidatePath("/admin/staff");
  backWith(
    "/admin/staff",
    "notice",
    `${result.modifiedCount} session(s) for ${(user as any).email} ended. They must sign in again.`,
  );
}

export async function removeStaffAction(formData: FormData) {
  const admin = await requireCapabilityPage("staff", "manage", "/admin/staff");
  const id = field(formData, "id");
  if (id === admin.id) backWith("/admin/staff", "error", "You cannot remove your own access.");

  const db = await getDb();
  const user = await db.users.findOne({ _id: id });
  if (!user) backWith("/admin/staff", "error", "That account no longer exists.");
  const u = user as any;
  const current = normaliseRole(u.role as Role);
  if (current === "customer") backWith("/admin/staff", "error", "That account is already a customer.");

  const superAdmins = await db.users.countDocuments({
    role: { $in: ["super_admin", "admin"] },
  });
  if (current === "super_admin" && superAdmins <= 1) {
    backWith("/admin/staff", "error", "The store needs at least one Super Admin.");
  }

  const now = new Date().toISOString();
  await db.users.updateOne({ _id: id }, { $set: { role: "customer", updated_at: now } });
  await db.sessions.updateMany({ user_id: id, revoked_at: null }, { $set: { revoked_at: now } });
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "staff.demoted",
    entityType: "user",
    entityId: id,
    summary: `Removed ${roleLabel(current as Role)} access from ${u.email}`,
    detail: { from: current, to: "customer" },
  });

  revalidatePath("/admin/staff");
  backWith("/admin/staff", "notice", `${u.email} is a customer again and their sessions were ended.`);
}
