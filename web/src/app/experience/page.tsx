import type { Metadata } from "next";
import { ExperienceLanding } from "@/components/experience/experience-landing";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: "An evening with Ember & Wick — the candle experience",
  description:
    "A cinematic walk through Ember & Wick: hand-poured beeswax and soy candles, FSC wooden wicks and essential-oil blends. Find your evening, then shop the collection.",
  // `/` is now the 3D landing page, so this alias points there to avoid
  // duplicate content.
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    title: "An evening with Ember & Wick",
    description:
      "Light the moments that matter. Hand-poured candles with wooden wicks and essential-oil blends.",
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
    title: "An evening with Ember & Wick",
    description: "Light the moments that matter.",
    images: ["/images/atelier.jpg"],
  },
};

export default function ExperiencePage() {
  return <ExperienceLanding />;
}
