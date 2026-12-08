import type { Metadata } from "next";
import { messageFrom } from "@/lib/admin-guard";
import { getStoreSettings } from "@/lib/services/content";
import { getPaymentConfig } from "@/lib/config";
import { emailConfigIssue, lastEmailFailure } from "@/lib/services/email";
import { saveStoreSettingsAction } from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Settings", robots: { index: false, follow: false } };

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireCapabilityPage("settings", "read");
  const flash = messageFrom(await searchParams);
  const [settings, payment, emailIssue, emailFailure] = await Promise.all([
    getStoreSettings(),
    getPaymentConfig(),
    emailConfigIssue(),
    lastEmailFailure(),
  ]);

  return (
    <div>
      <h1 className="text-2xl">Settings</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Store contact details and the storefront announcement. Keys and secrets stay in Vercel environment variables and are
        never shown here.
      </p>

      {flash.notice ? <p className="mt-4 border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage">{flash.notice}</p> : null}
      {flash.error ? <p className="mt-4 border border-clay/40 bg-clay/10 px-3 py-2 text-sm text-clay-dark">{flash.error}</p> : null}

      <form action={saveStoreSettingsAction} className="mt-6 max-w-xl space-y-4 border border-line p-4">
        <label className="block">
          <span className="eyebrow">Support email</span>
          <input
            name="supportEmail"
            type="email"
            defaultValue={settings.supportEmail}
            required
            className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="eyebrow">Support phone</span>
          <input name="supportPhone" defaultValue={settings.supportPhone} className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm" />
        </label>
        <label className="block">
          <span className="eyebrow">Storefront announcement</span>
          <input
            name="announcement"
            defaultValue={settings.announcement}
            maxLength={160}
            placeholder="Leave empty to hide the strip"
            className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
          />
          <span className="mt-1 block text-xs text-ink-soft">
            Shown above the header on every storefront page. Active banners rotate alongside it.
          </span>
        </label>
        <label className="block">
          <span className="eyebrow">Gift note template</span>
          <textarea
            name="giftNoteTemplate"
            defaultValue={settings.giftNoteTemplate}
            rows={4}
            className="mt-1 w-full border border-line bg-ivory px-3 py-2 text-sm"
          />
          <span className="mt-1 block text-xs text-ink-soft">Packing instructions shown on the Gifting page.</span>
        </label>
        <button type="submit" className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark">
          Save settings
        </button>
      </form>

      <section className="mt-10 max-w-xl" aria-labelledby="status-heading">
        <h2 id="status-heading" className="text-lg">
          Service status
        </h2>
        <dl className="mt-3 divide-y divide-line border-y border-line text-sm">
          <div className="flex items-start justify-between gap-4 py-2">
            <dt className="text-ink-soft">Payments</dt>
            <dd className={payment.mode === "razorpay" ? "text-sage" : "text-clay-dark"}>
              {payment.mode === "razorpay" ? "Razorpay live" : payment.mode === "test" ? "Test mode (local only)" : "Not configured"}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-4 py-2">
            <dt className="text-ink-soft">Email</dt>
            <dd className={emailIssue || emailFailure
              ? "text-clay-dark"
              : "text-sage"}>
              {emailIssue ?? (emailFailure
                ? `Configured, but ${emailFailure.provider} rejected the last message (HTTP ${emailFailure.status}): ${emailFailure.response}`
                : "Configured, last delivery accepted")}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-4 py-2">
            <dt className="text-ink-soft">Webhook secret</dt>
            <dd className={payment.webhookSecret ? "text-sage" : "text-clay-dark"}>
              {payment.webhookSecret ? "Set" : "Missing — webhook events are rejected"}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-ink-soft">
          Change these in Vercel → Project → Settings → Environment Variables, then redeploy. Never paste a secret into this
          page.
        </p>
      </section>
    </div>
  );
}
