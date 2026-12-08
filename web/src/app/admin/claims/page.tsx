import type { Metadata } from "next";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { requireCapabilityPage } from "@/lib/admin-guard";
import { listClaims } from "@/lib/services/claims";
import { CLAIM_RESOLUTION_LABELS, CLAIM_STATUS_LABELS, CLAIM_TYPE_LABELS } from "@/lib/claims";
import { ClaimForm } from "@/components/admin/claim-form";
import { ClaimDecisionButtons } from "@/components/admin/claim-decision-buttons";

export const metadata: Metadata = { title: "Claims", robots: { index: false, follow: false } };

export default async function AdminClaimsPage() {
  const user = await requireCapabilityPage("claims", "read");
  const claims = await listClaims();
  const canSubmit = can(user.role, "claims", "write");
  const canDecide = can(user.role, "claims", "manage");
  const pending = claims.filter((claim) => claim.status === "submitted");

  return (
    <div>
      <h1 className="text-2xl">Claims</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Damaged stock, defective candles, short shipments and customer returns are recorded here. A Product Manager
        may submit a claim; only a Super Admin may approve or reject it, and never their own.
      </p>

      {pending.length > 0 ? (
        <section className="mt-6 border border-clay/40 bg-clay/5 p-4">
          <h2 className="text-lg">Awaiting decision</h2>
          <ul className="mt-3 divide-y divide-clay/20 text-sm">
            {pending.map((claim) => (
              <li key={claim.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div>
                  <p>
                    {claim.reference} · {CLAIM_TYPE_LABELS[claim.type]} · {claim.quantity} unit(s)
                  </p>
                  <p className="text-xs text-ink-soft">
                    {CLAIM_RESOLUTION_LABELS[claim.resolution]}
                    {claim.amount > 0 ? ` ${formatMoney(claim.amount)}` : ""} · {claim.description}
                  </p>
                  <p className="text-xs text-ink-soft">
                    submitted by {claim.submitted_by_email ?? "an admin"}
                    {claim.order_number ? ` · ${claim.order_number}` : ""}
                  </p>
                </div>
                {canDecide ? (
                  <ClaimDecisionButtons
                    claimId={claim.id}
                    disabledReason={
                      claim.submitted_by === user.id ? "Submitted by you — another admin must decide." : null
                    }
                  />
                ) : (
                  <span className="text-xs text-ink-soft">Awaiting a Super Admin.</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div>
          {claims.length === 0 ? (
            <p className="border border-line bg-sand/30 p-6 text-sm text-ink-soft">No claims yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                    <th scope="col" className="py-2 font-medium">Reference</th>
                    <th scope="col" className="py-2 font-medium">Claim</th>
                    <th scope="col" className="py-2 font-medium">Status</th>
                    <th scope="col" className="py-2 text-right font-medium">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {claims.map((claim) => (
                    <tr key={claim.id} className="border-b border-line/70">
                      <td className="py-2">
                        {claim.reference}
                        <span className="block text-xs text-ink-soft">{claim.order_number ?? "—"}</span>
                      </td>
                      <td className="py-2">
                        {CLAIM_TYPE_LABELS[claim.type]} · {claim.quantity}
                        <span className="block text-xs text-ink-soft">
                          {CLAIM_RESOLUTION_LABELS[claim.resolution]}
                        </span>
                      </td>
                      <td className="py-2">
                        {CLAIM_STATUS_LABELS[claim.status]}
                        {claim.decided_by_email ? (
                          <span className="block text-xs text-ink-soft">
                            by {claim.decided_by_email}
                            {claim.decision_note ? ` — ${claim.decision_note}` : ""}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 text-right">{claim.amount > 0 ? formatMoney(claim.amount) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {canSubmit ? (
          <ClaimForm />
        ) : (
          <p className="h-fit border border-line bg-sand/30 p-4 text-sm text-ink-soft">
            Your role can view claims but not submit them.
          </p>
        )}
      </div>
    </div>
  );
}
