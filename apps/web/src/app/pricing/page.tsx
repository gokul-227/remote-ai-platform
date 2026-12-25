import type { Metadata } from "next";
import { PublicFrame } from "../PublicChrome";
import { fetchCatalog, plans, amount } from "@/lib/billing";
import { PricingView } from "./PricingView";
import { PublicDiscoveryHero } from "../PublicDiscoveryHero";

export const metadata: Metadata = {
  title: "Pricing | Remote AI Platform",
  description:
    "Compare Free, Plus, Pro, Max, Ultra and Business. See monthly and yearly prices in euros and planned limits. Paid plans are free during launch.",
  alternates: { canonical: "/pricing" },
};

export default async function Page() {
  const catalog = await fetchCatalog();
  return (
    <PublicFrame wide>
      {!catalog.enabled && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Product",
              name: "Remote AI Platform",
              description: "Planned prices after launch. Paid plans are free during launch.",
              offers: plans.flatMap(({ name, monthly_cents }) =>
                monthly_cents === null
                  ? []
                  : (monthly_cents === 0 ? [false] : [false, true]).map((yearly) => ({
                      "@type": "Offer",
                      name: name + (monthly_cents === 0 ? "" : yearly ? " yearly" : " monthly"),
                      price: amount(monthly_cents, yearly),
                      priceCurrency: "EUR",
                      availability:
                        monthly_cents === 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                    })),
              ),
            }).replace(/</g, "\\u003c"),
          }}
        />
      )}
      {/* The live catalogue view has its own "Pricing" heading; the launch hero would be a second h1
          and would promise free paid plans next to checkout buttons. */}
      {!catalog.enabled && (
        <PublicDiscoveryHero eyebrow="Clear plans for every stage" title="Choose the tools your work needs." description="Explore available plans for your career, projects and team. Paid plans are free during launch." stats={[{ label: "Plans listed", value: plans.length, icon: "layers" }, { label: "Launch offer", value: "Free", icon: "spark", tone: "green" }]} links={[{ label: "Browse remote jobs", href: "/remote-jobs" }, { label: "Read the guides", href: "/guides" }]} />
      )}
      <PricingView catalog={catalog} />
    </PublicFrame>
  );
}
