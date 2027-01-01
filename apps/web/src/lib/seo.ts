/**
 * Public landing pages for job categories (/remote-jobs/<topic>): what job
 * boards rank with ("remote python jobs", "freelance react jobs"). Each topic
 * maps to a filter on the public job list.
 */
import { API_URL } from "./site";
import type { PublicJob } from "./site";

export type Topic = { requiresInventory?: boolean; slug: string; name: string; query?: string; jobType?: string; group: string };

export const TOPICS: Topic[] = [
  // Engineering
  { slug: "python", name: "Python", query: "python", group: "Engineering" },
  { slug: "javascript", name: "JavaScript", query: "javascript", group: "Engineering" },
  { slug: "typescript", name: "TypeScript", query: "typescript", group: "Engineering" },
  { slug: "react", name: "React", query: "react", group: "Engineering" },
  { slug: "node", name: "Node.js", query: "node", group: "Engineering" },
  { slug: "java", name: "Java", query: "java", group: "Engineering" },
  { slug: "golang", name: "Go", query: "golang", group: "Engineering" },
  { slug: "rust", name: "Rust", query: "rust", group: "Engineering" },
  { slug: "frontend", name: "Frontend", query: "frontend", group: "Engineering" },
  { slug: "backend", name: "Backend", query: "backend", group: "Engineering" },
  { slug: "full-stack", name: "Full-stack", query: "full stack", group: "Engineering" },
  { slug: "mobile", name: "Mobile", query: "mobile", group: "Engineering" },
  { slug: "ios", name: "iOS", query: "ios", group: "Engineering" },
  { slug: "android", name: "Android", query: "android", group: "Engineering" },
  { slug: "devops", name: "DevOps", query: "devops", group: "Engineering" },
  { slug: "site-reliability", name: "Site reliability (SRE)", query: "reliability", group: "Engineering" },
  { slug: "cloud", name: "Cloud", query: "cloud", group: "Engineering" },
  { slug: "security", name: "Security", query: "security", group: "Engineering" },
  { slug: "qa", name: "QA & testing", query: "qa", group: "Engineering" },
  // Data & AI
  { slug: "data-engineer", name: "Data engineering", query: "data engineer", group: "Data & AI" },
  { slug: "data-science", name: "Data science", query: "data scientist", group: "Data & AI" },
  { slug: "data-analyst", name: "Data analyst", query: "analyst", group: "Data & AI" },
  { slug: "machine-learning", name: "Machine learning", query: "machine learning", group: "Data & AI" },
  { slug: "ai", name: "AI", query: "ai", group: "Data & AI" },
  // Product & design
  { slug: "product-manager", name: "Product management", query: "product manager", group: "Product & design" },
  { slug: "designer", name: "Design", query: "designer", group: "Product & design" },
  { slug: "ux", name: "UX", query: "ux", group: "Product & design" },
  // Business
  { slug: "marketing", name: "Marketing", query: "marketing", group: "Business" },
  { slug: "sales", name: "Sales", query: "sales", group: "Business" },
  { slug: "customer-support", name: "Customer support", query: "support", group: "Business" },
  { slug: "customer-success", name: "Customer success", query: "customer success", group: "Business" },
  { slug: "finance", name: "Finance", query: "finance", group: "Business" },
  { slug: "hr", name: "HR & recruiting", query: "recruit", group: "Business" },
  { slug: "operations", name: "Operations", query: "operations", group: "Business" },
  { slug: "writing", name: "Writing & content", query: "content", group: "Business" },
  { slug: "project-manager", name: "Project management", query: "project manager", group: "Business" },
  { requiresInventory: true, slug: "sql", name: "SQL", query: "sql", group: "Tools & technologies" },
  { requiresInventory: true, slug: "aws", name: "AWS", query: "aws", group: "Tools & technologies" },
  { requiresInventory: true, slug: "kubernetes", name: "Kubernetes", query: "kubernetes", group: "Tools & technologies" },
  { requiresInventory: true, slug: "docker", name: "Docker", query: "docker", group: "Tools & technologies" },
  { requiresInventory: true, slug: "postgresql", name: "PostgreSQL", query: "postgresql", group: "Tools & technologies" },
  { requiresInventory: true, slug: "figma", name: "Figma", query: "figma", group: "Tools & technologies" },
  { requiresInventory: true, slug: "salesforce", name: "Salesforce", query: "salesforce", group: "Tools & technologies" },
  { requiresInventory: true, slug: "technical-writer", name: "Technical writer", query: "technical writer", group: "Professional roles" },
  { requiresInventory: true, slug: "account-executive", name: "Account executive", query: "account executive", group: "Professional roles" },
  { requiresInventory: true, slug: "business-analyst", name: "Business analyst", query: "business analyst", group: "Professional roles" },
  { requiresInventory: true, slug: "recruiter", name: "Recruiter", query: "recruiter", group: "Professional roles" },
  { requiresInventory: true, slug: "product-designer", name: "Product designer", query: "product designer", group: "Professional roles" },
  // Searches people already found us with (Search Console, January 2027).
  { requiresInventory: true, slug: "virtual-assistant", name: "Virtual assistant", query: "virtual assistant", group: "Business" },
  { requiresInventory: true, slug: "data-entry", name: "Data entry", query: "data entry", group: "Business" },
  { requiresInventory: true, slug: "customer-service", name: "Customer service", query: "customer service", group: "Business" },
  { requiresInventory: true, slug: "call-center", name: "Call center", query: "call center", group: "Business" },
  { requiresInventory: true, slug: "entry-level", name: "Entry-level", query: "entry level", group: "Professional roles" },
  { requiresInventory: true, slug: "copywriter", name: "Copywriter", query: "copywriter", group: "Business" },
  { requiresInventory: true, slug: "accountant", name: "Accountant", query: "accountant", group: "Professional roles" },
  { requiresInventory: true, slug: "teacher", name: "Teaching", query: "teacher", group: "Professional roles" },
  { requiresInventory: true, slug: "legal", name: "Legal", query: "legal", group: "Professional roles" },
  { requiresInventory: true, slug: "nurse", name: "Nursing", query: "nurse", group: "Professional roles" },
  { requiresInventory: true, slug: "graphic-designer", name: "Graphic design", query: "graphic designer", group: "Professional roles" },
  { requiresInventory: true, slug: "social-media", name: "Social media", query: "social media", group: "Business" },
  { requiresInventory: true, slug: "translator", name: "Translation", query: "translator", group: "Professional roles" },
  // Ways of working
  { slug: "freelance", name: "Freelance", jobType: "freelance", group: "Ways of working" },
  { slug: "contract", name: "Contract", jobType: "contract", group: "Ways of working" },
  { slug: "part-time", name: "Part-time", jobType: "part-time", group: "Ways of working" },
  { slug: "internship", name: "Internship", jobType: "internship", group: "Ways of working" },
];

