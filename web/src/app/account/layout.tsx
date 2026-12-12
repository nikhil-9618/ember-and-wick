import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { isStaffRole } from "@/lib/permissions";
import { AccountNav } from "@/components/account/account-nav";

export const dynamic = "force-dynamic";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account");
  // The panel is a separate product; a staff account never lands in the customer account area.
  if (isStaffRole(user.role)) redirect("/admin");

  return (
    <div className="shell py-10 md:py-14">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="eyebrow">Ember &amp; Wick</p>
          <h1 className="mt-1 text-3xl md:text-4xl">My account</h1>
        </div>
        <p className="text-sm text-sand/70">
          {user.name} · {user.email}
        </p>
      </div>

      <div className="mt-8 grid gap-10 md:grid-cols-[13rem_1fr]">
        <aside className="h-fit min-w-0 md:sticky md:top-24">
          <AccountNav isAdmin={isStaffRole(user.role)} />
        </aside>
        <div className="min-w-0">
          {children}
          <p className="mt-12 border-t border-ivory/12 pt-4 text-xs text-sand/70">
            Need help?{" "}
            <Link href="/account/support" className="text-[#d99055] hover:underline">
              Write to the studio
            </Link>{" "}
            — we reply within one business day.
          </p>
        </div>
      </div>
    </div>
  );
}
