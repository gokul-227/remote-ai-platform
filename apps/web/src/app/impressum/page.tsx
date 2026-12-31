import { publicMetadata } from "@/lib/share";
import type { Metadata } from "next";
import { PublicLegalPage } from "../PublicLegalPage";
import { IMPRESSUM } from "@/figma/legal_content";

export const metadata: Metadata = publicMetadata({
  title: "Contact and legal notice | Remote AI Platform",
  description: "Provider information for Remote AI Platform.",
  path: "/impressum",
});

export default function Page() {
  return <PublicLegalPage title="Contact and legal notice" sections={IMPRESSUM} />;
}
