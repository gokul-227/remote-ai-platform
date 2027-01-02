import { publicMetadata } from "@/lib/share";
import type { Metadata } from "next";
import Link from "@/components/QuietLink";
import { PublicFrame } from "../PublicChrome";
import { PublicContact } from "../PublicContact";
import { PageHero } from "@/components/PageHero";
import { Art, type ArtName, type Cat } from "@/components/Art";
import { LAST_UPDATED } from "@/figma/legal_content";

export const metadata: Metadata = publicMetadata({
  title: "About Remote AI Platform | Remote AI Platform",
  description: "Remote AI Platform connects professionals with remote jobs and freelance work.",
  path: "/about",
});

/** Every line is true of the product today (same facts as ABOUT in legal_content.ts). */
const DOES: { art: ArtName; cat: Cat; title: string; text: string; href: string; link: string }[] = [
  { art: "jobs", cat: "blue", title: "Find remote work", text: "Search remote jobs gathered from many job boards, with filters for location, time zone and work type.", href: "/remote-jobs", link: "Browse remote jobs" },
  { art: "assistant", cat: "violet", title: "A profile that works for you", text: "Build a professional profile, optionally with help from AI to import your resume, and see why each job fits.", href: "/#register", link: "Create your profile" },
  { art: "work", cat: "amber", title: "Agree the work clearly", text: "Apply, message, send proposals and sign contracts with milestones both sides can see.", href: "/remote-jobs/freelance", link: "Find freelance work" },
  { art: "projects", cat: "emerald", title: "Deliver together", text: "Boards, documents, spreadsheets, slides, files and meetings for the team you hired or joined.", href: "/#explore", link: "Explore everything" },
  { art: "groups", cat: "rose", title: "Grow your network", text: "Join communities and groups to learn from other professionals and meet the people work comes from.", href: "/people", link: "Find people" },
];

const PRINCIPLES: { cat: Cat; title: string; text: string }[] = [
  { cat: "blue", title: "Transparency", text: "Matches are explained, and AI output is always yours to review and edit." },
  { cat: "emerald", title: "Privacy", text: "You control your profile visibility and your data, and we never sell it." },
  { cat: "violet", title: "Fairness", text: "People make hiring decisions, not algorithms." },
];

export default function Page() {
  return (
    <PublicFrame wide>
      <PageHero
        strong
        id="about-title"
        art="home"
        eyebrow="About us"
        title="One place to find remote work and get it done"
        sub="Remote AI Platform connects professionals with remote jobs and freelance work, and gives organisations the tools to find, hire and work with them, all in one place."
        actions={
          <>
            <Link className="rap-hero-btn" href="/#register">Create your free account</Link>
            <Link className="rap-hero-btn rap-hero-btn-ghost" href="/remote-jobs">Browse remote jobs</Link>
          </>
        }
      />

      <section aria-labelledby="about-does" className="rap-about-section">
        <h2 id="about-does">What you can do</h2>
        <ul className="rap-about-grid">
          {DOES.map((d) => (
            <li key={d.title} className="rap-about-card rap-lift" data-cat={d.cat}>
              <Art name={d.art} className="rap-about-art" />
              <h3>{d.title}</h3>
              <p>{d.text}</p>
              <Link href={d.href}>
                {d.link} <span aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="about-principles" className="rap-about-section">
        <h2 id="about-principles">Our principles</h2>
        <ul className="rap-about-principles">
          {PRINCIPLES.map((p, i) => (
            <li key={p.title} data-cat={p.cat}>
              <span className="rap-cat-tile" data-solid aria-hidden="true">{i + 1}</span>
              <div>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="rap-about-note">
          Searching and viewing jobs on Remote AI Platform is free, as are 30 job applications in any 7 days; paid
          features are listed on our <Link href="/pricing">pricing page</Link>.
        </p>
      </section>

      <section aria-labelledby="about-contact" className="rap-about-section rap-about-contact">
        <div>
          <h2 id="about-contact">Talk to us</h2>
          <p>Questions, press or partnerships: <PublicContact /></p>
          <p className="rap-about-updated">Last updated {LAST_UPDATED}.</p>
        </div>
        <nav aria-label="More about us">
          <Link href="/trust">Trust and safety</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/help">Help center</Link>
        </nav>
      </section>
    </PublicFrame>
  );
}
