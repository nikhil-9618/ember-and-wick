import { getDb, withTransaction } from "../db";
import { ApiError, rateLimited, unauthenticated } from "../errors";
import { hashPassword } from "../password";
import { randomId } from "../crypto";
import { checkRateLimit } from "../rate-limit";
import { EMAIL_UNAVAILABLE_MESSAGE, emailConfigIssue, isOwnerMailbox, sendPasswordResetEmail } from "./email";
import { isStaffRole, roleLabel, type Role } from "../permissions";
import { recordAudit } from "./audit";
import {
  generateOtpCode,
  hashOtpCode,
  isOtpExpired,
  matchesOtp,
  otpExpiryFrom,
  otpAttemptsRemaining,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_SECONDS,
} from "../otp";

export interface PasswordResetChallengeView {
  challengeId: string;
  email: string;
  expiresAt: string;
  expiresInSeconds: number;
}

const GENERIC_CODE_ERROR =
  "That code is not valid or has expired. Request a new code and try again.";

export async function startPasswordReset(input: {
  email: string;
  ip: string;
}): Promise<PasswordResetChallengeView> {
  const db = await getDb();

  const ipLimit = await checkRateLimit(db, `password-reset:ip:${input.ip}`, 10, 60 * 60);
  const emailLimit = await checkRateLimit(db, `password-reset:email:${input.email}`, 5, 60 * 60);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    throw rateLimited("Too many password reset requests. Please wait a little while and try again.");
  }

  const mailIssue = await emailConfigIssue();
  if (mailIssue) {
    console.error("[password-reset] email configuration issue:", mailIssue);
    throw new ApiError("email_not_configured", EMAIL_UNAVAILABLE_MESSAGE, 503);
  }

  const now = new Date();
  const user = (await db.users.findOne({ email: input.email })) as { _id: string; role?: Role } | null;
  const staff = Boolean(user && isStaffRole(user.role as Role));
  // Customer sign-up and reset never use the owner inbox. A staff account
  // recovers with a code sent to its staff address, including the owner inbox,
  // so the reply stays the same for every address.
  if (isOwnerMailbox(input.email) && !staff) {
    return {
      challengeId: randomId("prst"),
      email: input.email,
      expiresAt: otpExpiryFrom(now),
      expiresInSeconds: OTP_TTL_SECONDS,
    };
  }
  const challengeId = randomId("prst");
  const code = generateOtpCode();
  const expiresAt = otpExpiryFrom(now);
  const codeHash = await hashOtpCode(challengeId, code);
  const nowIso = now.toISOString();

  // A new request invalidates every earlier outstanding code for this address.
  await db.password_reset_challenges.updateMany(
    { email: input.email, consumed_at: null },
    { $set: { consumed_at: nowIso } },
  );
  await db.password_reset_challenges.insertOne({
    _id: challengeId,
    user_id: user?._id ?? null,
    email: input.email,
    code_hash: codeHash,
    attempts: 0,
    ip: input.ip,
    issued_at: nowIso,
    expires_at: expiresAt,
    consumed_at: null,
  });

  if (user) {
    try {
      await sendPasswordResetEmail(input.email, code, { allowOwner: staff });
    } catch (error) {
      // Never turn a delivery failure into a different response for a known
      // address: that would let an unauthenticated caller enumerate accounts.
      // The operator sees the provider error in the server log instead.
      console.error(
        "[password-reset] delivery failed:",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }

  // The response is identical whether or not the address belongs to an account.
  // Only a real mailbox receives a code, so this cannot be used to enumerate users.
  return {
    challengeId,
    email: input.email,
    expiresAt,
    expiresInSeconds: OTP_TTL_SECONDS,
  };
}

export async function resetPassword(input: {
  challengeId: string;
  code: string;
  newPassword: string;
  ip: string;
}): Promise<void> {
  const db = await getDb();

  const verifyLimit = await checkRateLimit(db, `password-reset:verify:${input.ip}`, 30, 15 * 60);
  if (!verifyLimit.allowed) {
    throw rateLimited("Too many code attempts. Please wait a few minutes and try again.");
  }

  // The attempt is reserved atomically before the code is compared, so parallel
  // guesses cannot all observe zero attempts. The filter enforces single use,
  // expiry and the attempt ceiling in the same write (EW-06).
  const challenge = (await db.password_reset_challenges.findOneAndUpdate(
    {
      _id: input.challengeId,
      consumed_at: null,
      expires_at: { $gt: new Date().toISOString() },
      attempts: { $lt: OTP_MAX_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  )) as any;
  if (!challenge) {
    throw unauthenticated(GENERIC_CODE_ERROR);
  }

  // An address-scoped bucket stops one inbox being ground down from many
  // addresses or forged client-IP headers.
  const emailLimit = await checkRateLimit(db, `password-reset:verify:email:${challenge.email}`, 20, 15 * 60);
  if (!emailLimit.allowed) {
    throw rateLimited("Too many code attempts. Please wait a few minutes and try again.");
  }

  const submitted = await hashOtpCode(challenge._id, input.code);
  if (!matchesOtp(challenge.code_hash, submitted)) {
    const remaining = otpAttemptsRemaining(challenge.attempts);
    throw unauthenticated(
      remaining > 0
        ? `${GENERIC_CODE_ERROR} ${remaining} attempt${remaining === 1 ? "" : "s"} left.`
        : GENERIC_CODE_ERROR,
    );
  }

  const now = new Date().toISOString();
  const claimed = await db.password_reset_challenges.updateOne(
    { _id: challenge._id, consumed_at: null },
    { $set: { consumed_at: now } },
  );
  if (claimed.modifiedCount === 0) {
    throw unauthenticated(GENERIC_CODE_ERROR);
  }

  if (!challenge.user_id) {
    throw unauthenticated(GENERIC_CODE_ERROR);
  }

  const user = await db.users.findOne({ _id: challenge.user_id });
  if (!user || user.email !== challenge.email) {
    throw unauthenticated(GENERIC_CODE_ERROR);
  }

  const newHash = await hashPassword(input.newPassword);
  await withTransaction(async (tx) => {
    await tx.users.updateOne(
      { _id: user._id },
      {
        $set: {
          password_hash: newHash,
          updated_at: now,
          ...(user.email_verified_at ? {} : { email_verified_at: now }),
        },
      },
    );
    // A reset signs every other device out. The code proved control of the inbox.
    await tx.sessions.updateMany(
      { user_id: user._id, revoked_at: null },
      { $set: { revoked_at: now } },
    );
    await tx.password_reset_challenges.updateMany(
      { email: challenge.email, consumed_at: null },
      { $set: { consumed_at: now } },
    );
  });

  if (isStaffRole(user.role as Role)) {
    await recordAudit({
      actor: { id: user._id, email: user.email },
      action: "auth.password_reset",
      entityType: "user",
      entityId: user._id,
      summary: `Reset the password for ${roleLabel(user.role as Role)} ${user.email} by email code`,
    });
  }
}
