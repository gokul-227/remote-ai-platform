import { socialMetadata } from "@/lib/share";
import { SITE_URL } from "@/lib/site";
import { JsonLd, PublicFrame } from "../PublicChrome";
import { Join } from "./Join";
const title = "Join Remote AI Platform";
const description = "Create a free profile, find remote jobs and work with colleagues in a shared workspace.";
export const metadata = {
  title,
  description,
  alternates: { canonical: "/join" },
  ...socialMetadata({ title, description, path: "/join" }),
};
export default function Page() {
  return (
    <PublicFrame>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: title,
          description,
          url: (SITE_URL || "https://remoteaiplatform.com") + "/join",
        }}
      />
      <section className="rounded-3xl bg-gradient-to-br from-blue-900 to-indigo-700 p-8 text-white">
        <h1 className="mb-4 text-3xl font-bold">{title}</h1>
        <p>{description}</p>
        <Join />
      </section>
    </PublicFrame>
  );
}
