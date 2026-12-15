import type { Metadata } from "next";
import { messageFrom } from "@/lib/admin-guard";
import { getStoreSettings } from "@/lib/services/content";
import { getPaymentConfig } from "@/lib/config";
import { emailConfigIssue, explainEmailFailure, lastEmailFailure, ownerAlertAddress } from "@/lib/services/email";
import { totpStatus } from "@/lib/services/totp";
import { TotpPanel } from "@/components/admin/totp-panel";
import { saveStoreSettingsAction } from "./actions";

import { requireCapabilityPage } from "@/lib/admin-guard";
export const metadata: Metadata = { title: "Settings", robots: { index: false, follow: false } };

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const staff = await requireCapabilityPage("settings", "read");
  const flash = messageFrom(await searchParams);
  const [settings, payment, emailIssue, emailFailure, secondFactor, alertEmail] = await Promise.all([
    getStoreSettings(),
    getPaymentConfig(),
    emailConfigIssue(),
    lastEmailFailure(),
    totpStatus(staff.id),
    ownerAlertAddress(),
  ]);
  const emailFailureReason = emailFailure ? explainEmailFailure(emailFailure) : null;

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
            {emailIssue ? (
              <dd className="max-w-sm text-right text-clay-dark">
                <p className="font-medium">Email is not set up yet.</p>
                <p className="mt-1">{emailIssue}</p>
              </dd>
            ) : emailFailure && emailFailureReason ? (
              <dd className="max-w-sm text-right text-clay-dark">
                <p className="font-medium">{emailFailureReason.summary}</p>
                <p className="mt-1">{emailFailureReason.fix}</p>
                <details className="mt-2 text-left">
                  <summary className="cursor-pointer text-xs text-ink-soft underline underline-offset-4">
                    Provider detail
                  </summary>
                  <pre className="mt-1 whitespace-pre-wrap break-words border border-line bg-sand/20 p-2 text-xs text-ink-soft">
                    {`${emailFailure.provider} · HTTP ${emailFailure.status} · ${emailFailure.at}\nfrom: ${emailFailure.from ?? "unknown"}\n\n${emailFailure.response}`}
                  </pre>
                </details>
              </dd>
            ) : (
              <dd className="text-sage">Configured, last delivery accepted</dd>
            )}
          </div>
          <div className="flex items-start justify-between gap-4 py-2">
            <dt className="text-ink-soft">Webhook secret</dt>
            <dd className={payment.webhookSecret ? "text-sage" : "text-clay-dark"}>
              {payment.webhookSecret ? "Set" : "Missing — webhook events are rejected"}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-4 py-2">
            <dt className="text-ink-soft">Owner alerts</dt>
            <dd className="text-right">{alertEmail}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-ink-soft">
          Change these in Vercel → Project → Settings → Environment Variables, then redeploy. Never paste a secret into this
          page.
        </p>
      </section>

      <section className="mt-10 max-w-xl border-t border-line pt-6" aria-labelledby="second-factor-heading">
        <h2 id="second-factor-heading" className="text-lg">
          Second factor
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          An authenticator app adds a 6-digit code after the password on this account. Your other sessions end when
          you turn it on or off.
        </p>
        <TotpPanel
          enabled={secondFactor.enabled}
          pending={secondFactor.pending}
          recoveryCodesLeft={secondFactor.recoveryCodesLeft}
          enabledAt={secondFactor.enabledAt}
        />
      </section>
    </div>
  );
}
