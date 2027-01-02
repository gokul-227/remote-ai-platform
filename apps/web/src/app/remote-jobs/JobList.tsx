import { jobPlace } from "@/lib/workStyle";
import { JobSource } from "@/components/JobSource";
import { TrackedLink } from "@/components/TrackedLink";
import { Ic } from "@/figma/icons";
import Link from "@/components/QuietLink";
import { API_URL, type PublicJob } from "@/lib/site";

/** Server-rendered list of job links for landing pages (crawlable, no JavaScript needed). */
export function JobList({ jobs, retryHref }: { jobs: PublicJob[]; retryHref?: string }) {
  if (retryHref)
    return (
      <p role="alert" className="my-4 rounded-xl bg-amber-50 p-4 text-amber-950">
        We couldn’t load the jobs right now.{" "}
        <a href={retryHref} className="font-semibold underline">Try again</a>
      </p>
    );
  if (!jobs.length)
    return <p className="text-slate-600">No open roles in this category right now — check back soon.</p>;
  return (
    <ul className="rap-pub-jobs">
      {jobs.map((j) => (
        <li key={j.id} className="rap-pub-job">
          <span
            className="rap-pub-logo"
            aria-hidden="true"
            data-tone={[...(j.company_name || "")].reduce((h, c) => h + c.charCodeAt(0), 0) % 4}
          >
            {(j.company_name || j.title).trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <Link href={`/jobs/${j.id}`} className="rap-pub-job-title">
              {j.title}
            </Link>
            <p className="rap-pub-job-company text-sm text-slate-600">{j.company_name}</p>
            <div className="rap-pub-job-meta">
              <span className="rap-pub-meta-chip" data-tone={j.is_remote ? "green" : "blue"}>
                <Ic n={j.is_remote ? "globe" : "pin"} s={13} />
                {jobPlace(j)}
              </span>
              {j.posted_at ? (
                <span className="rap-pub-meta-chip" data-tone="purple">
                  <Ic n="clock" s={13} />
                  {new Date(j.posted_at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </span>
              ) : null}
              <span className="rap-pub-meta-chip" data-tone="neutral">
                <JobSource source={j.source} />
              </span>
            </div>
          </div>
          <Link href={`/jobs/${j.id}`} className="rap-pub-job-action" aria-label={`View ${j.title}`}>
            View <Ic n="right" s={14} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function JoinCta() {
  return (
    <div className="rap-pub-match my-8 rounded-xl bg-navy p-6 text-white">
      <p className="text-lg font-bold">Get matched to jobs like these</p>
      <p className="mt-1 text-sm text-[#DCE8FF]">
        Create a free profile: AI-matched jobs and freelance work, Easy Apply on jobs posted here, and alerts.
      </p>
      <TrackedLink
        href="/#register"
        event="cta_clicked"
        properties={{ source: "job_hub", cta: "join_free" }}
        className="mt-4 inline-flex rounded-full bg-white px-5 py-2 font-semibold text-navy"
      >
        Join free
      </TrackedLink>
    </div>
  );
}

/** Paid Featured jobs pinned above a hub's list, always labelled. Nothing while billing is off. */
export async function FeaturedJobs() {
  let featured: { label: string; job: PublicJob }[] = [];
  try {
    const res = await fetch(`${API_URL}/api/v1/billing/placements/jobs`, { next: { revalidate: 300 } });
    if (res.ok) featured = (await res.json()).featured ?? [];
  } catch {
    featured = [];
  }
  if (!featured.length) return null;
  return (
    <ul
      aria-label="Featured jobs"
      className="mb-4 divide-y divide-amber-200 rounded-xl border border-amber-300 bg-amber-50"
    >
      {featured.slice(0, 3).map(({ label, job }) => (
        <li key={job.id} className="flex flex-wrap items-center gap-3 p-4">
          <span className="rounded-full border border-amber-400 px-2 py-0.5 text-xs font-semibold text-amber-900">
            {label}
          </span>
          <Link href={`/jobs/${job.id}`} className="font-semibold text-brand hover:underline">
            {job.title}
          </Link>
          <span className="text-sm text-slate-600">{job.company_name} · {jobPlace(job)}</span>
        </li>
      ))}
    </ul>
  );
}
