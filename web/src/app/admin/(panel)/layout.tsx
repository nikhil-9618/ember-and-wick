import Link from "next/link";
import { redirect } from "next/navigation";
import { getStaffUser } from "@/lib/auth";
import { can, isStaffRole } from "@/lib/permissions";
import { lastEmailFailure } from "@/lib/services/email";
import { SignOutButton } from "@/components/account/sign-out-button";
import { AdminNav } from "@/components/admin/admin-nav";
import { BuildStamp } from "@/components/admin/build-stamp";
import { Icon } from "@/components/ui/icons";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getStaffUser();
  if (!user) redirect("/admin/login?next=/admin");
  if (!isStaffRole(user.role)) redirect("/account");

  // A failed email is easy to miss on the Settings page. Show a warning on
  // every panel page until a later send works. The detail stays on Settings,
  // so this banner never prints a provider reply or a setting value.
  const emailFailure = await lastEmailFailure().catch(() => null);
  const canOpenSettings = can(user.role, "settings", "read");

  return (
    // Same dark palette as the storefront; .admin-dark re-declares the tokens.
    <div className="admin-dark min-h-dvh bg-ivory text-ink">
    <div className="shell py-8">
      <div className="admin-print-hide flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <p className="eyebrow">Studio admin</p>
          <p className="text-lg">Ember &amp; Wick</p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <span className="text-ink-soft">{user.email}</span>
          <Link href="/" className="flex items-center gap-1.5 text-ink-soft hover:text-ink">
            <Icon name="bag" size={14} />
            View storefront
          </Link>
          <SignOutButton />
        </div>
      </div>

      {emailFailure ? (
        <div
          role="alert"
          className="admin-print-hide mt-4 flex flex-wrap items-start justify-between gap-3 border border-[#e05d55]/70 bg-[#e05d55]/15 px-4 py-3 text-sm text-[#ffb3ad]"
        >
          <div>
            <p className="font-medium">Email is not working.</p>
            <p className="mt-1">
              The last email could not be sent. Sign-in codes, password resets and owner alerts may not arrive.
            </p>
          </div>
          {canOpenSettings ? (
            <Link href="/admin/settings" className="shrink-0 underline underline-offset-4 hover:text-ivory">
              See the reason in Settings
            </Link>
          ) : (
            <span className="shrink-0 text-xs">Tell the Super Admin.</span>
          )}
        </div>
      ) : null}

      <div className="mt-6 grid gap-8 lg:grid-cols-[13rem_1fr]">
        <aside className="admin-print-hide h-fit lg:sticky lg:top-24">
          <AdminNav role={user.role} />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>

      <footer className="admin-print-hide mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-[0.6875rem] text-ink-soft">
        <BuildStamp />
        <span>Ember &amp; Wick studio admin</span>
      </footer>
    </div>
    </div>
  );
}
