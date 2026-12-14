import type { Metadata } from "next";
import { PublicFrame } from "../PublicChrome";
import { fetchCatalog } from "@/lib/billing";
import { UpgradeView } from "./UpgradeView";

export const metadata: Metadata = {
  title: "Compare plans: Free, Pro, Pro Max and Ultra | Remote AI Platform",
  description: "What Free, Pro, Pro Max and Ultra include, with current monthly prices in euros.",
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
