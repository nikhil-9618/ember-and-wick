import { getDb } from "../db";
import type { Store } from "../db";
import { randomToken, sha256Hex, timingSafeEqual } from "../crypto";
import { badRequest, conflict, forbidden, rateLimited, unauthenticated } from "../errors";
import { checkRateLimit } from "../rate-limit";
import { isStaffRole, roleLabel, type Role } from "../permissions";
import { createSession, touchCartForUser, type SessionUser } from "../auth";
import { hashPassword } from "../password";
import {
  generateRecoveryCodes,
  generateTotpSecret,
  normaliseRecoveryCode,
  otpauthUri,
  RECOVERY_CODE_COUNT,
  verifyTotpCode,
} from "../totp";
import { recordAudit } from "./audit";

/**
 * A second factor for staff sign-in (PRD §5).
 *
 * The password alone no longer creates a session for an account with an
 * authenticator: it returns a short-lived challenge, and only a correct 6-digit
 * code (or one unused recovery code) completes the sign-in. Customers are not
 * offered this, so the storefront sign-in stays a single step.
 *
 * The shared secret has to be readable to compute future codes, so it is stored
 * as-is on the user document; recovery codes are stored only as salted hashes
 * and are removed one by one as they are used.
 */

export const LOGIN_CHALLENGE_TTL_SECONDS = 5 * 60;
export const LOGIN_CHALLENGE_MAX_ATTEMPTS = 5;
export const ADMIN_PASSWORD_RESET_TTL_SECONDS = 10 * 60;
export const TOTP_ISSUER = "Ember & Wick";

export interface TotpStatus {
  enabled: boolean;
  /** A secret was issued but no code confirmed it yet. */
  pending: boolean;
  recoveryCodesLeft: number;
  enabledAt: string | null;
}

interface TotpUserRow {
  _id: string;
  email: string;
  role: Role;
  totp_secret?: string | null;
  totp_enabled_at?: string | null;
  totp_recovery_hashes?: string[] | null;
}

async function userRow(userId: string): Promise<TotpUserRow> {
  const db = await getDb();
  const row = (await db.users.findOne({ _id: userId })) as TotpUserRow | null;
  if (!row) throw unauthenticated("This account is no longer available.");
  return row;
}

export async function totpStatus(userId: string): Promise<TotpStatus> {
  const row = await userRow(userId);
  return {
    enabled: Boolean(row.totp_enabled_at),
    pending: Boolean(row.totp_secret) && !row.totp_enabled_at,
    recoveryCodesLeft: Array.isArray(row.totp_recovery_hashes) ? row.totp_recovery_hashes.length : 0,
    enabledAt: row.totp_enabled_at ?? null,
  };
}

/**
 * Issues a new secret for this account and returns the key to type into an app.
 * Nothing is enforced at sign-in until `confirmTotpEnrollment` proves the app
 * produces the right codes.
 */
export async function startTotpEnrollment(userId: string): Promise<{ secret: string; uri: string }> {
  const db = await getDb();
  const row = await userRow(userId);
  if (!isStaffRole(row.role)) throw forbidden("A second factor is available for staff accounts only.");
  if (row.totp_enabled_at) {
    throw conflict("Turn off the current authenticator before you set up a new one.");
  }

  const limit = await checkRateLimit(db, `totp:setup:${userId}`, 5, 60 * 60);
  if (!limit.allowed) throw rateLimited("Too many setup attempts. Try again in a while.");

  const secret = generateTotpSecret();
  await db.users.updateOne(
    { _id: userId },
    {
      $set: {
        totp_secret: secret,
        totp_enabled_at: null,
        totp_recovery_hashes: [],
        updated_at: new Date().toISOString(),
      },
    } as any,
  );

  return { secret, uri: otpauthUri({ secret, account: row.email, issuer: TOTP_ISSUER }) };
}

function hashRecoveryCode(userId: string, code: string): Promise<string> {
  return sha256Hex(`totp:${userId}:${normaliseRecoveryCode(code)}`);
}

/**
 * Turns the factor on, but only with a code from the app. The plain recovery
 * codes are returned here once and never stored.
 */
/**
 * A change to the second factor ends every other session of that account, so a
 * stolen cookie does not stay useful. The session that made the change stays.
 */
