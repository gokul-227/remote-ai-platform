import { publicMetadata } from "@/lib/share";
import type { Metadata } from "next";
import { PublicLegalPage } from "../PublicLegalPage";
import { SECURITY } from "@/figma/legal_content";

export const metadata: Metadata = publicMetadata({
  title: "Trust and Security | Remote AI Platform",
  description: "How Remote AI Platform protects accounts and data, and how to report a vulnerability.",
  path: "/trust",
});

export default function Page() {
  return <PublicLegalPage title="Trust and Security" lead="How we protect your account, and how to spot a fake offer." sections={SECURITY} />;
}
