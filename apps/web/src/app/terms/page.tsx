import { publicMetadata } from "@/lib/share";
import type { Metadata } from "next";
import { PublicLegalPage } from "../PublicLegalPage";
import { TERMS } from "@/figma/legal_content";

export const metadata: Metadata = publicMetadata({
  title: "Terms of Service | Remote AI Platform",
  description: "The terms that apply when you use Remote AI Platform.",
  path: "/terms",
});

export default function Page() {
  return <PublicLegalPage title="Terms of Service" sections={TERMS} />;
}
