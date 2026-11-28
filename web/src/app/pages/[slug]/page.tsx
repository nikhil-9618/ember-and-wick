import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ManagedPageView } from "@/components/site/managed-page";
import { getPage, MANAGED_PAGES } from "@/lib/services/content";

export const dynamic = "force-dynamic";

const SHIPPED_BODIES: Record<string, string> = {
  shipping: `Orders are dispatched from our Bengaluru studio in 1-2 business days. Delivery across India usually takes 3-6 business days, depending on your PIN code.

We ship with reputable courier partners and add a tracking number to your account and to the notification feed as soon as the parcel is picked up.

Shipping is free on orders above ₹1,499. Below that a flat fee is shown at checkout before you pay.

If a parcel arrives damaged, send us a photo within 48 hours and we will replace it free of charge.`,
  care: `Trim the wooden wick to 3-4 mm before every burn and pinch off the charred tip. A short wick is the difference between a steady flame and a smoking one.

On the first burn, let the melt pool reach the edge of the vessel — usually 2-3 hours. This sets the memory of the wax and prevents tunnelling.

Never burn a candle for more than 4 hours at a time, and never leave it unattended or near a draught. Keep it away from children, pets and anything flammable.

Store the candle with the lid on, away from direct sunlight, so the essential oils stay bright.`,
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const known = MANAGED_PAGES.find((page) => page.slug === slug);
  return {
    title: known?.title ?? "Page",
    description: known?.summary,
    robots: { index: true, follow: true },
  };
}

export default async function ManagedPageRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const known = MANAGED_PAGES.find((page) => page.slug === slug);
  if (!known) notFound();

  const page = await getPage(slug);
  if (!page) notFound();

  return (
    <ManagedPageView
      page={page.body.trim() ? page : { ...page, body: SHIPPED_BODIES[slug] ?? "" }}
      eyebrow="Help"
    />
  );
}
