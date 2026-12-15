import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, type Store } from "./db";
import { hashPassword } from "./password";
import { createSession } from "./auth";
import { totpAt } from "./totp";
import { clearTestDatabase, restoreEnv, startTestDatabase, stopTestDatabase } from "./test/mongo";
import { loginWithPassword } from "./services/login";
import {
  completeAdminLoginChallenge,
  completeAdminPasswordReset,
  completeLoginChallenge,
  confirmTotpEnrollment,
  createLoginChallenge,
  disableTotp,
  startAdminPasswordReset,
  startTotpEnrollment,
  totpStatus,
  verifySecondFactor,
} from "./services/totp";
import { startPasswordReset } from "./services/password-reset";

/**
 * The second factor runs against a real MongoDB replica set, like the rest of
 * the service suite: the challenge, the secret and the recovery hashes are all
 * documents, so a mock would prove nothing about the flow.
 */

let store: Store;
const savedEnv: Record<string, string | undefined> = {};

beforeAll(async () => {
  savedEnv.MONGODB_URI = process.env.MONGODB_URI;
  savedEnv.MONGODB_DB = process.env.MONGODB_DB;
  savedEnv.BOOTSTRAP_DB = process.env.BOOTSTRAP_DB;
  process.env.BOOTSTRAP_DB = "0";
  store = await startTestDatabase();
}, 120_000);

afterAll(async () => {
  await stopTestDatabase();
  restoreEnv(savedEnv);
});

