import type { Metadata } from "next";
import { POLICIES } from "@/lib/brand";
import { ContactForm } from "@/components/site/contact-form";
import { CmsProse } from "@/components/site/cms-prose";
import { getPage, getStoreSettings } from "@/lib/services/content";

export const metadata: Metadata = {
  title: "Contact us",
  description: "Questions about an order, a candle or a bulk enquiry? Write to the Ember & Wick studio.",
  alternates: { canonical: "/contact" },
};

export default async function ContactPage() {
  const [settings, page] = await Promise.all([getStoreSettings(), getPage("contact")]);
  const intro = page?.body.trim() ?? "";

  return (
    <div className="shell grid gap-12 py-12 md:grid-cols-2 md:py-16">
      <div>
        <p className="eyebrow">Say hello</p>
        <h1 className="mt-3 text-4xl">{page?.overridden && page.title ? page.title : "Contact the studio"}</h1>
        {page?.summary ? <p className="mt-4 text-sand/70">{page.summary}</p> : null}
        {intro ? (
          <CmsProse text={intro} className="mt-4" />
        ) : (
          <p className="mt-4 text-sand/70">
            We answer every message ourselves, usually within one business day. For order issues, include your
            order number so we can look it up quickly.
          </p>
        )}

        <dl className="mt-8 space-y-5 text-sm">
          <div>
            <dt className="eyebrow">Email</dt>
            <dd className="mt-1">
              <a href={`mailto:${settings.supportEmail}`} className="text-[#d99055] hover:underline">
                {settings.supportEmail}
              </a>
            </dd>
          </div>
          <div>
            <dt className="eyebrow">Phone</dt>
            <dd className="mt-1 text-sand/70">
              {settings.supportPhone}
              {settings.supportHours ? ` · ${settings.supportHours}` : ""}
            </dd>
          </div>
          <div>
            <dt className="eyebrow">Studio address</dt>
            <dd className="mt-1 text-sand/70">{settings.supportAddress}</dd>
          </div>
          <div>
            <dt className="eyebrow">Dispatch</dt>
            <dd className="mt-1 text-sand/70">
              {POLICIES.dispatchDays} · {POLICIES.deliveryEstimate}
            </dd>
          </div>
        </dl>
      </div>

      <div>
        <ContactForm />
      </div>
    </div>
  );
}
