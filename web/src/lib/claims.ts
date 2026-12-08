/**
 * Claim policy — PRD §5 `claims` row.
 *
 * A claim is the record behind a request for damaged stock, a defective candle,
 * a short shipment or a customer return. The Product Manager may submit one; only
 * a Super Admin may decide it, and never their own. Nothing is restocked or
 * credited here: stock movements belong to the inventory capability, so an
 * approved claim is a decision on the record, not an automatic write-off.
 */

export type ClaimType = "damaged_stock" | "defective_product" | "short_shipment" | "customer_return";
export type ClaimResolution = "replacement" | "credit" | "write_off";
export type ClaimStatus = "submitted" | "approved" | "rejected";

export const CLAIM_TYPES: ClaimType[] = [
  "damaged_stock",
  "defective_product",
  "short_shipment",
  "customer_return",
];

export const CLAIM_RESOLUTIONS: ClaimResolution[] = ["replacement", "credit", "write_off"];

export const CLAIM_TYPE_LABELS: Record<ClaimType, string> = {
  damaged_stock: "Damaged stock",
  defective_product: "Defective product",
  short_shipment: "Short shipment",
  customer_return: "Customer return",
};

export const CLAIM_RESOLUTION_LABELS: Record<ClaimResolution, string> = {
  replacement: "Replacement",
  credit: "Credit",
  write_off: "Write-off",
};

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  submitted: "Awaiting decision",
  approved: "Approved",
  rejected: "Rejected",
};

/** A short human reference, e.g. `CLM-261208-7K3Q`. */
export function claimReference(at: Date, suffix: string): string {
  const stamp = [
    String(at.getUTCFullYear()).slice(2),
    String(at.getUTCMonth() + 1).padStart(2, "0"),
    String(at.getUTCDate()).padStart(2, "0"),
  ].join("");
  return `CLM-${stamp}-${suffix}`;
}

/** Credit claims carry a value; replacement and write-off claims do not. */
export function claimAmountRule(resolution: ClaimResolution, amount: number): string | null {
  if (resolution === "credit" && amount < 1) return "A credit claim needs an amount.";
  if (resolution !== "credit" && amount !== 0) return "Only a credit claim carries an amount.";
  return null;
}

export type ClaimDecisionCheck =
  | { ok: true }
  | { ok: false; code: "not_pending" | "self_decision"; message: string };

/**
 * Guards the decision step. Status alone is not enough: an admin must not decide
 * the claim they submitted, otherwise submitting for approval is decorative.
 */
export function checkClaimDecision(
  claim: { status: string; submittedBy: string | null },
  deciderId: string,
): ClaimDecisionCheck {
  if (claim.status !== "submitted") {
    return {
      ok: false,
      code: "not_pending",
      message: "This claim is not awaiting a decision. It may already have been decided.",
    };
  }
  if (claim.submittedBy && claim.submittedBy === deciderId) {
    return {
      ok: false,
      code: "self_decision",
      message: "A claim must be decided by a different admin than the one who submitted it.",
    };
  }
  return { ok: true };
}
