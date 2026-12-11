import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_FAQS } from "@/lib/faq";
import { listFaqs } from "@/lib/services/content";

export const metadata: Metadata = { title: "FAQs", robots: { index: false, follow: false } };

export default async function AccountFaqsPage() {
  const stored = await listFaqs(true);
  const faqs = stored.length > 0 ? stored.map((faq) => ({ q: faq.question, a: faq.answer })) : DEFAULT_FAQS;

  return (
    <div>
      <h2 className="text-xl">Frequently asked</h2>
      <p className="mt-1 text-sm text-sand/70">
        Still stuck?{" "}
        <Link href="/account/support" className="text-[#d99055] hover:underline">
          Write to the studio
        </Link>{" "}
        and a person answers.
      </p>

      <div className="mt-6 divide-y divide-ivory/12 border-y border-ivory/12">
        {faqs.map((item) => (
          <details key={item.q} className="group py-4">
            <summary className="flex cursor-pointer items-start justify-between gap-4 text-[0.9375rem]">
              <span>{item.q}</span>
              <span aria-hidden className="text-sand/70 group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-sand/70">{item.a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
