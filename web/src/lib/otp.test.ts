import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Store } from "./db";
import { ApiError } from "./errors";
import { hashOtpCode, otpExpiryFrom, OTP_MAX_ATTEMPTS } from "./otp";
import { resetPassword } from "./services/password-reset";
import { verifySignupOtp } from "./services/signup-otp";
import { clearTestDatabase, restoreEnv, startTestDatabase, stopTestDatabase } from "./test/mongo";

/**
 * EW-06 through the real verification path.
 *
 * `verifySignupOtp` and `resetPassword` reserve an attempt with a single
 * conditional `findOneAndUpdate` before the code is compared, so the ceiling
 * holds under concurrency. These tests run that call against a real MongoDB
 * replica set: the attempt counter, the single-use claim and the session write
 * are the production ones, not a stub.
 */

const CORRECT_CODE = "123456";
const savedEnv: Record<string, string | undefined> = {};
let store: Store;

async function seedUser(id: string, email: string) {
  const now = new Date().toISOString();
  await store.users.insertOne({
    _id: id,
    email,
    password_hash: "not-a-real-hash",
    name: "Aarav Menon",
    phone: null,
    role: "customer",
    created_at: now,
    updated_at: now,
    email_verified_at: null,
  } as any);
}

async function seedChallenge(challengeId: string, userId: string, email: string, expiresAt = otpExpiryFrom()) {
  await store.signup_otp_challenges.insertOne({
    _id: challengeId,
    user_id: userId,
    email,
    code_hash: await hashOtpCode(challengeId, CORRECT_CODE),
    attempts: 0,
    ip: "203.0.113.10",
    issued_at: new Date().toISOString(),
    expires_at: expiresAt,
    consumed_at: null,
  } as any);
}

async function seedResetChallenge(challengeId: string, userId: string, email: string) {
  await store.password_reset_challenges.insertOne({
    _id: challengeId,
    user_id: userId,
    email,
    code_hash: await hashOtpCode(challengeId, CORRECT_CODE),
    attempts: 0,
    ip: "203.0.113.20",
    issued_at: new Date().toISOString(),
    expires_at: otpExpiryFrom(),
    consumed_at: null,
  } as any);
}

