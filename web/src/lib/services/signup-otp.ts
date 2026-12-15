import { getDb } from "../db";
import { ApiError, rateLimited, unauthenticated } from "../errors";
import { hashPassword } from "../password";
import { randomId } from "../crypto";
import { checkRateLimit } from "../rate-limit";
import { createSession, touchCartForUser, type SessionUser } from "../auth";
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
import { EMAIL_UNAVAILABLE_MESSAGE, emailConfigIssue, isOwnerMailbox, sendVerificationEmail } from "./email";
import { alertNewCustomer } from "./owner-alerts";

export interface SignupChallengeView {
  verificationRequired: true;
  challengeId: string;
  email: string;
  expiresAt: string;
  expiresInSeconds: number;
}

interface ChallengeRow {
  _id: string;
  user_id: string;
  email: string;
  code_hash: string;
  attempts: number;
  expires_at: string;
  consumed_at: string | null;
}

const GENERIC_CODE_ERROR = "That code is not valid. Check the six digits and try again.";

export async function startSignup(input: {
  name: string;
  email: string;
  password: string;
  phone?: string;
  ip: string;
}): Promise<SignupChallengeView> {
  const db = await getDb();

  const ipLimit = await checkRateLimit(db, `register:${input.ip}`, 10, 60 * 60);
  if (!ipLimit.allowed) throw rateLimited("Too many sign-up attempts. Please try again in a little while.");
  const emailLimit = await checkRateLimit(db, `register:email:${input.email}`, 6, 60 * 60);
  if (!emailLimit.allowed) {
    throw rateLimited("Too many verification codes requested for this address. Try again later.");
  }

  const mailIssue = await emailConfigIssue();
  if (mailIssue) {
    // The setting to fix is for the operator on /admin/settings and the server
    // log. A customer gets a plain message with no variable names in it.
    console.error("[signup] email configuration issue:", mailIssue);
    throw new ApiError("email_not_configured", EMAIL_UNAVAILABLE_MESSAGE, 503);
  }

  // The owner inbox is for alerts only. Never create an account there and
  // never send it a sign-up code, including through a plus alias.
  if (isOwnerMailbox(input.email)) {
    throw new ApiError("conflict", "An account with this email already exists. Sign in instead.", 409);
  }

  const existing = (await db.users.findOne({ email: input.email })) as { _id: string; email_verified_at: string | null } | null;

  if (existing?.email_verified_at) {
    throw new ApiError("conflict", "An account with this email already exists. Sign in instead.", 409);
  }

  const now = new Date();
  const phone = input.phone && input.phone.length > 0 ? input.phone : null;
  const passwordHash = await hashPassword(input.password);
  let userId: string;

  if (existing) {
    userId = existing._id;
    await db.users.updateOne(
      { _id: userId },
      { $set: { password_hash: passwordHash, name: input.name, phone, updated_at: now.toISOString() } },
    );
  } else {
    userId = randomId("usr");
    await db.users.insertOne({
      _id: userId,
      email: input.email,
      password_hash: passwordHash,
      name: input.name,
      phone,
      role: "customer",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      email_verified_at: null,
    } as any);
  }

  const challengeId = randomId("sotp");
  const code = generateOtpCode();
  const expiresAt = otpExpiryFrom(now);
  const codeHash = await hashOtpCode(challengeId, code);

  await db.signup_otp_challenges.updateMany(
    { user_id: userId, consumed_at: null },
    { $set: { consumed_at: now.toISOString() } },
  );
  await db.signup_otp_challenges.insertOne({
    _id: challengeId,
    user_id: userId,
    email: input.email,
    code_hash: codeHash,
    attempts: 0,
    ip: input.ip,
    issued_at: now.toISOString(),
    expires_at: expiresAt,
    consumed_at: null,
  } as any);

  try {
    await sendVerificationEmail(input.email, code);
  } catch (error) {
    await db.signup_otp_challenges.deleteOne({ _id: challengeId });
    throw error;
  }

  return {
    verificationRequired: true,
    challengeId,
    email: input.email,
    expiresAt,
    expiresInSeconds: OTP_TTL_SECONDS,
  };
}

export async function verifySignupOtp(input: {
  challengeId: string;
  code: string;
  ip: string;
  userAgent: string | null;
}): Promise<{ user: SessionUser; token: string; expiresAt: string }> {
  const db = await getDb();

  const verifyLimit = await checkRateLimit(db, `signup:verify:${input.ip}`, 30, 15 * 60);
  if (!verifyLimit.allowed) {
    throw rateLimited("Too many code attempts. Please wait a few minutes and try again.");
  }

  // The attempt is reserved atomically before the code is compared, so parallel
  // guesses cannot all observe zero attempts. The filter enforces single use,
  // expiry and the attempt ceiling in the same write (EW-06).
  const challenge = (await db.signup_otp_challenges.findOneAndUpdate(
    {
      _id: input.challengeId,
      consumed_at: null,
      expires_at: { $gt: new Date().toISOString() },
      attempts: { $lt: OTP_MAX_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  )) as unknown as ChallengeRow | null;

  if (!challenge) {
    throw unauthenticated("This verification code has expired or can no longer be used. Request a new one.");
  }

  // An account-scoped bucket stops one address being ground down from many
  // addresses or forged client-IP headers.
  const emailLimit = await checkRateLimit(db, `signup:verify:email:${challenge.email}`, 20, 15 * 60);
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

  const claimed = await db.signup_otp_challenges.updateOne(
    { _id: challenge._id, consumed_at: null },
    { $set: { consumed_at: new Date().toISOString() } },
  );
  if ((claimed as any).modifiedCount === 0) {
    throw unauthenticated("This verification code has already been used. Request a new one.");
  }

  const now = new Date().toISOString();
  const verified = await db.users.updateOne(
    { _id: challenge.user_id, email_verified_at: null },
    { $set: { email_verified_at: now, updated_at: now } },
  );
  if ((verified as any).modifiedCount === 0) {
    await db.users.updateOne({ _id: challenge.user_id }, { $set: { updated_at: now } });
  }

  const user = (await db.users.findOne({ _id: challenge.user_id })) as any;
  if (!user) throw unauthenticated("This account is no longer available.");

  await touchCartForUser(user._id);
  const session = await createSession(db, user._id, input.userAgent);
  if ((verified as any).modifiedCount === 1) {
    await alertNewCustomer({ name: user.name, email: user.email, phone: user.phone ?? null });
  }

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

export async function pruneSignupChallenges(): Promise<void> {
  const db = await getDb();
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  await db.signup_otp_challenges.deleteMany({ expires_at: { $lt: cutoff } } as any);
}
