import type { Metadata } from "next";
import { requireCapabilityPage } from "@/lib/admin-guard";
import { AdminPasswordPanel } from "@/components/admin/password-panel";

export const metadata: Metadata = { title: "Change password", robots: { index: false, follow: false } };

export default async function AdminPasswordPage() {
  const staff = await requireCapabilityPage("dashboard", "read", "/admin/password");

  return (
    <div>
      <h1 className="text-2xl">Change password</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Signed in as {staff.email}. Choose a password you do not use anywhere else.
      </p>
      <div className="mt-6 max-w-xl border border-line p-4">
        <AdminPasswordPanel />
      </div>
    </div>
  );
}
