import { socialMetadata } from "@/lib/share";
import { SITE_URL } from "@/lib/site";
import { JsonLd, PublicFrame } from "../PublicChrome";
import { Join } from "./Join";
import { PublicWithRail, ToolsCard } from "../PublicRail";
import { Art } from "@/components/Art";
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
    <PublicFrame wide>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: title,
          description,
          url: (SITE_URL || "https://remoteaiplatform.com") + "/join",
        }}
      />
      <PublicWithRail here="/join" extra={<ToolsCard />}>
      <section className="rap-pub-tint" data-cat="blue">
        <Art name="auth" className="rap-head-art" />
        <h1 className="mb-4 text-3xl font-bold">{title}</h1>
        <p>{description}</p>
        <Join />
      </section>
      <section aria-labelledby="join-what" className="mt-6">
        <h2 id="join-what" className="mb-3 text-xl font-bold">
          What one free account includes
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ["Remote jobs, explained", "Daily remote listings from public job boards, with the reasons each one fits your profile."],
            ["A profile that works for you", "Import your resume, show your experience and decide who can find you."],
            ["Your professional network", "Connect with colleagues, join groups and follow companies hiring remotely."],
            ["A team workspace", "Boards, channels, meetings, documents and files for projects with others."],
          ].map(([head, body]) => (
            <div key={head} className="rap-rail-card">
              <h3 className="font-bold">{head}</h3>
              <p className="mt-1 text-sm text-slate-600">{body}</p>
            </div>
          ))}
        </div>
      </section>
      </PublicWithRail>
    </PublicFrame>
  );
}