async function endOtherSessions(db: Store, userId: string, keepSessionId: string | undefined, at: string) {
  const filter: Record<string, unknown> = { user_id: userId, revoked_at: null };
  if (keepSessionId) filter._id = { $ne: keepSessionId };
  await db.sessions.updateMany(filter as any, { $set: { revoked_at: at } } as any);
}

export async function confirmTotpEnrollment(
  userId: string,
  code: string,
  keepSessionId?: string,
): Promise<{ recoveryCodes: string[]; enabledAt: string }> {
  const db = await getDb();
  const row = await userRow(userId);
  if (!isStaffRole(row.role)) throw forbidden("A second factor is available for staff accounts only.");
  if (!row.totp_secret) throw badRequest("Start the setup again to get a new key.");
  if (row.totp_enabled_at) throw conflict("The authenticator is already on for this account.");

  const limit = await checkRateLimit(db, `totp:confirm:${userId}`, 10, 15 * 60);
  if (!limit.allowed) throw rateLimited("Too many wrong codes. Try again in a few minutes.");

  if (!(await verifyTotpCode(row.totp_secret, code))) {
    throw badRequest("That code is not valid. Check that your phone clock is correct and try the current code.");
  }

  const recoveryCodes = generateRecoveryCodes(RECOVERY_CODE_COUNT);
  const hashes = await Promise.all(recoveryCodes.map((plain) => hashRecoveryCode(userId, plain)));
  const enabledAt = new Date().toISOString();

  const stored = await db.users.updateOne(
    { _id: userId, totp_secret: row.totp_secret, totp_enabled_at: null },
    { $set: { totp_enabled_at: enabledAt, totp_recovery_hashes: hashes, updated_at: enabledAt } } as any,
  );
  if ((stored as any).modifiedCount !== 1) {
    throw conflict("The authenticator setup changed in another tab. Start again.");
  }

  await endOtherSessions(db, userId, keepSessionId, enabledAt);

  await recordAudit({
    actor: { id: userId, email: row.email },
    action: "totp.enabled",
    entityType: "user",
    entityId: userId,
    summary: `Turned on the authenticator second factor for ${roleLabel(row.role)} ${row.email}`,
  });

  return { recoveryCodes, enabledAt };
}

/** A 6-digit code from the app, or one unused recovery code. */
export async function verifySecondFactor(userId: string, code: string): Promise<boolean> {
  const db = await getDb();
  const row = await userRow(userId);
  if (!row.totp_enabled_at || !row.totp_secret) return false;

  const submitted = code.trim();
  if (/^[0-9]{6}$/.test(submitted)) return verifyTotpCode(row.totp_secret, submitted);

  const hashes = Array.isArray(row.totp_recovery_hashes) ? row.totp_recovery_hashes : [];
  if (hashes.length === 0) return false;
  if (normaliseRecoveryCode(submitted).length < 6) return false;
  const hash = await hashRecoveryCode(userId, submitted);
  const match = hashes.find((candidate) => timingSafeEqual(candidate, hash));
  if (!match) return false;

  // A recovery code works once: the update only succeeds while it is still there.
  const removed = await db.users.updateOne(
    { _id: userId, totp_recovery_hashes: match },
    { $pull: { totp_recovery_hashes: match } } as any,
  );
  return (removed as any).modifiedCount === 1;
}

/** Turns the factor off, with proof that the person still holds the factor. */
export async function disableTotp(userId: string, code: string, keepSessionId?: string): Promise<void> {
  const db = await getDb();
  const row = await userRow(userId);
  if (!row.totp_enabled_at) throw badRequest("The authenticator is not on for this account.");

  const limit = await checkRateLimit(db, `totp:disable:${userId}`, 10, 15 * 60);
  if (!limit.allowed) throw rateLimited("Too many wrong codes. Try again in a few minutes.");

  if (!(await verifySecondFactor(userId, code))) {
    throw badRequest("That code is not valid, so the authenticator stays on.");
  }

  const now = new Date().toISOString();
  await db.users.updateOne(
    { _id: userId },
    { $set: { totp_secret: null, totp_enabled_at: null, totp_recovery_hashes: [], updated_at: now } } as any,
  );
  await endOtherSessions(db, userId, keepSessionId, now);
  await recordAudit({
    actor: { id: userId, email: row.email },
    action: "totp.disabled",
    entityType: "user",
    entityId: userId,
    summary: `Turned off the authenticator second factor for ${row.email}`,
  });
}

