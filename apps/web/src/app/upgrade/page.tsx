import type { Metadata } from "next";
import { PublicFrame } from "../PublicChrome";
import { fetchCatalog } from "@/lib/billing";
import { UpgradeView } from "./UpgradeView";

export const metadata: Metadata = {
  title: "Compare plans: Free, Plus, Freelancer, Hire and Hire Pro | Remote AI Platform",
  description: "What Free, Plus, Freelancer, Hire and Hire Pro include, with current prices in euros.",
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
