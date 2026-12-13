import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/redirect";
import { authNotice } from "@/lib/auth-notice";
import { AuthForm } from "@/components/auth/auth-form";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const { next, reason } = await searchParams;
  const user = await getCurrentUser().catch(() => null);
  if (user) redirect(safeNext(next));

  const notice = authNotice(reason);

  return (
    <div className="shell flex min-h-[60vh] items-center justify-center py-16">
      <div className="w-full max-w-sm">
        <p className="eyebrow">Welcome back</p>
        <h1 className="mt-3 text-3xl">Sign in</h1>
        <p className="mt-2 text-sm text-sand/70">
          Sign in with the email and password you verified when you created your account.
        </p>
        {notice ? (
          <div className="mt-6 border border-clay/40 bg-clay/10 px-4 py-3">
            <p className="text-sm font-medium text-ivory">{notice.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-sand/70">{notice.body}</p>
          </div>
        ) : null}
        <div className="mt-8">
          <AuthForm mode="login" next={safeNext(next)} reason={reason} />
        </div>
      </div>
    </div>
  );
}
