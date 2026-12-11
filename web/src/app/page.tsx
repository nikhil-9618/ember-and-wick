import type { Metadata } from "next";
import { ExperienceLanding } from "@/components/experience/experience-landing";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: { absolute: `${BRAND.name} — ${BRAND.tagline}` },
  description: BRAND.description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    title: `${BRAND.name} — ${BRAND.tagline}`,
    description: BRAND.description,
    url: "/",
    siteName: BRAND.name,
    images: [
      {
        url: "/images/atelier.jpg",
        width: 1200,
        height: 630,
        alt: "Candles on the Ember & Wick studio workbench in warm morning light",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND.name} — ${BRAND.tagline}`,
    description: BRAND.tagline,
    images: ["/images/atelier.jpg"],
  },
};

/**
 * The 3D landing page is the homepage. `/experience` renders the same page so
 * every existing link keeps working.
 */
export default function HomePage() {
  return <ExperienceLanding />;
}