export const topicBySlug = (slug: string) => TOPICS.find((t) => t.slug === slug);

/** The keyword topic a search term names exactly (slug, name or query), if any. */
export function topicForSearch(q: string): Topic | null {
  const term = q.trim().toLowerCase();
  return (
    TOPICS.find((t) => !t.jobType && [t.slug, t.name.toLowerCase(), (t.query || "").toLowerCase()].includes(term)) ??
    null
  );
}

/** Up to `limit` newest jobs for a topic, and how many match in total. */
export async function fetchTopicJobs(topic: Topic, limit = 50): Promise<{ jobs: PublicJob[]; total: number }> {
  // Topic pages are remote-job landing pages, so they ask for remote jobs explicitly.
  const params = new URLSearchParams({ limit: String(limit), is_remote: "true" });
  if (topic.query) params.set("query", topic.query);
  if (topic.jobType) params.set("job_type", topic.jobType);
  try {
    const res = await fetch(`${API_URL}/api/v1/jobs?${params}`, { next: { revalidate: 1800 } });
    if (!res.ok) return { jobs: [], total: 0 };
    const jobs: PublicJob[] = await res.json();
    return { jobs, total: Number(res.headers.get("x-total-count")) || jobs.length };
  } catch {
    return { jobs: [], total: 0 };
  }
}

