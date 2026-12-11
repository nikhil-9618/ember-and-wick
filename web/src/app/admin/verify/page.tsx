import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { sha256Hex } from "@/lib/crypto";
import { recordAudit } from "@/lib/services/audit";

export const metadata: Metadata = {
  title: "Confirm your staff email",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Turns a new staff account on. The link in the invitation email carries a
 * random token; only its SHA-256 hash is stored, and it stops working after
 * seven days or after the first successful confirmation.
 */
export default async function ConfirmStaffEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const clean = (token ?? "").trim();

  let state: "missing" | "invalid" | "expired" | "done" = "missing";
  let email: string | null = null;

  if (clean.length >= 32) {
    const db = await getDb();
    const hash = await sha256Hex(clean);
    const row = (await db.users.findOne({ staff_invite_token_hash: hash } as any)) as any;

    if (!row) {
      state = "invalid";
    } else if (row.staff_invite_expires_at && row.staff_invite_expires_at < new Date().toISOString()) {
      state = "expired";
    } else {
      const now = new Date().toISOString();
      const updated = await db.users.updateOne(
        { _id: row._id, staff_invite_token_hash: hash },
        {
          $set: { email_verified_at: now, updated_at: now },
          $unset: { staff_invite_token_hash: "", staff_invite_expires_at: "" },
        } as any,
      );
      state = (updated as any).modifiedCount === 1 ? "done" : "invalid";
      email = row.email ?? null;
      if (state === "done") {
        await recordAudit({
          actor: { id: row._id, email: row.email },
          action: "staff.email_confirmed",
          entityType: "user",
          entityId: row._id,
          summary: `Confirmed the staff email for ${row.email}`,
        });
      }
    }
  }

  const copy = {
    missing: { title: "No link token", body: "This page needs the link from the invitation email." },
    invalid: { title: "This link is not valid", body: "It was already used, or the account was removed. Ask a Super Admin for a new invitation." },
    expired: { title: "This link has expired", body: "Invitation links work for seven days. Ask a Super Admin to send a new one." },
    done: { title: "Email confirmed", body: `${email ?? "Your address"} is confirmed. You can sign in at the staff portal with the temporary password.` },
  }[state];

  return (
    <div className="shell max-w-2xl py-20">
      <p className="text-[0.6875rem] uppercase tracking-[0.24em] text-sand/70">Staff portal</p>
      <h1 className="mt-3 text-3xl text-ivory">{copy.title}</h1>
      <p className="mt-3 text-sm text-sand/70">{copy.body}</p>

      {state === "done" ? (
        <>
          <p className="mt-5 border border-[#9db08f]/40 bg-[#9db08f]/10 px-3 py-2 text-sm text-[#9db08f]">
            The account is active. The next step asks for an authenticator app.
          </p>
          <Link
            href="/admin/login"
            className="mt-6 inline-block bg-ivory px-5 py-2.5 text-sm text-ink hover:bg-sand"
          >
            Go to the staff sign-in
          </Link>
        </>
      ) : (
        <Link href="/admin/login" className="mt-6 inline-block text-sm text-[#d99055] underline-offset-4 hover:underline">
          Back to the staff sign-in
        </Link>
      )}
    </div>
  );
}
