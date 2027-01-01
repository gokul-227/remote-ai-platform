import { publicMetadata } from "@/lib/share";
import type { Metadata } from "next";
import { PublicFrame } from "../PublicChrome";
import { fetchCatalog, listNames, planNames, plans } from "@/lib/billing";
import { PricingView } from "./PricingView";
import { PublicDiscoveryHero } from "../PublicDiscoveryHero";

export const metadata: Metadata = publicMetadata({
  title: "Pricing | Remote AI Platform",
  description:
    `Compare ${listNames(planNames)} and their planned limits. Paid plans are free during launch.`,
  path: "/pricing",
});

export default async function Page() {
  const catalog = await fetchCatalog();
  return (
    <PublicFrame wide>
      {catalog.enabled && catalog.items.length > 0 && (
        // Offers only while billing is on, priced from the catalogue checkout charges (never while off).
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Product",
              name: "Remote AI Platform",
              description: "Plans for remote professionals, freelancers and hiring teams.",
              offers: catalog.items
                .filter((i) => i.is_active && i.mode === "subscription")
                .map((i) => ({
                  "@type": "Offer",
                  name: `${i.name} ${i.billing_interval === "year" ? "yearly" : "monthly"}`,
                  price: (i.price_cents / 100).toFixed(2),
                  priceCurrency: "EUR",
                  availability: "https://schema.org/InStock",
                })),
            }).replace(/</g, "\\u003c"),
          }}
        />
      )}
      {/* The live catalogue view has its own "Pricing" heading; the launch hero would be a second h1
          and would promise free paid plans next to checkout buttons. */}
      {!catalog.enabled && (
        <PublicDiscoveryHero art="pricing"
          eyebrow="Clear plans for every stage"
          title="Choose the tools your work needs."
          description="Explore available plans for your career, projects and team. Paid plans are free during launch."
          stats={[
            { label: "Plans listed", value: plans.length, icon: "layers" },
            { label: "Launch offer", value: "Free", icon: "spark", tone: "green" },
          ]}
          links={[
            { label: "Browse remote jobs", href: "/remote-jobs" },
            { label: "Read the guides", href: "/guides" },
          ]}
        />
      )}
      <PricingView catalog={catalog} />
    </PublicFrame>
  );
}