/** Topics a job belongs to, for links from the job page to its landing pages. */
export function topicsForJob(job: PublicJob): Topic[] {
  const title = job.title.toLowerCase();
  const text = `${title} ${(job.skills ?? []).join(" ")}`.toLowerCase();
  const type = (job.job_type || "").toLowerCase();
  return TOPICS.filter((t) =>
    t.jobType ? type === t.jobType : new RegExp(`\\b${t.query!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t.slug === "devops" ? title : text),
  ).slice(0, 6);
}

/**
 * Location landing pages (/remote-jobs/in/<place>): remote roles whose posting
 * names the place (often a residency or time-zone requirement). `match` is the
 * text the API looks for in the job's free-text location.
 */
export type Place = { requiresInventory?: boolean; slug: string; name: string; match: string; kind: "country" | "region" | "anywhere" };
// `match` is sent as the API's location filter: "a|b" matches either spelling.
export const PLACES: Place[] = [
  { slug: "usa", name: "the United States", match: "usa|united states|u.s.", kind: "country" },
  { slug: "canada", name: "Canada", match: "canada", kind: "country" },
  { slug: "uk", name: "the United Kingdom", match: "united kingdom|, uk|england|scotland", kind: "country" },
  { slug: "europe", name: "Europe", match: "europe", kind: "region" },
  { slug: "germany", name: "Germany", match: "germany|deutschland", kind: "country" },
  { slug: "netherlands", name: "the Netherlands", match: "netherlands", kind: "country" },
  { slug: "france", name: "France", match: "france", kind: "country" },
  { slug: "spain", name: "Spain", match: "spain", kind: "country" },
  { slug: "india", name: "India", match: "india", kind: "country" },
  { slug: "australia", name: "Australia", match: "australia", kind: "country" },
  { slug: "latin-america", name: "Latin America", match: "latam|latin america", kind: "region" },
  { slug: "poland", name: "Poland", match: "poland", kind: "country" },
  { slug: "portugal", name: "Portugal", match: "portugal", kind: "country" },
  { slug: "ireland", name: "Ireland", match: "ireland", kind: "country" },
  { slug: "italy", name: "Italy", match: "italy", kind: "country" },
  { slug: "sweden", name: "Sweden", match: "sweden", kind: "country" },
  { slug: "switzerland", name: "Switzerland", match: "switzerland", kind: "country" },
  { slug: "brazil", name: "Brazil", match: "brazil", kind: "country" },
  { slug: "mexico", name: "Mexico", match: "mexico", kind: "country" },
  { slug: "argentina", name: "Argentina", match: "argentina", kind: "country" },
  { slug: "colombia", name: "Colombia", match: "colombia", kind: "country" },
  { slug: "philippines", name: "the Philippines", match: "philippines", kind: "country" },
  { slug: "singapore", name: "Singapore", match: "singapore", kind: "country" },
  { slug: "japan", name: "Japan", match: "japan", kind: "country" },
  { slug: "south-africa", name: "South Africa", match: "south africa", kind: "country" },
  { slug: "new-zealand", name: "New Zealand", match: "new zealand", kind: "country" },
  { slug: "belgium", name: "Belgium", match: "belgium", kind: "country" },
  { slug: "austria", name: "Austria", match: "austria", kind: "country" },
  { slug: "denmark", name: "Denmark", match: "denmark", kind: "country" },
  { slug: "finland", name: "Finland", match: "finland", kind: "country" },
  { slug: "norway", name: "Norway", match: "norway", kind: "country" },
  { slug: "romania", name: "Romania", match: "romania", kind: "country" },
  { slug: "czech-republic", name: "the Czech Republic", match: "czech", kind: "country" },
  { slug: "hungary", name: "Hungary", match: "hungary", kind: "country" },
  { slug: "bulgaria", name: "Bulgaria", match: "bulgaria", kind: "country" },
  { slug: "greece", name: "Greece", match: "greece", kind: "country" },
  { slug: "israel", name: "Israel", match: "israel", kind: "country" },
  {
    slug: "united-arab-emirates",
    name: "the United Arab Emirates",
    match: "united arab emirates|uae|dubai",
    kind: "country",
  },
  { slug: "south-korea", name: "South Korea", match: "south korea", kind: "country" },
  { slug: "malaysia", name: "Malaysia", match: "malaysia", kind: "country" },
  { slug: "nigeria", name: "Nigeria", match: "nigeria", kind: "country" },
  { slug: "kenya", name: "Kenya", match: "kenya", kind: "country" },
  { requiresInventory: true, slug: "estonia", name: "Estonia", match: "estonia", kind: "country" },
  { requiresInventory: true, slug: "croatia", name: "Croatia", match: "croatia", kind: "country" },
  { requiresInventory: true, slug: "lithuania", name: "Lithuania", match: "lithuania", kind: "country" },
  { requiresInventory: true, slug: "latvia", name: "Latvia", match: "latvia", kind: "country" },
  { requiresInventory: true, slug: "slovakia", name: "Slovakia", match: "slovakia", kind: "country" },
  { requiresInventory: true, slug: "slovenia", name: "Slovenia", match: "slovenia", kind: "country" },
  { requiresInventory: true, slug: "turkey", name: "Turkey", match: "turkey", kind: "country" },
  { requiresInventory: true, slug: "chile", name: "Chile", match: "chile", kind: "country" },
  { requiresInventory: true, slug: "peru", name: "Peru", match: "peru", kind: "country" },
  { requiresInventory: true, slug: "vietnam", name: "Vietnam", match: "vietnam", kind: "country" },
  { requiresInventory: true, slug: "thailand", name: "Thailand", match: "thailand", kind: "country" },
  { requiresInventory: true, slug: "indonesia", name: "Indonesia", match: "indonesia", kind: "country" },
  { requiresInventory: true, slug: "pakistan", name: "Pakistan", match: "pakistan", kind: "country" },
  { requiresInventory: true, slug: "bangladesh", name: "Bangladesh", match: "bangladesh", kind: "country" },
  { requiresInventory: true, slug: "egypt", name: "Egypt", match: "egypt", kind: "country" },
  { requiresInventory: true, slug: "ghana", name: "Ghana", match: "ghana", kind: "country" },
  { slug: "worldwide", name: "anywhere in the world", match: "worldwide|anywhere", kind: "anywhere" },
];
/** Whether a free-text location contains any of a place's spellings (as the API filter does). */
export const placeMatches = (p: Place, location?: string | null) =>
  !!location && p.match.split("|").some((name) => {
    const alias = name.replace(/^,\s*/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9_])${alias}([^a-z0-9_]|$)`, "i").test(location);
  });

export const placeBySlug = (slug: string) => PLACES.find((p) => p.slug === slug);

/** Up to `limit` newest remote jobs that name a place, and how many match. */
export async function fetchPlaceJobs(place: Place, limit = 50): Promise<{ jobs: PublicJob[]; total: number }> {
  const params = new URLSearchParams({ limit: String(limit), location: place.match, is_remote: "true" });
  try {
    const res = await fetch(`${API_URL}/api/v1/jobs?${params}`, { next: { revalidate: 1800 } });
    if (!res.ok) return { jobs: [], total: 0 };
    const jobs: PublicJob[] = await res.json();
    return { jobs, total: Number(res.headers.get("x-total-count")) || jobs.length };
  } catch {
    return { jobs: [], total: 0 };
  }
}

/** Only legacy hubs have an outage fallback, to preserve existing discovery links. */
export function requiresInventory(path: string) {
  if (/^\/remote-jobs\/[^/]+\/in\//.test(path)) return true;
  const match = /^\/remote-jobs\/(in\/)?([a-z0-9-]+)$/.exec(path);
  return !!match && !!(match[1] ? placeBySlug(match[2]) : topicBySlug(match[2]))?.requiresInventory;
}
