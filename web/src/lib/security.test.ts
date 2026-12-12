import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { getDb, type Store } from "./db";
import { createSession, requireCapability, requireUser } from "./auth";
import { hashPassword } from "./password";
import { can, ROLE_CATALOGUE, type Capability, type Need } from "./permissions";
import { MAX_BODY_BYTES, MAX_JSON_DEPTH, readJson } from "./http";
import { clearTestDatabase, restoreEnv, startTestDatabase, stopTestDatabase } from "./test/mongo";
import { loginWithPassword } from "./services/login";
import { GET as healthGET } from "@/app/api/v1/health/route";
import { GET as diagnosticsGET } from "@/app/api/v1/admin/diagnostics/route";

/**
 * Security regression suite.
 *
 * Everything here runs through the real handlers and a real MongoDB replica set:
 * the session lookup, the role check, the audit write and the body parser are the
 * production ones, so a passing test says the guard actually runs.
 */

let store: Store;
const savedEnv: Record<string, string | undefined> = {};

beforeAll(async () => {
  for (const name of ["MONGODB_URI", "MONGODB_DB", "BOOTSTRAP_DB"]) savedEnv[name] = process.env[name];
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

const PASSWORD = "Security-Pass-1";

async function createUser(role = "customer", email = `${role}@example.com`) {
  const now = new Date().toISOString();
  const user = {
    _id: `usr_${Math.random().toString(36).slice(2, 10)}`,
    email,
    password_hash: await hashPassword(PASSWORD),
    name: "Security Test",
    phone: null,
    role,
    created_at: now,
    updated_at: now,
    email_verified_at: now,
  };
  await store.users.insertOne(user as any);
  return user;
}

function bearer(token: string, path = "/api/v1/admin/stats"): Request {
  return new Request(`https://store.test${path}`, {
    headers: { authorization: `Bearer ${token}` },
  });
}

function jsonRequest(path: string, body: string): Request {
  return new Request(`https://store.test${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(body.length) },
    body,
  });
}

describe("public health endpoint", () => {
  it("answers with status only", async () => {
    const response = await healthGET(new Request("https://store.test/api/v1/health"), undefined as never);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});

describe("diagnostic endpoint", () => {
  it("rejects an anonymous caller with 401", async () => {
    const response = await diagnosticsGET(
      new Request("https://store.test/api/v1/admin/diagnostics"),
      undefined as never,
    );
    expect(response.status).toBe(401);
  });

  it("rejects a customer and a non-super-admin with 403", async () => {
    const customer = await createUser("customer", "diag-customer@example.com");
    const customerSession = await createSession(store, customer._id, "vitest");
    const customerResponse = await diagnosticsGET(bearer(customerSession.token), undefined as never);
    expect(customerResponse.status).toBe(403);

    const product = await createUser("product_manager", "diag-product@example.com");
    const productSession = await createSession(store, product._id, "vitest");
    const productResponse = await diagnosticsGET(bearer(productSession.token), undefined as never);
    expect(productResponse.status).toBe(403);
  });

  it("returns operational detail to a Super Admin without echoing secret values", async () => {
    const owner = await createUser("super_admin", "diag-owner@example.com");
    const session = await createSession(store, owner._id, "vitest");

    const response = await diagnosticsGET(bearer(session.token), undefined as never);
    expect(response.status).toBe(200);

    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ status: "ok", database: "ok" });
    expect(text).not.toMatch(/mongodb(\+srv)?:\/\//);
    expect(text).not.toMatch(/replSet|password|api[_-]?key/i);
  });
});

describe("authorization matrix enforcement", () => {
  const CAPABILITIES: Capability[] = [
    "dashboard",
    "products",
    "claims",
    "images",
    "inventory",
    "stock_adjust",
    "orders",
    "order_status",
    "order_cancel",
    "refunds",
    "payments",
    "customers",
    "coupons",
    "campaigns",
    "cms",
    "reports",
    "support",
    "staff",
    "settings",
    "audit_log",
  ];
  const NEEDS: Need[] = ["read", "write", "manage"];

  it("returns 401 without a session", async () => {
    await expect(
      requireCapability(new Request("https://store.test/api/v1/admin/stats"), "dashboard", "read"),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("returns 403 wherever the matrix withholds the need, for every role", async () => {
    let denials = 0;
    for (const role of ROLE_CATALOGUE.map((definition) => definition.role)) {
      const user = await createUser(role, `${role}-matrix@example.com`);
      const session = await createSession(store, user._id, "vitest");

      for (const capability of CAPABILITIES) {
        for (const need of NEEDS) {
          if (can(role, capability, need)) continue;
          denials += 1;
          await expect(
            requireCapability(bearer(session.token), capability, need),
          ).rejects.toMatchObject({ status: 403 });
        }
      }
    }
    // A guard that silently allowed everything would leave this at zero.
    expect(denials).toBeGreaterThan(0);
  });

  it("lets the Super Admin through the same guard", async () => {
    const owner = await createUser("super_admin", "owner-matrix@example.com");
    const session = await createSession(store, owner._id, "vitest");
    const auth = await requireCapability(bearer(session.token), "settings", "manage");
    expect(auth.user.role).toBe("super_admin");
  });
});

describe("session lifecycle", () => {
  it("rejects an expired session", async () => {
    const user = await createUser("customer", "expired@example.com");
    const session = await createSession(store, user._id, "vitest");
    await store.sessions.updateOne(
      { _id: session.sessionId },
      { $set: { expires_at: new Date(Date.now() - 60_000).toISOString() } },
    );
    await expect(requireUser(bearer(session.token))).rejects.toMatchObject({ status: 401 });
  });

  it("rejects a revoked session", async () => {
    const user = await createUser("customer", "revoked@example.com");
    const session = await createSession(store, user._id, "vitest");
    await store.sessions.updateOne(
      { _id: session.sessionId },
      { $set: { revoked_at: new Date().toISOString() } },
    );
    await expect(requireUser(bearer(session.token))).rejects.toMatchObject({ status: 401 });
  });
});

describe("request body limits", () => {
  const schema = z.object({ name: z.string().max(10) });

  it("rejects a body above the byte limit before parsing", async () => {
    const body = JSON.stringify({ name: "x".repeat(MAX_BODY_BYTES) });
    await expect(readJson(jsonRequest("/x", body), schema)).rejects.toMatchObject({ status: 422 });
  });

  it("rejects malformed JSON with the controlled validation error", async () => {
    await expect(readJson(jsonRequest("/x", "{not json"), schema)).rejects.toMatchObject({
      status: 422,
      code: "validation_error",
    });
  });

  it("rejects deeply nested input before a schema sees it", async () => {
    let payload: Record<string, unknown> = { leaf: true };
    for (let index = 0; index < MAX_JSON_DEPTH + 2; index += 1) payload = { inner: payload };
    await expect(readJson(jsonRequest("/x", JSON.stringify(payload)), schema)).rejects.toThrow(
      /nested too deeply/i,
    );
  });

  it("rejects an oversized array instead of letting Zod build one issue per element", async () => {
    const arraySchema = z.object({ items: z.array(z.object({ id: z.number() })).max(10) });
    // Each entry is two JSON nodes, so 3,000 entries pass the 100 KB byte cap
    // but exceed the 5,000-node budget. Zod 4.6.7 is installed; this limit
    // stays as defense in depth.
    const items = Array.from({ length: 3000 }, (_, index) => ({ id: `not-a-number-${index}` }));
    await expect(readJson(jsonRequest("/x", JSON.stringify({ items })), arraySchema)).rejects.toThrow(
      /too complex/i,
    );
  });

  it("still accepts a valid body", async () => {
    await expect(readJson(jsonRequest("/x", JSON.stringify({ name: "ok" })), schema)).resolves.toEqual({
      name: "ok",
    });
  });
});

describe("sign-in rate limit", () => {
  it("returns 429 once the per-account window is full", async () => {
    const user = await createUser("customer", "throttle@example.com");
    let last: unknown = null;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      try {
        await loginWithPassword({
          email: user.email,
          password: "Wrong-Pass-9",
          ip: "198.51.100.7",
          userAgent: "vitest",
        });
      } catch (error) {
        last = error;
      }
    }
    expect(last).toMatchObject({ status: 429 });
  });
});
