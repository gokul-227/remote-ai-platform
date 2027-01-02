import { publicMetadata } from "@/lib/share";
import type { Metadata } from "next";
import { PublicLegalPage } from "../PublicLegalPage";
import { CONTACT } from "@/figma/legal_content";

export const metadata: Metadata = publicMetadata({
  title: "Contact us | Remote AI Platform",
  description: "How to reach Remote AI Platform for help, privacy requests and security reports.",
  path: "/contact",
});

export default function Page() {
  return <PublicLegalPage title="Contact us" lead="Write to us about your account, your data or something that is not right." sections={CONTACT} />;
}