async function attempt(challengeId: string, code: string, ip = "198.51.100.5") {
  return verifySignupOtp({ challengeId, code, ip, userAgent: "vitest" });
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (thrown) => thrown,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

beforeAll(async () => {
  for (const name of ["MONGODB_URI", "MONGODB_DB"]) savedEnv[name] = process.env[name];
  store = await startTestDatabase();
}, 120_000);

afterAll(async () => {
  restoreEnv(savedEnv);
  await stopTestDatabase();
}, 60_000);

beforeEach(async () => {
  await clearTestDatabase(store);
});

describe("signup OTP attempts", () => {
  test("a wrong code spends one attempt and reports what is left", async () => {
    await seedUser("usr_otp_one", "otp-one@example.com");
    await seedChallenge("sotp_one", "usr_otp_one", "otp-one@example.com");

    const error = await failure(attempt("sotp_one", "000000"));

    expect(error.status).toBe(401);
    expect(error.message).toBe(
      "That code is not valid. Check the six digits and try again. 4 attempts left.",
    );
    const challenge = (await store.signup_otp_challenges.findOne({ _id: "sotp_one" })) as any;
    expect(challenge.attempts).toBe(1);
    expect(challenge.consumed_at).toBeNull();
    expect(await store.sessions.countDocuments({ user_id: "usr_otp_one" })).toBe(0);
  });

  test("the ceiling stops even the correct code once every attempt is spent", async () => {
    await seedUser("usr_otp_exhaust", "otp-exhaust@example.com");
    await seedChallenge("sotp_exhaust", "usr_otp_exhaust", "otp-exhaust@example.com");

    const messages: string[] = [];
    for (let index = 0; index < OTP_MAX_ATTEMPTS; index += 1) {
      messages.push((await failure(attempt("sotp_exhaust", "999999"))).message);
    }

    expect(messages[0]).toContain("4 attempts left");
    expect(messages[3]).toContain("1 attempt left");
    expect(messages[4]).not.toContain("attempts left");

    const blocked = await failure(attempt("sotp_exhaust", CORRECT_CODE));
    expect(blocked.status).toBe(401);
    expect(blocked.message).toBe(
      "This verification code has expired or can no longer be used. Request a new one.",
    );

    const challenge = (await store.signup_otp_challenges.findOne({ _id: "sotp_exhaust" })) as any;
    expect(challenge.attempts).toBe(OTP_MAX_ATTEMPTS);
    expect(challenge.consumed_at).toBeNull();
    const user = (await store.users.findOne({ _id: "usr_otp_exhaust" })) as any;
    expect(user.email_verified_at).toBeNull();
  });

  test("parallel guesses cannot spend more than the ceiling", async () => {
    await seedUser("usr_otp_race", "otp-race@example.com");
    await seedChallenge("sotp_race", "usr_otp_race", "otp-race@example.com");

    const results = await Promise.allSettled(
      Array.from({ length: OTP_MAX_ATTEMPTS * 2 }, () => attempt("sotp_race", "111111")),
    );
    const messages = results
      .filter((result): result is PromiseRejectedResult => result.status === "rejected")
      .map((result) => (result.reason as ApiError).message);

    expect(messages).toHaveLength(OTP_MAX_ATTEMPTS * 2);
    // Four of the five reservations still had attempts left when they answered;
    // the fifth used the last one ("1 attempt left" is singular).
    expect(messages.filter((message) => /attempts? left/.test(message))).toHaveLength(OTP_MAX_ATTEMPTS - 1);
    expect(
      messages.filter((message) =>
        message.includes("expired or can no longer be used"),
      ),
    ).toHaveLength(OTP_MAX_ATTEMPTS);

    const challenge = (await store.signup_otp_challenges.findOne({ _id: "sotp_race" })) as any;
    expect(challenge.attempts).toBe(OTP_MAX_ATTEMPTS);
  });

  test("the correct code verifies the account, opens a session and is single use", async () => {
    await seedUser("usr_otp_ok", "otp-ok@example.com");
    await seedChallenge("sotp_ok", "usr_otp_ok", "otp-ok@example.com");

    const verified = await attempt("sotp_ok", CORRECT_CODE);

    expect(verified.user.id).toBe("usr_otp_ok");
    expect(verified.token.length).toBeGreaterThanOrEqual(40);
    const user = (await store.users.findOne({ _id: "usr_otp_ok" })) as any;
    expect(user.email_verified_at).toBeTruthy();
    const session = (await store.sessions.findOne({ user_id: "usr_otp_ok" })) as any;
    expect(session.revoked_at).toBeNull();
    const challenge = (await store.signup_otp_challenges.findOne({ _id: "sotp_ok" })) as any;
    expect(challenge.consumed_at).toBeTruthy();

    const replay = await failure(attempt("sotp_ok", CORRECT_CODE));
    expect(replay.message).toBe(
      "This verification code has expired or can no longer be used. Request a new one.",
    );
    expect(await store.sessions.countDocuments({ user_id: "usr_otp_ok" })).toBe(1);
  });

  test("an expired code is refused without spending the correct comparison", async () => {
    await seedUser("usr_otp_old", "otp-old@example.com");
    await seedChallenge(
      "sotp_old",
      "usr_otp_old",
      "otp-old@example.com",
      new Date(Date.now() - 60_000).toISOString(),
    );

    const error = await failure(attempt("sotp_old", CORRECT_CODE));
    expect(error.message).toBe(
      "This verification code has expired or can no longer be used. Request a new one.",
    );
    expect(((await store.users.findOne({ _id: "usr_otp_old" })) as any).email_verified_at).toBeNull();
  });
});

describe("password reset OTP attempts", () => {
  test("a reset code shares the same attempt ceiling and stays unusable afterwards", async () => {
    await seedUser("usr_otp_reset", "otp-reset@example.com");
    await seedResetChallenge("prst_one", "usr_otp_reset", "otp-reset@example.com");

    for (let index = 0; index < OTP_MAX_ATTEMPTS; index += 1) {
      const error = await failure(
        resetPassword({ challengeId: "prst_one", code: "999999", newPassword: "NewPassw0rd!", ip: "198.51.100.9" }),
      );
      expect(error.status).toBe(401);
    }

    const blocked = await failure(
      resetPassword({ challengeId: "prst_one", code: CORRECT_CODE, newPassword: "NewPassw0rd!", ip: "198.51.100.9" }),
    );
    expect(blocked.status).toBe(401);

    const challenge = (await store.password_reset_challenges.findOne({ _id: "prst_one" })) as any;
    expect(challenge.attempts).toBe(OTP_MAX_ATTEMPTS);
    expect(challenge.consumed_at).toBeNull();
    const user = (await store.users.findOne({ _id: "usr_otp_reset" })) as any;
    expect(user.password_hash).toBe("not-a-real-hash");
    expect(await store.sessions.countDocuments({ user_id: "usr_otp_reset" })).toBe(0);
  });
});
