import type { Metadata } from "next";
import Link from "@/components/QuietLink";
import { Ic } from "@/figma/icons";
import { PublicFrame } from "./PublicChrome";
import { Art } from "@/components/Art";

// A 404 gets its own title and stays out of the index instead of inheriting the home page's.
export const metadata: Metadata = {
  title: "Page not found | Remote AI Platform",
  description:
    "This page doesn’t exist or is no longer available. Browse remote jobs, companies hiring and guides instead.",
  robots: { index: false, follow: true },
};

const PLACES = [
  { href: "/remote-jobs", icon: "briefcase", tone: 0, title: "Remote jobs", text: "Browse every open remote role." },
  {
    href: "/remote-jobs/at",
    icon: "building",
    tone: 1,
    title: "Companies hiring",
    text: "See who is hiring remotely.",
  },
  { href: "/guides", icon: "compass", tone: 4, title: "Remote work guides", text: "Practical advice for remote work." },
  { href: "/help", icon: "support", tone: 2, title: "Help center", text: "Answers about your account." },
  { href: "/tools", icon: "check", tone: 3, title: "Free career tools", text: "Check your resume and remote pay." },
] as const;

export default function NotFound() {
  return (
    <PublicFrame wide>
      <section className="rap-notfound" aria-labelledby="nf-title">
        <Art name="lost" className="rap-hero-art" />
        <h1 id="nf-title" className="text-2xl font-bold">
          Page not found
        </h1>
        <p className="mt-3">This page doesn’t exist or is no longer available.</p>
        <Link href="/#jobs" className="rap-pub-cta mt-6">
          Browse remote jobs
        </Link>
      </section>
      <ul className="rap-notfound-links" aria-label="Where to go next">
        {PLACES.map((p) => (
          <li key={p.href}>
            <Link href={p.href} className="rap-pub-card rap-pub-pillar rap-notfound-link">
              <span className="rap-pub-pillar-icon" data-tone={p.tone} aria-hidden>
                <Ic n={p.icon} s={22} />
              </span>
              <span>
                <b>{p.title}</b>
                <span>{p.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </PublicFrame>
  );
}