export interface LoginChallenge {
  challenge: string;
  expiresAt: string;
}

/** The short-lived ticket a correct password earns when the factor is on. */
export async function createLoginChallenge(
  db: Store,
  userId: string,
  scope: "customer" | "admin" = "customer",
): Promise<LoginChallenge> {
  const token = randomToken(32);
  const id = await sha256Hex(`totp-challenge:${token}`);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LOGIN_CHALLENGE_TTL_SECONDS * 1000).toISOString();

  await db.login_challenges.deleteMany({ user_id: userId, expires_at: { $lt: now.toISOString() } } as any);
  await db.login_challenges.insertOne({
    _id: id,
    user_id: userId,
    scope,
    created_at: now.toISOString(),
    expires_at: expiresAt,
    attempts: 0,
    consumed_at: null,
  } as any);

  return { challenge: token, expiresAt };
}

export interface EnrolmentChallenge extends LoginChallenge {
  secret: string;
  uri: string;
}

/**
 * A staff account that has no authenticator yet cannot receive a session. Its
 * correct password earns a challenge that carries a new key; the key is saved
 * on the account only after the app produces a correct code, and the recovery
 * codes are shown once in the same step.
 */
export async function createAdminEnrolmentChallenge(
  db: Store,
  userId: string,
  email: string,
): Promise<EnrolmentChallenge> {
  const token = randomToken(32);
  const id = await sha256Hex(`totp-challenge:${token}`);
  const secret = generateTotpSecret();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LOGIN_CHALLENGE_TTL_SECONDS * 1000).toISOString();

  await db.login_challenges.deleteMany({ user_id: userId, expires_at: { $lt: now.toISOString() } } as any);
  await db.login_challenges.insertOne({
    _id: id,
    user_id: userId,
    scope: "admin",
    secret,
    created_at: now.toISOString(),
    expires_at: expiresAt,
    attempts: 0,
    consumed_at: null,
  } as any);

  return {
    challenge: token,
    expiresAt,
    secret,
    uri: otpauthUri({ secret, account: email, issuer: TOTP_ISSUER }),
  };
}

/** Reads and validates the shared challenge rules; throws the same 401s as before. */
async function openChallenge(db: Store, rawChallenge: string): Promise<{ id: string; row: any }> {
  const id = await sha256Hex(`totp-challenge:${rawChallenge.trim()}`);
  const row = await db.login_challenges.findOne({ _id: id });
  if (!row) throw unauthenticated("Start signing in again.");
  if (row.consumed_at) throw unauthenticated("This sign-in already finished. Start again.");
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.login_challenges.deleteOne({ _id: id });
    throw unauthenticated("That sign-in took too long. Start again.");
  }
  if ((row.attempts ?? 0) >= LOGIN_CHALLENGE_MAX_ATTEMPTS) {
    throw unauthenticated("Too many wrong codes. Start signing in again.");
  }
  return { id, row };
}

/** Counts one wrong code, closes the challenge after the fifth and audits it. */
async function rejectCode(db: Store, id: string, row: any, user: any): Promise<never> {
  const attempts = (row.attempts ?? 0) + 1;
  await db.login_challenges.updateOne({ _id: id, consumed_at: null }, { $set: { attempts } } as any);
  await recordAudit({
    actor: { id: user._id, email: user.email },
    action: "auth.second_factor_failed",
    entityType: "user",
    entityId: user._id,
    summary: `Wrong second-factor code for ${user.email} (attempt ${attempts} of ${LOGIN_CHALLENGE_MAX_ATTEMPTS})`,
  });
  if (attempts >= LOGIN_CHALLENGE_MAX_ATTEMPTS) {
    await recordAudit({
      actor: { id: user._id, email: user.email },
      action: "auth.second_factor_locked",
      entityType: "user",
      entityId: user._id,
      summary: `Five wrong second-factor codes for ${user.email}; the sign-in was closed`,
    });
    throw unauthenticated("Too many wrong codes. Start signing in again.");
  }
  throw unauthenticated(`That code is not valid. ${LOGIN_CHALLENGE_MAX_ATTEMPTS - attempts} attempt(s) left.`);
}

