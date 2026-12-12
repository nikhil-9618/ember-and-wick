import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { messageFrom } from "@/lib/admin-guard";
import { getStaffUser } from "@/lib/auth";
import { listAdminStaff } from "@/lib/services/admin-content-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";
import { AdminDateFilter, AdminListSummary, AdminPager } from "@/components/admin/list-chrome";
import {
  approveStaffGrantAction,
  changeStaffRoleAction,
  createStaffAction,
  rejectStaffGrantAction,
  removeStaffAction,
  revokeStaffSessionsAction,
} from "./actions";
import { requireCapabilityPage } from "@/lib/admin-guard";
import {
  PERMISSION_MATRIX,
  ROLE_CATALOGUE,
  normaliseRole,
  roleLabel,
  type Access,
} from "@/lib/permissions";

export const metadata: Metadata = { title: "Staff & roles", robots: { index: false, follow: false } };

const LETTERS: Record<Access, string> = { full: "F", limited: "L", read: "R", none: "N" };

const ROLE_KEYS = ROLE_CATALOGUE.map((definition) => definition.role);

export default async function AdminStaffPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; from?: string; to?: string; page?: string }>;
}) {
  const me = await requireCapabilityPage("staff", "read");
  const params = await searchParams;
  const flash = messageFrom(params);
  const db = await getDb();
  const result = await listAdminStaff({
    from: parseDateBound(params.from, "start"),
    to: parseDateBound(params.to, "end"),
    page: parsePageNumber(params.page),
  });
  const staff = result.items;

  const grants = (await db.staff_grants
    .find({ status: "pending" })
    .sort({ created_at: 1 })
    .toArray()) as any[];
  const currentUser = await getStaffUser();

  return (
    <div>
      <h1 className="text-2xl">Staff &amp; roles</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Authorization is enforced on the server for every area of the permission matrix below. Hiding a
        link is never the control: each admin page and server action re-checks the role, and the API
        rejects a request with 403 when the role is not allowed. Every change on this page is written to
        the audit log.
      </p>

      {flash.notice ? (
        <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p>
      ) : null}
      {flash.error ? (
        <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p>
      ) : null}

      <section className="mt-8" aria-labelledby="staff-heading">
        <h2 id="staff-heading" className="text-lg">
          Staff ({result.total})
        </h2>
        <div className="mt-2">
          <AdminListSummary
            total={result.total}
            page={result.page}
            perPage={result.perPage}
            singular="staff member"
            order="oldest first"
          />
        </div>
        <AdminDateFilter
          base="/admin/staff"
          from={params.from}
          to={params.to}
          fromLabel="Joined from"
          toLabel="Joined to"
          hasFilter={Boolean(params.from || params.to)}
        />
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[46rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 font-medium">Name</th>
                <th scope="col" className="py-2 font-medium">Role</th>
                <th scope="col" className="py-2 font-medium">Last activity</th>
                <th scope="col" className="py-2 font-medium">Sessions</th>
                <th scope="col" className="py-2 font-medium">Change role</th>
                <th scope="col" className="py-2" />
              </tr>
            </thead>
            <tbody>
              {staff.map((member) => {
                const role = member.role;
                return (
                  <tr key={member.id} className="border-b border-line/70 align-top">
                    <td className="py-2.5">
                      {member.name}
                      {member.id === me.id ? (
                        <span className="ml-2 text-[0.625rem] uppercase tracking-wider text-ink-soft">you</span>
                      ) : null}
                      <span className="block text-xs text-ink-soft">{member.email}</span>
                      {member.invitePending ? (
                        <span className="mt-1 inline-block border border-clay/40 bg-clay/10 px-1.5 py-0.5 text-[0.625rem] uppercase tracking-wider text-clay-dark">
                          Email not confirmed
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5">
                      <span className="text-sm">{roleLabel(member.role)}</span>
                    </td>
                    <td className="py-2.5 text-ink-soft">
                      {member.lastSessionAt
                        ? new Date(member.lastSessionAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
                        : "Never signed in"}
                    </td>
                    <td className="py-2.5 text-ink-soft">{member.activeSessions} active</td>
                    <td className="py-2.5">
                      {member.id === me.id ? (
                        <span className="text-xs text-ink-soft">your own account</span>
                      ) : (
                        <form action={changeStaffRoleAction} className="flex items-center gap-2">
                          <input type="hidden" name="id" value={member.id} />
                          <label className="sr-only" htmlFor={`role-${member.id}`}>
                            Role for {member.email}
                          </label>
                          <select
                            id={`role-${member.id}`}
                            name="role"
                            defaultValue={role}
                            className="border border-line bg-ivory px-2 py-1 text-xs"
                          >
                            {ROLE_CATALOGUE.map((definition) => (
                              <option key={definition.role} value={definition.role}>
                                {definition.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="submit"
                            className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline"
                          >
                            Save
                          </button>
                        </form>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      {member.id === me.id ? (
                        <span className="text-[0.625rem] uppercase tracking-wider text-ink-soft">
                          current session
                        </span>
                      ) : (
                        <div className="flex flex-col items-end gap-1.5">
                          <form action={revokeStaffSessionsAction}>
                            <input type="hidden" name="id" value={member.id} />
                            <button
                              type="submit"
                              className="text-[0.625rem] uppercase tracking-wider text-ink-soft hover:underline"
                            >
                              End sessions
                            </button>
                          </form>
                          <form action={removeStaffAction}>
                            <input type="hidden" name="id" value={member.id} />
                            <button
                              type="submit"
                              className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline"
                            >
                              Remove access
                            </button>
                          </form>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {staff.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-sm text-ink-soft">
                    {params.from || params.to ? "No staff members joined in that date range." : "No staff on the team yet."}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <AdminPager
          base="/admin/staff"
          page={result.page}
          pages={result.pages}
          filters={{ from: params.from?.trim(), to: params.to?.trim() }}
        />
      </section>

      <section className="mt-10" aria-labelledby="grants-heading">
        <h2 id="grants-heading" className="text-lg">
          Super Admin approvals ({grants.length})
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          Granting Super Admin is a second-person decision: the person who requested it cannot approve
          it, so one session cannot create the identity it then approves refunds with.
        </p>
        {grants.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">Nothing is waiting for approval.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {grants.map((grant) => (
              <li
                key={grant._id}
                className="flex flex-wrap items-center justify-between gap-3 border border-line px-3 py-2 text-sm"
              >
                <span>
                  {grant.kind === "create" ? "Create" : "Promote"} <strong>{grant.email}</strong> to
                  Super Admin
                  <span className="block text-xs text-ink-soft">
                    requested {new Date(grant.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </span>
                {grant.requested_by === me.id ? (
                  <span className="text-xs text-ink-soft">waiting for another Super Admin</span>
                ) : (
                  <span className="flex items-center gap-3">
                    <form action={approveStaffGrantAction}>
                      <input type="hidden" name="id" value={grant._id} />
                      <button
                        type="submit"
                        className="bg-ink px-3 py-1 text-xs text-ivory hover:bg-clay-dark"
                      >
                        Approve
                      </button>
                    </form>
                    <form action={rejectStaffGrantAction}>
                      <input type="hidden" name="id" value={grant._id} />
                      <button
                        type="submit"
                        className="text-xs uppercase tracking-wider text-clay-dark hover:underline"
                      >
                        Reject
                      </button>
                    </form>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10" aria-labelledby="matrix-heading">
        <h2 id="matrix-heading" className="text-lg">
          Permission matrix
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          F = full, L = limited (see the notes under the table), R = read only, N = no access. Every
          cell is enforced by the server and covered by the authorization tests.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[44rem] border-collapse text-xs">
            <thead>
              <tr className="border-b border-line text-left uppercase tracking-wider text-ink-soft">
                <th scope="col" className="py-2 pr-3 font-medium">Capability</th>
                {ROLE_CATALOGUE.map((definition) => (
                  <th scope="col" key={definition.role} className="py-2 px-1 font-medium">
                    {definition.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.capability} className="border-b border-line/60">
                  <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                    {row.label}
                  </th>
                  {row.access.map((access, index) => (
                    <td key={ROLE_KEYS[index] ?? String(index)} className="px-1 py-1.5 text-ink-soft">
                      {LETTERS[access]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-3 space-y-1 text-xs text-ink-soft">
          <li>Product Manager may submit claims for approval but cannot approve them.</li>
          <li>Marketing may change image alt text and banner images but not product media order.</li>
          <li>Fulfilment, Finance and Support may cancel only orders in permitted states and within configured value limits.</li>
          <li>Support may request a refund; Finance or Super Admin issues it. Support cannot change order amounts.</li>
          <li>Every role change, session revocation and permission denial is written to the audit log.</li>
        </ul>
      </section>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="create-heading" className="border border-line p-4">
          <h2 id="create-heading" className="text-lg">
            Add a staff account
          </h2>
          <form action={createStaffAction} className="mt-3 space-y-3">
            <label className="block">
              <span className="eyebrow">Name</span>
              <input name="name" required minLength={2} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="eyebrow">Email</span>
              <input name="email" type="email" required className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="eyebrow">Role</span>
              <select name="role" required defaultValue="product_manager" className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm">
                {ROLE_CATALOGUE.map((definition) => (
                  <option key={definition.role} value={definition.role}>
                    {definition.label}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-ink-soft">
                {ROLE_CATALOGUE.map((definition) => `${definition.label}: ${definition.summary}`).join(" ")}
              </span>
            </label>
            <label className="block">
              <span className="eyebrow">Temporary password</span>
              <input
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
              />
              <span className="mt-1 block text-xs text-ink-soft">8+ characters with a letter and a number.</span>
            </label>
            <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">
              Create staff account
            </button>
          </form>
        </section>

        <section aria-labelledby="notes-heading" className="border border-line p-4">
          <h2 id="notes-heading" className="text-lg">
            How access works
          </h2>
          <ul className="mt-3 space-y-2 text-sm text-ink-soft">
            <li>
              A new account signs in with the temporary password you set; ask the person to change it from
              their password page.
            </li>
            <li>Changing a role ends that person&apos;s sessions, so new permissions take effect on the next sign-in.</li>
            <li>Ending sessions signs someone out everywhere without changing their role.</li>
            <li>Removing access returns the account to a customer and ends its sessions.</li>
            <li>The store always keeps at least one Super Admin, and nobody can change their own role.</li>
            <li>Customers can never reach these pages; the admin layout and the API both refuse them.</li>
          </ul>
          {currentUser ? (
            <p className="mt-4 text-xs text-ink-soft">
              You are signed in as {roleLabel(currentUser.role)} ({currentUser.email}).
            </p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
