import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Store } from "./db";
import { ApiError } from "./errors";
import { can } from "./permissions";
import { claimReference } from "./claims";
import { assertClaimAmount, decideClaim, listClaims, submitClaim } from "./services/claims";
import { clearTestDatabase, restoreEnv, startTestDatabase, stopTestDatabase } from "./test/mongo";

/**
 * The claims workflow — PRD §5 `claims` row — against a real MongoDB replica set.
 *
 * `submitClaim` and `decideClaim` are the service calls behind the admin claims
 * route and decision route, so this exercises the real collection, the unique
 * `request_key` index, the audit trail and the conditional status claim that
 * stops a claim being decided twice. The permission matrix is asserted directly
 * because that is what the routes check before reaching the service.
 */

let store: Store;
let seq = 0;
const savedEnv: Record<string, string | undefined> = {};

const actor = () => ({ id: `usr_staff_${++seq}`, email: `staff${seq}@emberandwick.in` });

function submitAs(
  submitted: { id: string; email: string },
  overrides: Partial<Parameters<typeof submitClaim>[0]> = {},
) {
  return submitClaim({
    type: "damaged_stock",
    quantity: 2,
    amount: 0,
    resolution: "replacement",
    description: "Two candles arrived cracked at the rim.",
    actor: submitted,
    ...overrides,
  });
}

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

describe("submitting a claim", () => {
  test("records the claim as awaiting a decision and audits it", async () => {
    const staff = actor();
    const result = await submitAs(staff);

    expect(result.status).toBe("submitted");
    expect(result.duplicate).toBe(false);
    expect(result.reference).toMatch(/^CLM-\d{6}-[A-Z0-9]{1,4}$/);

    const row = (await store.claims.findOne({ _id: result.id })) as any;
    expect(row.status).toBe("submitted");
    expect(row.submitted_by).toBe(staff.id);
    expect(row.decided_by).toBeNull();
    expect(row.quantity).toBe(2);

    const audit = (await store.admin_audit_log.find({ entity_id: result.id }).toArray()) as any[];
    expect(audit).toHaveLength(1);
    expect(audit[0].action).toBe("claim.submitted");
    expect(audit[0].actor_id).toBe(staff.id);
  });

  test("a replayed request key returns the original claim instead of a second one", async () => {
    const staff = actor();
    const first = await submitAs(staff, { requestKey: "claim-request-key-0001" });
    const again = await submitAs(staff, { requestKey: "claim-request-key-0001" });

    expect(again.duplicate).toBe(true);
    expect(again.id).toBe(first.id);
    expect(await store.claims.countDocuments({})).toBe(1);
  });

  test("refuses a claim that references a variant or order that does not exist", async () => {
    const staff = actor();
    await expect(submitAs(staff, { variantId: "var_missing" })).rejects.toMatchObject({ status: 404 });
    await expect(submitAs(staff, { orderNumber: "EW-000000-XXXXX" })).rejects.toMatchObject({ status: 404 });
    expect(await store.claims.countDocuments({})).toBe(0);
  });

  test("requires an amount only for a credit resolution", () => {
    expect(() => assertClaimAmount("credit", 0)).toThrow(ApiError);
    expect(() => assertClaimAmount("replacement", 500)).toThrow(ApiError);
    expect(() => assertClaimAmount("credit", 129_900)).not.toThrow();
    expect(() => assertClaimAmount("write_off", 0)).not.toThrow();
  });

  test("builds dated references", () => {
    expect(claimReference(new Date("2026-12-08T10:00:00Z"), "7K3Q")).toBe("CLM-261208-7K3Q");
  });
});