beforeEach(async () => {
  await clearTestDatabase(store);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PASSWORD = "Staff-Pass-1";

async function createStaff(input: { role?: string; email?: string; verified?: boolean } = {}) {
  const db = await getDb();
  const now = new Date().toISOString();
  const user = {
    _id: `usr_${Math.random().toString(36).slice(2, 10)}`,
    email: input.email ?? "owner@emberandwick.in",
    password_hash: await hashPassword(PASSWORD),
    name: "Test Owner",
    phone: null,
    role: input.role ?? "super_admin",
    created_at: now,
    updated_at: now,
    email_verified_at: input.verified === false ? null : now,
  };
  await db.users.insertOne(user as any);
  return user;
}

async function enableTotp(userId: string, email = "owner@emberandwick.in") {
  const { secret } = await startTotpEnrollment(userId);
  const code = await totpAt(secret);
  const enabled = await confirmTotpEnrollment(userId, code);
  return { secret, ...enabled, email };
}

describe("enrolment", () => {
  it("issues a key but enforces nothing until a code confirms it", async () => {
    const user = await createStaff();
    const started = await startTotpEnrollment(user._id);

    expect(started.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(started.uri).toContain("otpauth://totp/");

    const status = await totpStatus(user._id);
    expect(status).toEqual({ enabled: false, pending: true, recoveryCodesLeft: 0, enabledAt: null });
  });

  it("turns the factor on with a real code and returns recovery codes", async () => {
    const user = await createStaff();
    const { secret } = await startTotpEnrollment(user._id);
    const result = await confirmTotpEnrollment(user._id, await totpAt(secret));

    expect(result.recoveryCodes).toHaveLength(8);
    expect(result.enabledAt).toBeTruthy();

    const status = await totpStatus(user._id);
    expect(status.enabled).toBe(true);
    expect(status.pending).toBe(false);
    expect(status.recoveryCodesLeft).toBe(8);

    // Only hashes are stored: no plain recovery code appears in the document.
    const row = (await store.users.findOne({ _id: user._id })) as any;
    expect(row.totp_secret).toBe(secret);
    expect(row.totp_recovery_hashes).toHaveLength(8);
    for (const plain of result.recoveryCodes) expect(row.totp_recovery_hashes).not.toContain(plain);

    const audit = await store.admin_audit_log.findOne({ action: "totp.enabled" });
    expect(audit).toBeTruthy();
  });

  it("refuses a wrong code and leaves the factor off", async () => {
    const user = await createStaff();
    await startTotpEnrollment(user._id);

    await expect(confirmTotpEnrollment(user._id, "000000")).rejects.toMatchObject({ status: 422 });
    expect((await totpStatus(user._id)).enabled).toBe(false);
  });

  it("is not offered to a customer account", async () => {
    const customer = await createStaff({ role: "customer", email: "shopper@example.com" });
    await expect(startTotpEnrollment(customer._id)).rejects.toMatchObject({ status: 403 });
  });
});

describe("sign-in with a second factor", () => {
  it("returns a challenge instead of a session, and the code finishes sign-in", async () => {
    const user = await createStaff();
    const { secret } = await enableTotp(user._id);

    const first = await loginWithPassword({
      email: user.email,
      password: PASSWORD,
      ip: "203.0.113.10",
      userAgent: "vitest",
      scope: "admin",
    });
    expect(first.secondFactorRequired).toBe(true);
    expect(await store.sessions.countDocuments({ user_id: user._id })).toBe(0);

    const challenge = (first as { challenge: string }).challenge;
    const done = await completeAdminLoginChallenge({
      challenge,
      code: await totpAt(secret),
      userAgent: "vitest",
      ip: "203.0.113.10",
    });
    expect(done.user.email).toBe(user.email);
    expect(done.token.length).toBeGreaterThan(20);
    const session = (await store.sessions.findOne({ user_id: user._id, revoked_at: null })) as any;
    expect(session.scope).toBe("admin");
  });

  it("counts wrong codes and closes the challenge after five", async () => {
    const user = await createStaff();
    await enableTotp(user._id);
    const { challenge } = await createLoginChallenge(store, user._id);

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await expect(
        completeLoginChallenge({ challenge, code: "000000", userAgent: null, ip: "203.0.113.11" }),
      ).rejects.toMatchObject({ status: 401 });
    }
    await expect(
      completeLoginChallenge({ challenge, code: "000000", userAgent: null, ip: "203.0.113.11" }),
    ).rejects.toThrow(/Too many wrong codes/);

    expect(await store.admin_audit_log.countDocuments({ action: "auth.second_factor_locked" })).toBe(1);
    expect(await store.sessions.countDocuments({ user_id: user._id })).toBe(0);

    // Even the right code cannot revive a closed challenge.
    const row = (await store.users.findOne({ _id: user._id })) as any;
    await expect(
      completeLoginChallenge({
        challenge,
        code: await totpAt(row.totp_secret),
        userAgent: null,
        ip: "203.0.113.11",
      }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("lets one recovery code work once", async () => {
    const user = await createStaff();
    const { recoveryCodes } = await enableTotp(user._id);
    const recovery = recoveryCodes[0]!;

    const first = await createLoginChallenge(store, user._id);
    const done = await completeLoginChallenge({
      challenge: first.challenge,
      code: recovery,
      userAgent: null,
      ip: "203.0.113.12",
    });
    expect(done.user.id).toBe(user._id);
    expect((await totpStatus(user._id)).recoveryCodesLeft).toBe(7);

    const second = await createLoginChallenge(store, user._id);
    await expect(
      completeLoginChallenge({ challenge: second.challenge, code: recovery, userAgent: null, ip: "203.0.113.12" }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("rejects an expired challenge", async () => {
    const user = await createStaff();
    await enableTotp(user._id);
    const { challenge } = await createLoginChallenge(store, user._id);
    await store.login_challenges.updateMany({}, { $set: { expires_at: new Date(Date.now() - 1000).toISOString() } });

    await expect(
      completeLoginChallenge({ challenge, code: "000000", userAgent: null, ip: "203.0.113.13" }),
    ).rejects.toThrow(/took too long/);
  });

  it("forces enrolment for a staff account that has no authenticator", async () => {
    const user = await createStaff({ email: "plain@emberandwick.in" });
    const first = await loginWithPassword({
      email: user.email,
      password: PASSWORD,
      ip: "203.0.113.14",
      userAgent: "vitest",
      scope: "admin",
    });
    expect(first.secondFactorRequired).toBe(true);
    expect((first as { enrolmentRequired?: boolean }).enrolmentRequired).toBe(true);
    const secret = (first as { secret?: string }).secret!;
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(await store.sessions.countDocuments({ user_id: user._id })).toBe(0);

    const done = await completeAdminLoginChallenge({
      challenge: (first as { challenge: string }).challenge,
      code: await totpAt(secret),
      userAgent: "vitest",
      ip: "203.0.113.14",
    });
    expect(done.recoveryCodes).toHaveLength(8);
    expect((await totpStatus(user._id)).enabled).toBe(true);
    expect(await store.sessions.countDocuments({ user_id: user._id, revoked_at: null })).toBe(1);
  });

  it("refuses a staff password at the customer sign-in", async () => {
    const user = await createStaff({ email: "both@emberandwick.in" });
    await expect(
      loginWithPassword({
        email: user.email,
        password: PASSWORD,
        ip: "203.0.113.15",
        userAgent: "vitest",
      }),
    ).rejects.toMatchObject({ status: 403, code: "use_admin_login" });
    expect(await store.sessions.countDocuments({ user_id: user._id })).toBe(0);
  });

  it("refuses a customer at the staff sign-in", async () => {
    const customer = await createStaff({ role: "customer", email: "shopper-portal@example.com" });
    await expect(
      loginWithPassword({
        email: customer.email,
        password: PASSWORD,
        ip: "203.0.113.16",
        userAgent: "vitest",
        scope: "admin",
      }),
    ).rejects.toMatchObject({ status: 401 });
  });
});

describe("staff password recovery with the authenticator", () => {
  const NEW_PASSWORD = "New-Staff-Pass-2";

  it("changes the password with a valid app code and ends every session", async () => {
    const user = await createStaff();
    const { secret } = await enableTotp(user._id);
    await createSession(store, user._id, "old-browser");

    const started = await startAdminPasswordReset({ email: user.email, ip: "203.0.113.20" });
    await completeAdminPasswordReset({
      challenge: started.challenge,
      code: await totpAt(secret),
      newPassword: NEW_PASSWORD,
      ip: "203.0.113.20",
    });

    expect(await store.sessions.countDocuments({ user_id: user._id, revoked_at: null })).toBe(0);
    const login = await loginWithPassword({
      email: user.email,
      password: NEW_PASSWORD,
      ip: "203.0.113.20",
      userAgent: "vitest",
      scope: "admin",
    });
    expect(login.secondFactorRequired).toBe(true);
    await expect(
      loginWithPassword({
        email: user.email,
        password: PASSWORD,
        ip: "203.0.113.20",
        userAgent: "vitest",
        scope: "admin",
      }),
    ).rejects.toMatchObject({ status: 401 });
    expect(await store.admin_audit_log.countDocuments({ action: "auth.password_reset" })).toBe(1);
  });

  it("refuses a wrong code and keeps the old password", async () => {
    const user = await createStaff();
    await enableTotp(user._id);
    const started = await startAdminPasswordReset({ email: user.email, ip: "203.0.113.21" });

    await expect(
      completeAdminPasswordReset({
        challenge: started.challenge,
        code: "000000",
        newPassword: NEW_PASSWORD,
        ip: "203.0.113.21",
      }),
    ).rejects.toMatchObject({ status: 401 });

    const login = await loginWithPassword({
      email: user.email,
      password: PASSWORD,
      ip: "203.0.113.21",
      userAgent: "vitest",
      scope: "admin",
    });
    expect(login.secondFactorRequired).toBe(true);
  });

  it("accepts one recovery code once", async () => {
    const user = await createStaff();
    const { recoveryCodes } = await enableTotp(user._id);
    const started = await startAdminPasswordReset({ email: user.email, ip: "203.0.113.22" });
    await completeAdminPasswordReset({
      challenge: started.challenge,
      code: recoveryCodes[0]!,
      newPassword: NEW_PASSWORD,
      ip: "203.0.113.22",
    });

    const again = await startAdminPasswordReset({ email: user.email, ip: "203.0.113.22" });
    await expect(
      completeAdminPasswordReset({
        challenge: again.challenge,
        code: recoveryCodes[0]!,
        newPassword: "Another-Pass-3",
        ip: "203.0.113.22",
      }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("gives the same reply for a customer or a staff account without an authenticator", async () => {
    const customer = await createStaff({ role: "customer", email: "shopper-recover@example.com" });
    const plainStaff = await createStaff({ email: "plain-recover@emberandwick.in" });

    for (const email of [customer.email, plainStaff.email, "nobody@example.com"]) {
      const started = await startAdminPasswordReset({ email, ip: "203.0.113.23" });
      expect(started.challenge).toHaveLength(43);
      await expect(
        completeAdminPasswordReset({
          challenge: started.challenge,
          code: "000000",
          newPassword: NEW_PASSWORD,
          ip: "203.0.113.23",
        }),
      ).rejects.toMatchObject({ status: 401 });
    }
  });

  it("never emails a reset code to a staff account", async () => {
    const user = await createStaff();
    const saved = {
      EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      OTP_FROM_EMAIL: process.env.OTP_FROM_EMAIL,
    };
    process.env.EMAIL_PROVIDER = "resend";
    process.env.RESEND_API_KEY = "re_test";
    process.env.OTP_FROM_EMAIL = "noreply@emberandwick.cv";
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    try {
      const reply = await startPasswordReset({ email: user.email, ip: "203.0.113.24" });
      expect(reply.challengeId).toMatch(/^prst_/);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(await store.password_reset_challenges.countDocuments({})).toBe(0);
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});

describe("turning the factor off", () => {
  it("needs a valid code and ends the other sessions", async () => {
    const user = await createStaff();
    const { secret } = await enableTotp(user._id);

    const current = await createSession(store, user._id, "current-browser");
    const other = await createSession(store, user._id, "old-browser");

    await expect(disableTotp(user._id, "000000")).rejects.toMatchObject({ status: 422 });
    expect((await totpStatus(user._id)).enabled).toBe(true);

    await disableTotp(user._id, await totpAt(secret), current.sessionId);

    const status = await totpStatus(user._id);
    expect(status.enabled).toBe(false);
    expect(status.pending).toBe(false);
    expect(status.recoveryCodesLeft).toBe(0);

    const kept = (await store.sessions.findOne({ _id: current.sessionId })) as any;
    const ended = (await store.sessions.findOne({ _id: other.sessionId })) as any;
    expect(kept.revoked_at).toBeNull();
    expect(ended.revoked_at).not.toBeNull();

    expect(await verifySecondFactor(user._id, await totpAt(secret))).toBe(false);
    expect(await store.admin_audit_log.countDocuments({ action: "totp.disabled" })).toBe(1);
  });
});
