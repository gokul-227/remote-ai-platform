import type { Metadata } from "next";
import { PublicFrame } from "../PublicChrome";
import { fetchCatalog } from "@/lib/billing";
import { PricingView } from "./PricingView";

export const metadata: Metadata = {
  title: "Pricing | Remote AI Platform",
  description:
    "Job search is free, with a weekly allowance of free applications. Optional paid plans for employers and members, prices in euros.",
  alternates: { canonical: "/pricing" },
};

export default async function Page() {
  const catalog = await fetchCatalog();
  return (
    <PublicFrame wide>
      <PricingView catalog={catalog} />
    </PublicFrame>
  );
}