describe("deciding a claim", () => {
  test("a different admin approves it and the decision is audited", async () => {
    const submitter = actor();
    const reviewer = actor();
    const claim = await submitAs(submitter);

    const decided = await decideClaim({
      claimId: claim.id,
      decision: "approve",
      note: "Photos checked; credit the customer.",
      actor: reviewer,
    });

    expect(decided.status).toBe("approved");
    const row = (await store.claims.findOne({ _id: claim.id })) as any;
    expect(row.status).toBe("approved");
    expect(row.decided_by).toBe(reviewer.id);
    expect(row.decided_at).toBeTruthy();
    expect(row.decision_note).toBe("Photos checked; credit the customer.");

    const actions = ((await store.admin_audit_log.find({ entity_id: claim.id }).toArray()) as any[]).map(
      (entry) => entry.action,
    );
    expect(actions).toContain("claim.approved");
  });

  test("rejection keeps the record and the note", async () => {
    const submitter = actor();
    const claim = await submitAs(submitter);

    const decided = await decideClaim({
      claimId: claim.id,
      decision: "reject",
      note: "Within the 2% tolerance agreed with the courier.",
      actor: actor(),
    });

    expect(decided.status).toBe("rejected");
    const row = (await store.claims.findOne({ _id: claim.id })) as any;
    expect(row.status).toBe("rejected");
    expect(row.decision_note).toMatch(/tolerance/);
  });

  test("the submitter cannot decide their own claim", async () => {
    const submitter = actor();
    const claim = await submitAs(submitter);

    await expect(
      decideClaim({ claimId: claim.id, decision: "approve", actor: submitter }),
    ).rejects.toMatchObject({ status: 403 });

    const row = (await store.claims.findOne({ _id: claim.id })) as any;
    expect(row.status).toBe("submitted");
  });

  test("a second decision loses the status race", async () => {
    const claim = await submitAs(actor());
    await decideClaim({ claimId: claim.id, decision: "approve", actor: actor() });

    await expect(
      decideClaim({ claimId: claim.id, decision: "reject", actor: actor() }),
    ).rejects.toMatchObject({ status: 409 });

    const row = (await store.claims.findOne({ _id: claim.id })) as any;
    expect(row.status).toBe("approved");
  });

  test("two admins deciding at once produce exactly one decision", async () => {
    const claim = await submitAs(actor());
    const outcomes = await Promise.allSettled([
      decideClaim({ claimId: claim.id, decision: "approve", actor: actor() }),
      decideClaim({ claimId: claim.id, decision: "reject", actor: actor() }),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const decisions = await store.admin_audit_log.countDocuments({
      entity_id: claim.id,
      action: { $in: ["claim.approved", "claim.rejected"] } as any,
    });
    expect(decisions).toBe(1);
  });
});

describe("the claims permission matrix", () => {
  test("product manager may submit, only super admin may decide, finance sees nothing", () => {
    expect(can("product_manager", "claims", "write")).toBe(true);
    expect(can("product_manager", "claims", "manage")).toBe(false);
    expect(can("super_admin", "claims", "write")).toBe(true);
    expect(can("super_admin", "claims", "manage")).toBe(true);
    expect(can("finance_manager", "claims", "read")).toBe(false);
    expect(can("support_agent", "claims", "read")).toBe(false);
    expect(can("customer", "claims", "read")).toBe(false);
  });
});

describe("the claims queue", () => {
  test("lists newest first with the submitter's email and filters by status", async () => {
    const first = actor();
    const second = actor();
    await store.users.insertOne({
      _id: first.id,
      email: first.email,
      password_hash: "x",
      name: "First",
      phone: null,
      role: "product_manager",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      email_verified_at: null,
    } as any);

    const older = await submitAs(first);
    const newer = await submitAs(second);
    await decideClaim({ claimId: older.id, decision: "approve", actor: actor() });

    const all = await listClaims();
    expect(all.map((row) => row.id)).toEqual([newer.id, older.id]);
    expect(all.find((row) => row.id === older.id)?.submitted_by_email).toBe(first.email);

    const pending = await listClaims({ status: "submitted" });
    expect(pending.map((row) => row.id)).toEqual([newer.id]);
  });
});
