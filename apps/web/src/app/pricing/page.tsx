import type { Metadata } from "next";
import { PublicFrame } from "../PublicChrome";
import { fetchCatalog, plans, amount } from "@/lib/billing";
import { PricingView } from "./PricingView";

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
      <PricingView catalog={catalog} />
    </PublicFrame>
  );
}
