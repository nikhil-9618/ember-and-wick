import { contains, getDb } from "../db";
import { dateRangeFilter, pageMeta, type AdminPage } from "../pagination";
import { randomId, randomToken } from "../crypto";
import { badRequest, conflict, forbidden, notFound } from "../errors";
import {
  claimAmountRule,
  claimReference,
  checkClaimDecision,
  type ClaimResolution,
  type ClaimStatus,
  type ClaimType,
} from "../claims";
import { insertAuditLog, type AuditActor } from "./audit";
import { alertClaimDecided, alertClaimSubmitted } from "./owner-alerts";

export interface SubmitClaimInput {
  type: ClaimType;
  variantId?: string | null;
  orderNumber?: string | null;
  quantity: number;
  amount: number;
  resolution: ClaimResolution;
  description: string;
  evidence?: string | null;
  requestKey?: string | null;
  actor: AuditActor;
}

export interface SubmittedClaim {
  id: string;
  reference: string;
  status: ClaimStatus;
  duplicate: boolean;
}

/**
 * Records a claim for approval.
 *
 * The claim is always created with status `submitted`: a Product Manager cannot
 * approve it, and the Super Admin decides it later. A repeated `requestKey`
 * returns the original claim instead of creating a second one.
 */
export async function submitClaim(input: SubmitClaimInput): Promise<SubmittedClaim> {
  const db = await getDb();
  const requestKey = input.requestKey ?? null;

  if (requestKey) {
    const existing = await db.claims.findOne({ request_key: requestKey });
    if (existing) {
      const row = existing as any;
      return { id: row._id, reference: row.reference, status: row.status, duplicate: true };
    }
  }

  const variantId = input.variantId ?? null;
  if (variantId) {
    const variant = await db.product_variants.findOne({ _id: variantId });
    if (!variant) throw notFound("Variant not found.");
  }

  const orderNumber = input.orderNumber ?? null;
  if (orderNumber) {
    const order = await db.orders.findOne({ number: orderNumber });
    if (!order) throw notFound("Order not found.");
  }

  const now = new Date();
  const at = now.toISOString();
  const claimId = randomId("clm");
  const reference = claimReference(now, randomToken(4).replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase());

  try {
    await db.claims.insertOne({
      _id: claimId,
      reference,
      type: input.type,
      variant_id: variantId,
      order_number: orderNumber,
      quantity: input.quantity,
      amount: input.amount,
      resolution: input.resolution,
      description: input.description,
      evidence_note: input.evidence ?? null,
      status: "submitted",
      submitted_by: input.actor.id,
      submitted_at: at,
      decided_by: null,
      decided_at: null,
      decision_note: null,
      request_key: requestKey,
      updated_at: at,
    } as any);
    await insertAuditLog(db, {
      actor: input.actor,
      action: "claim.submitted",
      entityType: "claim",
      entityId: claimId,
      summary: `Submitted ${input.type.replace(/_/g, " ")} claim of ${input.quantity} unit(s)`,
      detail: {
        reference,
        type: input.type,
        quantity: input.quantity,
        amount: input.amount,
        resolution: input.resolution,
        variantId,
        orderNumber,
      },
      at,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/duplicate key|E11000/i.test(message)) {
      throw conflict("This claim was already submitted. Refresh to see its status.");
    }
    throw error;
  }

  await alertClaimSubmitted({
    reference,
    type: input.type,
    quantity: input.quantity,
    amount: input.amount,
    resolution: input.resolution,
    description: input.description,
    by: input.actor.email,
  });
  return { id: claimId, reference, status: "submitted", duplicate: false };
}

export interface ClaimDecisionInput {
  claimId: string;
  decision: "approve" | "reject";
  note?: string | null;
  actor: AuditActor;
}

export interface DecidedClaim {
  id: string;
  reference: string;
  status: ClaimStatus;
}

/**
 * Approves or rejects a submitted claim, once.
 *
 * The status change is a conditional update on `status: "submitted"`, so two
 * clicks or two admins racing cannot both decide the same claim.
 */
export async function decideClaim(input: ClaimDecisionInput): Promise<DecidedClaim> {
  const db = await getDb();
  const claim = await db.claims.findOne({ _id: input.claimId });
  if (!claim) throw notFound("Claim not found.");
  const row = claim as any;

  const check = checkClaimDecision({ status: row.status, submittedBy: row.submitted_by }, input.actor.id);
  if (!check.ok) {
    if (check.code === "self_decision") throw forbidden(check.message);
    throw conflict(check.message);
  }

  const status: ClaimStatus = input.decision === "approve" ? "approved" : "rejected";
  const at = new Date().toISOString();
  const note = input.note?.trim() ? input.note.trim() : null;

  const decided = await db.claims.updateOne(
    { _id: input.claimId, status: "submitted" },
    {
      $set: {
        status,
        decided_by: input.actor.id,
        decided_at: at,
        decision_note: note,
        updated_at: at,
      },
    },
  );
  if ((decided as any).modifiedCount !== 1) {
    throw conflict("This claim has already been decided.");
  }

  await insertAuditLog(db, {
    actor: input.actor,
    action: status === "approved" ? "claim.approved" : "claim.rejected",
    entityType: "claim",
    entityId: input.claimId,
    summary: `${status === "approved" ? "Approved" : "Rejected"} claim ${row.reference}`,
    detail: { type: row.type, quantity: row.quantity, amount: row.amount, note, submittedBy: row.submitted_by },
    at,
  });

  await alertClaimDecided({
    reference: row.reference,
    decision: status,
    note,
    by: input.actor.email,
  });
  return { id: input.claimId, reference: row.reference, status };
}

export function assertClaimAmount(resolution: ClaimResolution, amount: number): void {
  const message = claimAmountRule(resolution, amount);
  if (message) throw badRequest(message);
}

export interface ClaimRow {
  id: string;
  reference: string;
  type: ClaimType;
  variant_id: string | null;
  order_number: string | null;
  quantity: number;
  amount: number;
  resolution: ClaimResolution;
  description: string;
  evidence_note: string | null;
  status: ClaimStatus;
  submitted_at: string;
  decided_at: string | null;
  decision_note: string | null;
  submitted_by: string;
  submitted_by_email: string | null;
  decided_by_email: string | null;
}

function claimQuery(filter: { status?: string; q?: string; from?: string; to?: string }): Record<string, unknown> {
  const query: Record<string, unknown> = {};
  if (filter.status && ["submitted", "approved", "rejected"].includes(filter.status)) query.status = filter.status;
  if (filter.q) {
    const rx = contains(filter.q);
    query.$or = [{ reference: rx }, { description: rx }, { order_number: rx }, { resolution: rx }];
  }
  const submitted = dateRangeFilter(filter.from, filter.to);
  if (submitted) query.submitted_at = submitted;
  return query;
}

async function hydrateClaims(rows: unknown[]): Promise<ClaimRow[]> {
  const db = await getDb();
  const userIds = [...new Set((rows as any[]).flatMap((row) => [row.submitted_by, row.decided_by]).filter(Boolean))];
  const users = userIds.length
    ? await db.users.find({ _id: { $in: userIds } } as any).toArray()
    : [];
  const emails = new Map((users as any[]).map((user) => [user._id, user.email]));
  return (rows as any[]).map((row) => ({
    id: row._id,
    reference: row.reference,
    type: row.type,
    variant_id: row.variant_id,
    order_number: row.order_number,
    quantity: row.quantity,
    amount: row.amount,
    resolution: row.resolution,
    description: row.description,
    evidence_note: row.evidence_note,
    status: row.status,
    submitted_at: row.submitted_at,
    decided_at: row.decided_at,
    decision_note: row.decision_note,
    submitted_by: row.submitted_by,
    submitted_by_email: emails.get(row.submitted_by) ?? null,
    decided_by_email: row.decided_by ? emails.get(row.decided_by) ?? null : null,
  }));
}

/** The admin queue: newest claims first, optionally filtered by status. */
export async function listClaims(
  filter: { status?: ClaimStatus; limit?: number } = {},
): Promise<ClaimRow[]> {
  const db = await getDb();
  const rows = await db.claims
    .find(claimQuery(filter) as any)
    .sort({ submitted_at: -1 })
    .limit(Math.min(Math.max(filter.limit ?? 100, 1), 200))
    .toArray();
  return hydrateClaims(rows);
}

/** The paged admin claims list, filtered in the database. */
export async function listAdminClaims(
  filter: { status?: string; q?: string; from?: string; to?: string; page?: number; perPage?: number },
): Promise<AdminPage<ClaimRow>> {
  const db = await getDb();
  const query = claimQuery(filter);
  const total = await db.claims.countDocuments(query as any);
  const meta = pageMeta(total, filter.page ?? 1, filter.perPage);
  const rows = await db.claims
    .find(query as any)
    .sort({ submitted_at: -1 })
    .skip((meta.page - 1) * meta.perPage)
    .limit(meta.perPage)
    .toArray();
  return { items: await hydrateClaims(rows), ...meta };
}
