import { assertSameOrigin, apiRoute, json, readJson } from "@/lib/http";
import { claimDecisionSchema } from "@/lib/validation";
import { requireCapability } from "@/lib/auth";
import { auditActor } from "@/lib/services/audit";
import { decideClaim } from "@/lib/services/claims";

/**
 * Approves or rejects a claim. `manage` is full access only, so the Product
 * Manager who submits a claim can never decide it.
 */
export const POST = apiRoute<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  assertSameOrigin(request);
  const auth = await requireCapability(request, "claims", "manage");
  const { id } = await params;
  const input = await readJson(request, claimDecisionSchema);

  const claim = await decideClaim({
    claimId: id,
    decision: input.decision,
    note: input.note ?? null,
    actor: auditActor(auth),
  });

  return json({ id: claim.id, reference: claim.reference, status: claim.status });
});
