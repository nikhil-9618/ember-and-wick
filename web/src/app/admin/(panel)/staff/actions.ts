"use server";

import { revalidatePath } from "next/cache";
import { getDb, isDuplicateKeyError } from "@/lib/db";
import { randomId, randomToken, sha256Hex } from "@/lib/crypto";
import { sendCampaignEmail } from "@/lib/services/email";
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
const SITE = "https://www.emberandwick.cv";
const INVITE_DAYS = 7;

/**
 * A new staff account is not usable until the person proves they own the
 * address. The token is stored as a hash, so a database leak does not hand out a
 * working invitation. If the mail provider is not configured the caller gets the
 * link back and must pass it on through a channel the studio already trusts.
 */
async function issueStaffInvite(
  db: Awaited<ReturnType<typeof getDb>>,
  userId: string,
  email: string,
  name: string,
): Promise<{ link: string; sent: boolean }> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await db.users.updateOne(
    { _id: userId },
    {
      $set: {
        email_verified_at: null,
        staff_invite_token_hash: await sha256Hex(token),
        staff_invite_expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      },
    } as any,
  );

  const link = `${SITE}/admin/verify?token=${token}`;
  try {
    await sendCampaignEmail(email, {
      subject: "Confirm your Ember & Wick staff account",
      text: `Hello ${name},\n\nA staff account was created for ${email}. Open this link to confirm the address and turn the account on:\n\n${link}\n\nThe link expires in ${INVITE_DAYS} days. If you did not expect this, ignore the email.`,
      html: `<p>Hello ${name},</p><p>A staff account was created for <strong>${email}</strong>. Open this link to confirm the address and turn the account on:</p><p><a href="${link}">Confirm staff email</a></p><p>The link expires in ${INVITE_DAYS} days. If you did not expect this, ignore the email.</p>`,
    });
    return { link, sent: true };
  } catch {
    return { link, sent: false };
  }
}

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

  // Granting Super Admin is a second-person decision (EW-03): the request is
  // stored and another Super Admin approves it, so one session cannot create
  // the identity it then uses to approve its own refunds.
  if (role === "super_admin") {
    await db.staff_grants.insertOne({
      _id: randomId("sgr"),
      kind: "create",
      email,
      target_user_id: null,
      name,
      password_hash: await hashPassword(password),
      role: "super_admin",
      status: "pending",
      requested_by: admin.id,
      approved_by: null,
      created_at: now,
      decided_at: null,
    } as any);
    await recordAudit({
      actor: { id: admin.id, email: admin.email },
      action: "staff.grant_requested",
      entityType: "user",
      entityId: null,
      summary: `Requested a new Super Admin account for ${email}`,
    });
    revalidatePath("/admin/staff");
    backWith(
      "/admin/staff",
      "notice",
      `Creating ${email} as Super Admin is waiting for a second Super Admin to approve it.`,
    );
  }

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
      email_verified_at: null,
    } as any);
  } catch (error) {
    if (isDuplicateKeyError(error)) backWith("/admin/staff", "error", "An account with that email already exists.");
    throw error;
  }

  const invite = await issueStaffInvite(db, id, email, name);

  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "staff.created",
    entityType: "user",
    entityId: id,
    summary: `Created ${roleLabel(role!)} account ${email} (awaiting email confirmation)`,
    detail: { invitationEmailSent: invite.sent },
  });

  revalidatePath("/admin/staff");
  backWith(
    "/admin/staff",
    "notice",
    invite.sent
      ? `${name} is created as ${roleLabel(role!)}. A confirmation email went to ${email}. The account turns on after they open the link, then they sign in with the temporary password and set up an authenticator.`
      : `${name} is created as ${roleLabel(role!)}. The email could not be sent. Send this link to ${email} yourself: ${invite.link}`,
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

  if (role === "super_admin" && current !== "super_admin") {
    const now = new Date().toISOString();
    await db.staff_grants.insertOne({
      _id: randomId("sgr"),
      kind: "role",
      email: u.email,
      target_user_id: id,
      name: null,
      password_hash: null,
      role: "super_admin",
      status: "pending",
      requested_by: admin.id,
      approved_by: null,
      created_at: now,
      decided_at: null,
    } as any);
    await recordAudit({
      actor: { id: admin.id, email: admin.email },
      action: "staff.grant_requested",
      entityType: "user",
      entityId: id,
      summary: `Requested Super Admin access for ${u.email}`,
    });
    revalidatePath("/admin/staff");
    backWith(
      "/admin/staff",
      "notice",
      `${u.email} becomes Super Admin after a second Super Admin approves the request.`,
    );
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

export async function approveStaffGrantAction(formData: FormData) {
  const admin = await requireCapabilityPage("staff", "manage", "/admin/staff");
  const id = field(formData, "id");
  const db = await getDb();
  const grant = await db.staff_grants.findOne({ _id: id });
  if (!grant) backWith("/admin/staff", "error", "That request no longer exists.");
  const g = grant as any;
  if (g.status !== "pending") backWith("/admin/staff", "error", "That request was already decided.");
  if (g.requested_by === admin.id) {
    backWith("/admin/staff", "error", "A second Super Admin must approve this request.");
  }

  const now = new Date().toISOString();
  if (g.kind === "create") {
    const existing = await db.users.findOne({ email: g.email });
    if (existing) backWith("/admin/staff", "error", "An account with that email already exists.");
    const createdId = randomId("usr");
    await db.users.insertOne({
      _id: createdId,
      email: g.email,
      password_hash: g.password_hash,
      name: g.name,
      phone: null,
      role: "super_admin",
      created_at: now,
      updated_at: now,
      email_verified_at: null,
    } as any);
    await issueStaffInvite(db, createdId, g.email, g.name ?? "there");
  } else {
    const user = await db.users.findOne({ _id: g.target_user_id });
    if (!user) backWith("/admin/staff", "error", "That account no longer exists.");
    await db.users.updateOne(
      { _id: g.target_user_id },
      { $set: { role: "super_admin", updated_at: now } },
    );
    await db.sessions.updateMany(
      { user_id: g.target_user_id, revoked_at: null },
      { $set: { revoked_at: now } },
    );
  }

  const decided = await db.staff_grants.updateOne(
    { _id: id, status: "pending" },
    { $set: { status: "approved", approved_by: admin.id, decided_at: now } },
  );
  if ((decided as any).modifiedCount !== 1) {
    backWith("/admin/staff", "error", "That request was already decided.");
  }
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "staff.grant_approved",
    entityType: "user",
    entityId: g.target_user_id ?? null,
    summary: `Approved Super Admin for ${g.email}`,
    detail: { requestId: id, kind: g.kind, requested_by: g.requested_by },
  });

  revalidatePath("/admin/staff");
  backWith("/admin/staff", "notice", `${g.email} is now a Super Admin.`);
}

export async function rejectStaffGrantAction(formData: FormData) {
  const admin = await requireCapabilityPage("staff", "manage", "/admin/staff");
  const id = field(formData, "id");
  const db = await getDb();
  const grant = await db.staff_grants.findOne({ _id: id });
  if (!grant) backWith("/admin/staff", "error", "That request no longer exists.");
  const g = grant as any;
  if (g.status !== "pending") backWith("/admin/staff", "error", "That request was already decided.");

  const now = new Date().toISOString();
  await db.staff_grants.updateOne(
    { _id: id, status: "pending" },
    { $set: { status: "rejected", approved_by: admin.id, decided_at: now } },
  );
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "staff.grant_rejected",
    entityType: "user",
    entityId: g.target_user_id ?? null,
    summary: `Rejected Super Admin for ${g.email}`,
    detail: { requestId: id, kind: g.kind },
  });

  revalidatePath("/admin/staff");
  backWith("/admin/staff", "notice", `The request for ${g.email} was rejected.`);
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
