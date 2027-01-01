import type { ArtName, Cat } from "@/components/Art";

export const tools: { slug: string; title: string; description: string; art: ArtName; cat: Cat; short: string }[] = [
  {
    slug: "resume-checker",
    title: "Free resume and ATS checker",
    art: "tools",
    cat: "emerald",
    short: "Score your resume and get fixes",
    description:
      "Check an English resume for clear sections, measurable results and keywords from a job description. Get a score and practical fixes in your browser.",
  },
  {
    slug: "salary-explorer",
    title: "Remote salary explorer",
    art: "salary",
    cat: "amber",
    short: "See advertised pay by role and place",
    description:
      "Compare advertised pay by role and location. Explore median salaries from recent remote job postings, grouped by currency and pay period.",
  },
  {
    slug: "job-keywords",
    title: "Job description keyword extractor",
    art: "search",
    cat: "violet",
    short: "Find the skills a posting asks for",
    description:
      "Find recurring terms in an English job description and decide which skills to highlight in your application.",
  },
  {
    slug: "job-scam-check",
    title: "Is this remote job real? Free scam checklist",
    art: "trust",
    cat: "rose",
    short: "Spot a fake offer in a minute",
    description:
      "Check a job offer against the warning signs official fraud advice names: fees, cheques, reshipping, task apps and more. Runs in your browser; nothing is sent.",
  },
];
