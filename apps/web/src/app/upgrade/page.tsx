import { publicMetadata } from "@/lib/share";
import type { Metadata } from "next";
import { PublicFrame } from "../PublicChrome";
import { fetchCatalog, listNames, planNames } from "@/lib/billing";
import { UpgradeView } from "./UpgradeView";

export const metadata: Metadata = publicMetadata({
  title: "Compare plans | Remote AI Platform",
  description:
    `Compare ${listNames(planNames)}. See monthly and yearly prices in euros and planned limits. Paid plans are free during launch.`,
  path: "/upgrade",
});

export default async function Page() {
  const catalog = await fetchCatalog();
  return (
    <PublicFrame wide>
      <UpgradeView catalog={catalog} />
    </PublicFrame>
  );
}
