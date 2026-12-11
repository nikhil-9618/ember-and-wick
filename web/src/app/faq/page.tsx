import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_FAQS } from "@/lib/faq";
import { listFaqs } from "@/lib/services/content";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: "FAQs",
  description: "Answers about candle care, shipping, returns and payments at Ember & Wick.",
  alternates: { canonical: "/faq" },
};

export default async function FaqPage() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const stored = await listFaqs(true);
  const faqs = stored.length > 0 ? stored.map((faq) => ({ q: faq.question, a: faq.answer })) : DEFAULT_FAQS;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };

  return (
    <div className="shell max-w-3xl py-12 md:py-16">
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <p className="eyebrow">Help</p>
      <h1 className="mt-3 text-4xl">Frequently asked</h1>
      <p className="mt-4 text-sand/70">
        Everything about burning, shipping and returns. Still stuck?{" "}
        <Link href="/contact" className="text-[#d99055] underline underline-offset-4">
          Write to the studio
        </Link>
        .
      </p>

      <div className="mt-10 divide-y divide-ivory/12 border-y border-ivory/12">
        {faqs.map((item) => (
          <details key={item.q} className="group py-4">
            <summary className="flex cursor-pointer items-start justify-between gap-4 text-[0.9375rem]">
              <span>{item.q}</span>
              <span aria-hidden className="text-sand/70 group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-3 max-w-2xl whitespace-pre-wrap text-sm leading-relaxed text-sand/70">{item.a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
