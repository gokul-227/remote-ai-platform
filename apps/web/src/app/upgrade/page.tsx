import type { Metadata } from "next";
import { PublicFrame } from "../PublicChrome";
import { fetchCatalog } from "@/lib/billing";
import { UpgradeView } from "./UpgradeView";

export const metadata: Metadata = {
  title: "Compare plans: Free, Premium and Hire | Remote AI Platform",
  description: "What Free, Premium and Hire include, with current prices in euros.",
  alternates: { canonical: "/upgrade" },
};

export default async function Page() {
  const catalog = await fetchCatalog();
  return (
    <PublicFrame>
      <UpgradeView catalog={catalog} />
    </PublicFrame>
  );
}
