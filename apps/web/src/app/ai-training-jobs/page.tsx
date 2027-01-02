import Link from "@/components/QuietLink";
import { AlertContext } from "@/components/SignupAlert";
import { API_URL, SITE_URL } from "@/lib/site";
import { parsePage } from "@/lib/landing";
import { PublicFrame } from "../PublicChrome";
import { JobList } from "../remote-jobs/JobList";
import { fetchFilteredJobs } from "../remote-jobs/PublicFilters";
import { Share } from "./Share";
import { Art } from "@/components/Art";

const path = "/ai-training-jobs";
export const metadata = { title: "AI training and language jobs" };
type Group = { country: string | null; language: string | null; count: number };

export default async function Training({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const page = parsePage(sp.page) ?? 1;
  const country = /^[A-Z]{2}$/.test(sp.country) ? sp.country : undefined;
  const language = /^[a-z]{2,3}(-[A-Z]{2})?$/.test(sp.language) ? sp.language : undefined;
  const [groups, list] = await Promise.all([
    fetch(`${API_URL}/api/v1/jobs/training-groups`, { next: { revalidate: 600 } })
      .then(async r => r.ok ? await r.json() as Group[] : null).catch(() => null),
    fetchFilteredJobs({ training: "true", country: country ? [country] : undefined,
      language: language ? [language] : undefined }, 30, (page - 1) * 30),
  ]);
  const filter = country ? `country=${country}&` : language ? `language=${language}&` : "";
  return <PublicFrame wide>
    <AlertContext name="AI training and language" training />
    <header className="rap-pub-tint" data-cat="violet">
      <Art name="assistant" className="rap-head-art" />
      <h1 className="text-3xl font-bold">AI training and language jobs</h1>
      <p>Find annotation, transcription, language lead and localisation roles.</p>
      <Link href="/#register" className="rap-pub-cta">Join to get weekly job alerts</Link>
    </header>
    {!groups && <p role="alert">Job counts are unavailable.</p>}
    {groups && (["language", "country"] as const).map(key => {
      const counts = new Map<string, number>();
      const names = new Intl.DisplayNames("en", { type: key === "country" ? "region" : "language" });
      for (const row of groups) {
        const code = row[key];
        if (code) counts.set(code, (counts.get(code) ?? 0) + row.count);
      }
      // A heading with nothing under it is a dead end: show a group only when it has choices.
      if (!counts.size) return null;
      return <section key={key} className="my-5">
        <h2 className="font-bold">By {key}</h2>
        <div className="flex flex-wrap gap-3">{[...counts].sort().map(([code, n]) => {
          let label = code;
          try { label = names.of(code) || code; } catch { /* Keep source code. */ }
          return <Link key={code} className="text-link underline" href={`${path}?${key}=${encodeURIComponent(code)}`}>{label} ({n})</Link>;
        })}</div>
      </section>;
    })}
    {filter && <Link className="underline" href={path}>Clear filter</Link>}
    {!list.unavailable && list.total > 0 && (
      <h2 className="my-4 text-xl font-bold">{list.total} open {list.total === 1 ? "job" : "jobs"}</h2>
    )}
    <JobList jobs={list.jobs} retryHref={list.unavailable ? path : undefined} />
    <nav aria-label="Job pages" className="flex gap-4 underline">
      {page > 1 && <Link href={`${path}?${filter}page=${page - 1}`}>Previous</Link>}
      {page * 30 < list.total && <Link href={`${path}?${filter}page=${page + 1}`}>Next</Link>}
    </nav>
    {!list.unavailable && list.total === 0 && <p className="my-4"><Link href="/remote-jobs" className="rap-pub-cta">Browse all remote jobs</Link></p>}
    {/* Sharing comes after the jobs, never before them. */}
    <Share url={`${SITE_URL || "https://remoteaiplatform.com"}${path}`} />
  </PublicFrame>;
}
