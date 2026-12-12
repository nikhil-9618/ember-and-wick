import type { Metadata } from "next";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { requireCapabilityPage } from "@/lib/admin-guard";
import { listAdminClaims } from "@/lib/services/claims";
import { CLAIM_RESOLUTION_LABELS, CLAIM_STATUS_LABELS, CLAIM_TYPE_LABELS, type ClaimStatus } from "@/lib/claims";
import { ClaimForm } from "@/components/admin/claim-form";
import { ClaimDecisionButtons } from "@/components/admin/claim-decision-buttons";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";

export const metadata: Metadata = { title: "Claims", robots: { index: false, follow: false } };

const BASE = "/admin/claims";
const STATUSES: ClaimStatus[] = ["submitted", "approved", "rejected"];

export default async function AdminClaimsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; from?: string; to?: string; page?: string }>;
}) {
  const user = await requireCapabilityPage("claims", "read");
  const params = await searchParams;
  const status = STATUSES.includes(params.status as ClaimStatus) ? (params.status as string) : undefined;
  const q = params.q?.trim() || undefined;
  const from = parseDateBound(params.from, "start");
  const to = parseDateBound(params.to, "end");

  const [result, pendingResult] = await Promise.all([
    listAdminClaims({ status, q, from, to, page: parsePageNumber(params.page) }),
    listAdminClaims({ status: "submitted", perPage: 50 }),
  ]);
  const claims = result.items;
  const pending = pendingResult.items;
  const canSubmit = can(user.role, "claims", "write");
  const canDecide = can(user.role, "claims", "manage");
  const filters = { status, q, from: params.from?.trim(), to: params.to?.trim() };
  const hasFilter = Boolean(status || q || params.from || params.to);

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
          <AdminListSummary total={result.total} page={result.page} perPage={result.perPage} singular="claim" />

          <AdminDateFilter base={BASE} from={params.from} to={params.to} hasFilter={hasFilter}>
            <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
              Search
              <input
                name="q"
                defaultValue={params.q ?? ""}
                placeholder="Reference or description"
                className="w-48 border border-line bg-ivory px-3 py-1.5 text-sm normal-case tracking-normal text-ink"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs uppercase tracking-wider text-ink-soft">
              Status
              <select name="status" defaultValue={status ?? ""} className="border border-line bg-ivory px-3 py-1.5 text-sm">
                <option value="">All</option>
                {STATUSES.map((option) => (
                  <option key={option} value={option}>
                    {CLAIM_STATUS_LABELS[option]}
                  </option>
                ))}
              </select>
            </label>
          </AdminDateFilter>

          {claims.length === 0 ? (
            <p className="mt-4 border border-line bg-sand/30 p-6 text-sm text-ink-soft">
              {hasFilter ? "No claims match this filter." : "No claims yet."}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[40rem] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                    <th scope="col" className="py-2 font-medium">Reference</th>
                    <th scope="col" className="py-2 font-medium">Claim</th>
                    <th scope="col" className="py-2 font-medium">Status</th>
                    <th scope="col" className="py-2 text-right font-medium">Value</th>
                    <th scope="col" className="py-2 text-right font-medium">Submitted</th>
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
                      <td className="py-2 text-right text-ink-soft">
                        {new Date(claim.submitted_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <AdminPager base={BASE} page={result.page} pages={result.pages} filters={filters} />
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
