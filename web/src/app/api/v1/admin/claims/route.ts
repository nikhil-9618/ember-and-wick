import { assertSameOrigin, apiRoute, json, readJson } from "@/lib/http";
import { claimSchema } from "@/lib/validation";
import { requireAdminCapability } from "@/lib/auth";
import { auditActor } from "@/lib/services/audit";
import { assertClaimAmount, listAdminClaims, submitClaim } from "@/lib/services/claims";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";

export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "claims");
  const params = new URL(request.url).searchParams;
  const result = await listAdminClaims({
    status: params.get("status") ?? undefined,
    q: params.get("q") ?? undefined,
    from: parseDateBound(params.get("from") ?? undefined, "start"),
    to: parseDateBound(params.get("to") ?? undefined, "end"),
    page: parsePageNumber(params.get("page") ?? undefined),
    perPage: Math.min(100, Math.max(1, Number(params.get("perPage") ?? 25))),
  });
  return json({
    claims: result.items,
    pagination: { page: result.page, perPage: result.perPage, total: result.total, pages: result.pages },
  });
});

/**
 * Submits a claim for a Super Admin to decide.
 *
 * `requireAdminCapability` maps POST to `write`, which the matrix gives to the
 * Product Manager (limited) and Super Admin (full); deciding the claim asks for
 * `manage` on the decision route.
 */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const auth = await requireAdminCapability(request, "claims");
  const input = await readJson(request, claimSchema);
  const amount = input.amount ?? 0;
  assertClaimAmount(input.resolution, amount);

  const claim = await submitClaim({
    type: input.type,
    variantId: input.variantId ?? null,
    orderNumber: input.orderNumber ? input.orderNumber.toUpperCase() : null,
    quantity: input.quantity,
    amount,
    resolution: input.resolution,
    description: input.description,
    evidence: input.evidence ?? null,
    requestKey: input.requestKey ?? null,
    actor: auditActor(auth),
  });

  if (claim.duplicate) {
    return json({ id: claim.id, reference: claim.reference, status: claim.status, duplicate: true });
  }
  return json({ id: claim.id, reference: claim.reference, status: claim.status }, { status: 201 });
});
