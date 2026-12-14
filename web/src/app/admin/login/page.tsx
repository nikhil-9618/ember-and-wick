import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/redirect";
import { getStaffUser } from "@/lib/auth";
import { AdminLoginForm } from "@/components/auth/admin-login-form";
import { AdminBuildStamp } from "@/components/admin/build-stamp";

export const metadata: Metadata = {
  title: "Staff sign-in",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * The staff panel has its own sign-in. Nothing on the storefront links here, and
 * this page has no link to customer sign-up: staff accounts are created by a
 * Super Admin inside the panel, never from a public form.
 */
export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const target = safeNext(next, "/admin");
  const staff = await getStaffUser().catch(() => null);
  if (staff) redirect(target);

  return (
    <div className="admin-dark min-h-[70vh] bg-ivory text-ink">
    <div className="shell flex min-h-[70vh] items-center justify-center py-16">
      <div className="w-full max-w-sm">
        <p className="eyebrow">Ember &amp; Wick</p>
        <h1 className="mt-3 text-3xl">Staff sign-in</h1>
        <p className="mt-2 text-sm text-ink-soft">
          This entrance is for staff accounts only. Every staff sign-in needs an authenticator code.
        </p>
        <div className="mt-8">
          <AdminLoginForm target={target} />
        </div>
        <p className="mt-10 border-t border-line pt-4 text-[0.6875rem] text-ink-soft">
          <AdminBuildStamp />
        </p>
      </div>
    </div>
    </div>
  );
}
