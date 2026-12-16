import { getDb } from "../db";
import { ApiError, rateLimited, unauthenticated } from "../errors";
import { fakeVerify, hashPassword, passwordNeedsRehash, verifyPassword } from "../password";
import { checkRateLimit } from "../rate-limit";
import { createSession, touchCartForUser, type SessionUser } from "../auth";
import { isStaffRole, roleLabel, type Role } from "../permissions";
import { createLoginChallenge } from "./totp";
import { recordAudit } from "./audit";

/**
 * Every failed sign-in is an accountability event (SEC-9). The audit write must
 * never replace the generic 401 the caller sees, so a failing log is swallowed.
 */
async function auditLoginFailure(email: string, ip: string, reason: string): Promise<void> {
  try {
    await recordAudit({
      actor: { id: "anonymous", email },
      action: "auth.login_failed",
      entityType: "user",
      summary: `Failed sign-in for ${email}: ${reason}`,
      detail: { ip, reason },
    });
  } catch {
    // Logging is best-effort; the request is already being refused.
  }
}

interface LoginRow {
  _id: string;
  email: string;
  role: Role;
  password_hash: string;
  email_verified_at: string | null;
  totp_enabled_at?: string | null;
}

export type LoginScope = "customer" | "admin";

/**
 * A correct password signs the person in. Staff accounts use the staff portal
 * (`scope: "admin"`): a customer account is refused, and a staff account gets
 * an admin-scoped session with only its email and password. Customer accounts
 * that still have an authenticator on keep the second-factor challenge.
 */
export type LoginResult =
  | {
      secondFactorRequired: true;
      challenge: string;
      expiresAt: string;
      enrolmentRequired?: boolean;
      secret?: string;
      otpauthUri?: string;
    }
  | { secondFactorRequired: false; user: SessionUser; token: string; expiresAt: string; scope: LoginScope };

export async function loginWithPassword(input: {
  email: string;
  password: string;
  ip: string;
  userAgent: string | null;
  scope?: LoginScope;
}): Promise<LoginResult> {
  const db = await getDb();
  const scope: LoginScope = input.scope ?? "customer";

  const ipLimit = await checkRateLimit(db, `login:ip:${input.ip}`, 30, 15 * 60);
  const accountLimit = await checkRateLimit(db, `login:email:${input.email}`, 10, 15 * 60);
  if (!ipLimit.allowed || !accountLimit.allowed) {
    await auditLoginFailure(input.email, input.ip, "rate limited");
    throw rateLimited("Too many sign-in attempts. Please wait a few minutes and try again.");
  }

  const row = (await db.users.findOne({ email: input.email })) as LoginRow | null;

  if (!row) {
    await fakeVerify();
    await auditLoginFailure(input.email, input.ip, "unknown email");
    throw unauthenticated("Email or password is incorrect.");
  }

  const valid = await verifyPassword(input.password, row.password_hash);
  if (!valid) {
    await auditLoginFailure(input.email, input.ip, "wrong password");
    throw unauthenticated("Email or password is incorrect.");
  }

  // Rehash legacy or weaker hashes on a successful login (SEC-5).
  if (passwordNeedsRehash(row.password_hash)) {
    const newHash = await hashPassword(input.password);
    await db.users.updateOne(
      { _id: row._id },
      { $set: { password_hash: newHash, updated_at: new Date().toISOString() } },
    );
  }

  if (!row.email_verified_at) {
    throw new ApiError(
      "email_unverified",
      scope === "admin"
        ? "Confirm your staff email first. Open the confirmation link in your invitation email, then sign in here."
        : "Verify your email address first. Sign up again with this email to get a new verification code.",
      403,
    );
  }

  const staff = isStaffRole(row.role);

  if (scope === "admin") {
    // The same generic message as a wrong password keeps the staff portal from
    // telling a customer that an address exists but is not a staff account.
    if (!staff) throw unauthenticated("Email or password is incorrect.");

    const session = await createSession(db, row._id, input.userAgent, "admin");

    const user = (await db.users.findOne({ _id: row._id })) as any;
    if (!user) throw unauthenticated("This account is no longer available.");

    await recordAudit({
      actor: { id: user._id, email: user.email },
      action: "auth.admin_login",
      entityType: "user",
      entityId: user._id,
      summary: `${roleLabel(user.role)} ${user.email} signed in to the staff portal with email and password`,
    });

    return {
      secondFactorRequired: false,
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        phone: user.phone,
        role: user.role,
        created_at: user.created_at,
      },
      token: session.token,
      expiresAt: session.expiresAt,
      scope: "admin",
    };
  }

  // A staff account must not get a customer session, even with the right
  // password: the panel has its own sign-in and its own cookie.
  if (staff) {
    throw new ApiError("use_admin_login", "This account signs in at the staff portal.", 403);
  }

  if (row.totp_enabled_at) {
    const challenge = await createLoginChallenge(db, row._id);
    return { secondFactorRequired: true, challenge: challenge.challenge, expiresAt: challenge.expiresAt };
  }

  await touchCartForUser(row._id);
  const session = await createSession(db, row._id, input.userAgent);

  const user = (await db.users.findOne({ _id: row._id })) as any;
  if (!user) throw unauthenticated("This account is no longer available.");

  return {
    secondFactorRequired: false,
    user: {
      id: user._id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      role: user.role,
      created_at: user.created_at,
    },
    token: session.token,
    expiresAt: session.expiresAt,
    scope: "customer",
  };
}
