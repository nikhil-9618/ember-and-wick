import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ProfileForm } from "@/components/account/profile-form";

export const metadata: Metadata = { title: "My profile", robots: { index: false, follow: false } };

export default async function AccountProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account/profile");

  return (
    <div>
      <h2 className="text-xl">My profile</h2>
      <p className="mt-1 mb-6 text-sm text-ink-soft">
        Member since {new Date(user.created_at).toLocaleDateString("en-IN", { dateStyle: "long" })} · signed in as {user.email}
      </p>
      <ProfileForm name={user.name} phone={user.phone} />
      <p className="mt-6 max-w-md text-xs text-ink-soft">
        Your email address is used to sign in and receive order updates, so it can only be changed by the studio. Write to
        support if you need to move the account.
      </p>
    </div>
  );
}
