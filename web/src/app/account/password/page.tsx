import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { PasswordForm } from "@/components/account/profile-form";

export const metadata: Metadata = { title: "Change password", robots: { index: false, follow: false } };

export default async function AccountPasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account/password");

  return (
    <div>
      <h2 className="text-xl">Change password</h2>
      <p className="mt-1 mb-6 max-w-md text-sm text-ink-soft">
        Choose a password you don&apos;t use anywhere else. Changing it ends every other signed-in session, including the
        mobile app.
      </p>
      <PasswordForm />
      <p className="mt-6 text-xs text-ink-soft">
        Forgotten your current password?{" "}
        <a href="/forgot-password" className="text-clay hover:underline">
          Reset it by email code
        </a>
        .
      </p>
    </div>
  );
}