async function consumeChallenge(db: Store, id: string): Promise<void> {
  const consumed = await db.login_challenges.updateOne(
    { _id: id, consumed_at: null },
    { $set: { consumed_at: new Date().toISOString() } } as any,
  );
  if ((consumed as any).modifiedCount !== 1) {
    throw unauthenticated("This sign-in already finished. Start again.");
  }
}

/**
 * Second step of sign-in. The challenge is single use, counts wrong codes and
 * expires after five minutes, so a password alone is never enough.
 */
export async function completeLoginChallenge(input: {
  challenge: string;
  code: string;
  userAgent: string | null;
  ip: string;
}): Promise<{ user: SessionUser; token: string; expiresAt: string }> {
  const db = await getDb();
  const { id, row } = await openChallenge(db, input.challenge);

  // A staff sign-in challenge cannot be exchanged for a storefront session.
  if (row.scope === "admin") {
    throw unauthenticated("This is a staff sign-in. Use the staff portal.");
  }

  const limit = await checkRateLimit(db, `totp:challenge:${input.ip}`, 30, 15 * 60);
  if (!limit.allowed) throw rateLimited("Too many attempts. Please wait a few minutes and try again.");

  const user = (await db.users.findOne({ _id: row.user_id })) as any;
  if (!user) throw unauthenticated("This account is no longer available.");

  if (!(await verifySecondFactor(row.user_id, input.code))) {
    await rejectCode(db, id, row, user);
  }

  await consumeChallenge(db, id);

  await touchCartForUser(user._id);
  const session = await createSession(db, user._id, input.userAgent);

  return {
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
  };
}

export interface AdminPasswordResetStart {
  challenge: string;
  expiresAt: string;
  expiresInSeconds: number;
}

/**
 * Step one of staff password recovery. It never sends an email code: the
 * account recovers with its authenticator app. The reply is identical for an
 * unknown address, a customer and a staff account that has no authenticator
 * yet, so the endpoint does not reveal who is staff.
 */
export async function startAdminPasswordReset(input: {
  email: string;
  ip: string;
}): Promise<AdminPasswordResetStart> {
  const db = await getDb();
  const limit = await checkRateLimit(db, `password-reset:admin:ip:${input.ip}`, 10, 60 * 60);
  if (!limit.allowed) throw rateLimited("Too many attempts. Please wait a little while and try again.");

  const now = new Date();
  const expiresAt = new Date(now.getTime() + ADMIN_PASSWORD_RESET_TTL_SECONDS * 1000).toISOString();
  const generic = (): AdminPasswordResetStart => ({
    challenge: randomToken(32),
    expiresAt,
    expiresInSeconds: ADMIN_PASSWORD_RESET_TTL_SECONDS,
  });

  const user = (await db.users.findOne({ email: input.email })) as any;
  if (!user || !isStaffRole(user.role) || !user.totp_enabled_at || !user.totp_secret) {
    return generic();
  }

  const token = randomToken(32);
  const id = await sha256Hex(`totp-challenge:${token}`);
  await db.login_challenges.deleteMany({ user_id: user._id, expires_at: { $lt: now.toISOString() } } as any);
  await db.login_challenges.insertOne({
    _id: id,
    user_id: user._id,
    scope: "admin_reset",
    created_at: now.toISOString(),
    expires_at: expiresAt,
    attempts: 0,
    consumed_at: null,
  } as any);

  return { challenge: token, expiresAt, expiresInSeconds: ADMIN_PASSWORD_RESET_TTL_SECONDS };
}

/**
 * Step two of staff password recovery. A code from the authenticator app, or one
 * unused recovery code, replaces the password. The challenge is single use,
 * lasts ten minutes and closes after five wrong codes. Every session is ended.
 */
