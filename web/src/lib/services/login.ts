import { getDb } from "../db";
import { ApiError, rateLimited, unauthenticated } from "../errors";
import { fakeVerify, verifyPassword } from "../password";
import { checkRateLimit } from "../rate-limit";
import { createSession, touchCartForUser, type SessionUser } from "../auth";
import { createLoginChallenge } from "./totp";

interface LoginRow {
  _id: string;
  password_hash: string;
  email_verified_at: string | null;
  totp_enabled_at?: string | null;
}

/**
 * A correct password either signs the person in, or — when the account has an
 * authenticator — earns a five-minute challenge that only a second-factor code
 * can turn into a session (PRD §5).
 */
export type LoginResult =
  | { secondFactorRequired: true; challenge: string; expiresAt: string }
  | { secondFactorRequired: false; user: SessionUser; token: string; expiresAt: string };

export async function loginWithPassword(input: {
  email: string;
  password: string;
  ip: string;
  userAgent: string | null;
}): Promise<LoginResult> {
  const db = await getDb();

  const ipLimit = await checkRateLimit(db, `login:ip:${input.ip}`, 30, 15 * 60);
  const accountLimit = await checkRateLimit(db, `login:email:${input.email}`, 10, 15 * 60);
  if (!ipLimit.allowed || !accountLimit.allowed) {
    throw rateLimited("Too many sign-in attempts. Please wait a few minutes and try again.");
  }

  const row = (await db.users.findOne({ email: input.email })) as LoginRow | null;

  if (!row) {
    await fakeVerify();
    throw unauthenticated("Email or password is incorrect.");
  }

  const valid = await verifyPassword(input.password, row.password_hash);
  if (!valid) throw unauthenticated("Email or password is incorrect.");

  if (!row.email_verified_at) {
    throw new ApiError(
      "email_unverified",
      "Verify your email address first. Sign up again with this email to get a new verification code.",
      403,
    );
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
  };
}
