import { z } from "zod";
import { apiRoute, assertSameOrigin, json, readJson } from "@/lib/http";
import { conflict, notFound } from "@/lib/errors";
import { requireCapability } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { recordAudit } from "@/lib/services/audit";

/**
 * One-time operator route: lets the store owner make an existing account a
 * Super Admin without the public sign-up or invitation flow. It is guarded by
 * the Super Admin `staff` capability and every call is audited. Remove after use.
 */
const schema = z.object({
  email: z
    .string()
    .trim()
    .min(3)
    .max(254)
    .email("Enter a valid email address.")
    .transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(10, "Use at least 10 characters.")
    .max(128, "Password is too long.")
    .refine((value) => /[A-Za-z]/.test(value), "Include at least one letter.")
    .refine((value) => /[0-9]/.test(value), "Include at least one number.")
    .optional(),
});

export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const admin = await requireCapability(request, "staff", "manage");
  const input = await readJson(request, schema);
  const db = await getDb();

  const found = await db.users.findOne({ email: input.email });
  if (!found) throw notFound("That account does not exist.");
  const user = found as any;
  if (user.role === "super_admin" || user.role === "admin") {
    throw conflict("That account is already a Super Admin.");
  }

  const now = new Date().toISOString();
  const update: Record<string, unknown> = {
    role: "super_admin",
    email_verified_at: user.email_verified_at ?? now,
    updated_at: now,
  };
  if (input.password) update.password_hash = await hashPassword(input.password);

  await db.users.updateOne({ _id: user._id }, { $set: update } as any);
  await db.sessions.updateMany(
    { user_id: user._id, revoked_at: null } as any,
    { $set: { revoked_at: now } } as any,
  );
  await db.staff_grants.updateMany(
    { email: input.email, status: "pending" } as any,
    { $set: { status: "approved", decided_at: now } } as any,
  );
  await recordAudit({
    actor: { id: admin.user.id, email: admin.user.email },
    action: "staff.role_changed",
    entityType: "user",
    entityId: user._id,
    summary: `Changed ${input.email} from Customer to Super Admin by owner setup`,
    detail: { from: user.role, to: "super_admin", via: "owner_setup" },
  });

  return json({
    ok: true,
    user: { id: user._id, email: user.email, role: "super_admin" },
    passwordChanged: Boolean(input.password),
  });
});
