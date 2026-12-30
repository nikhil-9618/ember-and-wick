import type { Metadata } from "next";
import Link from "next/link";
import { listPartners, PARTNER_KIND_LABELS, type PartnerKind } from "@/lib/services/cms";

export const metadata: Metadata = {
  title: "Clients & partners",
  description: "The clients, business partners and strategic alliances that work with the Ember & Wick studio.",
  alternates: { canonical: "/partners" },
};

const ORDER: PartnerKind[] = ["client", "partner", "alliance"];

export default async function PartnersPage() {
  const partners = await listPartners(true);
  const groups = ORDER.map((kind) => ({ kind, items: partners.filter((item) => item.kind === kind) })).filter(
    (group) => group.items.length > 0,
  );

  return (
    <div className="shell max-w-5xl py-12 md:py-16">
      <p className="eyebrow">Clients &amp; partners</p>
      <h1 className="mt-3 text-4xl md:text-5xl">Good company.</h1>
      <p className="mt-4 max-w-2xl text-sand/70">
        We work with a small number of clients, stockists and collaborators each year. These are the people who
        carry our candles into their spaces, and who help us make them better.
      </p>

      {groups.length === 0 ? (
        <p className="mt-10 border border-ivory/12 bg-ivory/[0.03] p-6 text-sm text-sand/70">
          Our partner list is being updated. To work with the studio, write to us through the{" "}
          <Link href="/contact" className="text-[#d99055] underline underline-offset-4">
            contact page
          </Link>
          .
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.kind} className="mt-12">
            <h2 className="eyebrow">{PARTNER_KIND_LABELS[group.kind]}s</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.items.map((partner) => {
                const content = (
                  <>
                    <div className="flex h-20 items-center justify-center border border-ivory/10 bg-ivory/[0.04] p-3">
                      {partner.logoUrl ? (
                        <img src={partner.logoUrl} alt={`${partner.name} logo`} loading="lazy" className="max-h-14 max-w-full object-contain" />
                      ) : (
                        <span className="font-display text-lg text-ivory">{partner.name}</span>
                      )}
                    </div>
                    <h3 className="mt-4 text-lg text-ivory">{partner.name}</h3>
                    {partner.description ? (
                      <p className="mt-2 text-sm leading-relaxed text-sand/70">{partner.description}</p>
                    ) : null}
                  </>
                );
                return (
                  <article key={partner.id} className="border border-ivory/12 bg-ivory/[0.03] p-5">
                    {partner.websiteUrl ? (
                      <a
                        href={partner.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block hover:text-clay"
                      >
                        {content}
                      </a>
                    ) : (
                      content
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))
      )}

      <div className="mt-12 border-t border-ivory/12 pt-8">
        <Link href="/contact" className="bg-ivory px-6 py-3 text-sm text-ink hover:bg-sand">
          Start a conversation
        </Link>
      </div>
    </div>
  );
}
