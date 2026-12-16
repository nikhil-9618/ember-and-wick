import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getStaffUser } from "@/lib/auth";
import { AdminForgotPasswordForm } from "@/components/auth/admin-forgot-password-form";
import { BuildStamp } from "@/components/admin/build-stamp";

export const metadata: Metadata = {
  title: "Staff password recovery",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AdminForgotPasswordPage() {
  const staff = await getStaffUser().catch(() => null);
  if (staff) redirect("/admin");

  return (
    <div className="admin-dark min-h-[70vh] bg-ivory text-ink">
      <div className="shell flex min-h-[70vh] items-center justify-center py-16">
        <div className="w-full max-w-sm">
          <p className="eyebrow">Ember &amp; Wick</p>
          <h1 className="mt-3 text-3xl">Recover your password</h1>
          <p className="mt-2 text-sm text-ink-soft">
            Enter your staff email and we'll send a 6-digit reset code to that address.
          </p>
          <div className="mt-8">
            <AdminForgotPasswordForm />
          </div>
          <p className="mt-10 border-t border-line pt-4 text-[0.6875rem] text-ink-soft">
            <BuildStamp />
          </p>
        </div>
      </div>
    </div>
  );
}
