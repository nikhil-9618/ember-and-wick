import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { messageFrom } from "@/lib/admin-guard";
import { getCurrentUser } from "@/lib/auth";
import { createStaffAction, demoteStaffAction, promoteStaffAction } from "./actions";

import { requireAdminPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Staff & roles", robots: { index: false, follow: false } };

export default async function AdminStaffPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireAdminPage();
  const flash = messageFrom(await searchParams);
  const [me, db] = [await getCurrentUser(), await getDb()];
  const admins = (await db.users.find({ role: "admin" }).sort({ created_at: 1 }).toArray()) as any[];

  return (
    <div>
      <h1 className="text-2xl">Staff &amp; roles</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Admins can open this panel, change orders, issue refunds and edit the storefront. Customers only see their own account.
        Every admin action is written to the audit log.
      </p>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <section className="mt-8" aria-labelledby="admins-heading">
        <h2 id="admins-heading" className="text-lg">
          Admins ({admins.length})
        </h2>
        <table className="mt-3 w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
              <th scope="col" className="py-2 font-medium">Name</th>
              <th scope="col" className="py-2 font-medium">Email</th>
              <th scope="col" className="py-2 font-medium">Added</th>
              <th scope="col" className="py-2" />
            </tr>
          </thead>
          <tbody>
            {admins.map((admin) => (
              <tr key={admin._id} className="border-b border-line/70">
                <td className="py-2.5">
                  {admin.name}
                  {admin._id === me?.id ? <span className="ml-2 text-[0.625rem] uppercase tracking-wider text-ink-soft">you</span> : null}
                </td>
                <td className="py-2.5 text-ink-soft">{admin.email}</td>
                <td className="py-2.5 text-ink-soft">
                  {new Date(admin.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                </td>
                <td className="py-2.5 text-right">
                  {admin._id === me?.id ? (
                    <span className="text-[0.625rem] uppercase tracking-wider text-ink-soft">current session</span>
                  ) : (
                    <form action={demoteStaffAction}>
                      <input type="hidden" name="id" value={admin._id} />
                      <button type="submit" className="text-[0.625rem] uppercase tracking-wider text-clay-dark hover:underline">
                        Remove admin access
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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
              Create admin
            </button>
          </form>
        </section>

        <section aria-labelledby="promote-heading" className="border border-line p-4">
          <h2 id="promote-heading" className="text-lg">
            Promote an existing customer
          </h2>
          <p className="mt-1 text-sm text-ink-soft">Use this when someone already has a customer account with the store.</p>
          <form action={promoteStaffAction} className="mt-3 space-y-3">
            <label className="block">
              <span className="eyebrow">Customer email</span>
              <input name="email" type="email" required className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
            </label>
            <button type="submit" className="border border-ink px-4 py-2 text-sm hover:bg-sand">
              Give admin access
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