export async function completeAdminPasswordReset(input: {
  challenge: string;
  code: string;
  newPassword: string;
  ip: string;
}): Promise<void> {
  const db = await getDb();
  const { id, row } = await openChallenge(db, input.challenge);
  if (row.scope !== "admin_reset") throw unauthenticated("Start the password recovery again.");

  const limit = await checkRateLimit(db, `password-reset:admin:verify:${input.ip}`, 30, 15 * 60);
  if (!limit.allowed) throw rateLimited("Too many attempts. Please wait a few minutes and try again.");

  const user = (await db.users.findOne({ _id: row.user_id })) as any;
  if (!user || !isStaffRole(user.role) || !user.totp_enabled_at || !user.totp_secret) {
    throw unauthenticated("Start the password recovery again.");
  }

  if (!(await verifySecondFactor(user._id, input.code))) {
    await rejectCode(db, id, row, user);
  }

  await consumeChallenge(db, id);

  const newHash = await hashPassword(input.newPassword);
  const now = new Date().toISOString();
  await db.users.updateOne(
    { _id: user._id },
    { $set: { password_hash: newHash, updated_at: now } } as any,
  );
  await db.sessions.updateMany(
    { user_id: user._id, revoked_at: null } as any,
    { $set: { revoked_at: now } } as any,
  );
  await recordAudit({
    actor: { id: user._id, email: user.email },
    action: "auth.password_reset",
    entityType: "user",
    entityId: user._id,
    summary: `Reset the password for ${roleLabel(user.role)} ${user.email} with the authenticator factor`,
  });
}

export interface AdminLoginResult {
  user: SessionUser;
  token: string;
  expiresAt: string;
  /** Present only when this sign-in also turned the authenticator on. */
  recoveryCodes?: string[];
}

/**
 * The only way to finish a staff sign-in. The challenge is marked for the staff
 * portal, and the session it creates is an admin session, so the panel cookie
 * can never be exchanged for a customer session (or the reverse).
 *
 * A challenge that carries a new key finishes enrolment first: the key is
 * stored only after the app returns a correct code.
 */
export async function completeAdminLoginChallenge(input: {
  challenge: string;
  code: string;
  userAgent: string | null;
  ip: string;
}): Promise<AdminLoginResult> {
  const db = await getDb();
  const { id, row } = await openChallenge(db, input.challenge);
  if (row.scope !== "admin") throw unauthenticated("Start the staff sign-in again.");

  const limit = await checkRateLimit(db, `totp:challenge:${input.ip}`, 30, 15 * 60);
  if (!limit.allowed) throw rateLimited("Too many attempts. Please wait a few minutes and try again.");

  const user = (await db.users.findOne({ _id: row.user_id })) as any;
  if (!user) throw unauthenticated("This account is no longer available.");
  if (!isStaffRole(user.role)) throw forbidden("Admin access required.");

  let recoveryCodes: string[] | undefined;
  const enrolling = typeof row.secret === "string" && !user.totp_enabled_at;

  if (enrolling) {
    if (!(await verifyTotpCode(row.secret, input.code))) {
      await rejectCode(db, id, row, user);
    }

    const codes = generateRecoveryCodes(RECOVERY_CODE_COUNT);
    const hashes = await Promise.all(codes.map((plain) => hashRecoveryCode(user._id, plain)));
    const enabledAt = new Date().toISOString();
    const stored = await db.users.updateOne(
      { _id: user._id, totp_enabled_at: null },
      {
        $set: {
          totp_secret: row.secret,
          totp_enabled_at: enabledAt,
          totp_recovery_hashes: hashes,
          updated_at: enabledAt,
        },
      } as any,
    );
    if ((stored as any).modifiedCount !== 1) {
      throw conflict("The authenticator setup changed in another tab. Start again.");
    }

    await endOtherSessions(db, user._id, undefined, enabledAt);
    await recordAudit({
      actor: { id: user._id, email: user.email },
      action: "totp.enabled",
      entityType: "user",
      entityId: user._id,
      summary: `Turned on the authenticator second factor for ${roleLabel(user.role)} ${user.email} at sign-in`,
    });
    recoveryCodes = codes;
  } else if (!(await verifySecondFactor(user._id, input.code))) {
    await rejectCode(db, id, row, user);
  }

  await consumeChallenge(db, id);
  const session = await createSession(db, user._id, input.userAgent, "admin");

  await recordAudit({
    actor: { id: user._id, email: user.email },
    action: "auth.admin_login",
    entityType: "user",
    entityId: user._id,
    summary: `${roleLabel(user.role)} ${user.email} signed in to the staff portal with a second factor`,
  });

  return {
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
    recoveryCodes,
  };
}
