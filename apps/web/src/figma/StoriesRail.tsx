import { Photo, photoFor } from "@/components/Photo";
import { useAuth } from "@/lib/auth";
import { Ic, Lg } from "./rap_kit";
import { goRoute, useApi } from "./live";

type JobLite = { id: string; title: string; company_name?: string | null; location?: string | null };

/** Flat colour per job, so the strip costs no image downloads on mobile data. */
const toneFor = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 5) % 5;

/** A short row of jobs above the posts: the member's best matches, else the newest remote jobs. */
export function StoriesRail() {
  const { user } = useAuth();
  // A member's own best matches come first; the newest jobs fill in when there are none yet
  // (no profile, or matching has not run), so the strip never shows unrelated roles first.
  const recs = useApi<{ job?: JobLite | null }[]>(user ? "/matching/recommendations" : null, { limit: 6 });
  const matched = (Array.isArray(recs.data) ? recs.data : []).flatMap((m) => (m.job ? [m.job] : []));
  const needLatest = !!user && !recs.loading && matched.length === 0;
  const latest = useApi<JobLite[]>(needLatest ? "/jobs" : null, { diverse: true, limit: 6 });
  if (!user) return null;
  const jobs = (matched.length ? matched : Array.isArray(latest.data) ? latest.data : []).slice(0, 6);
  if (!jobs.length) return null;
  return (
    <section className="rap-stories" aria-label="Stories">
      {jobs.map((j) => (
        <button
          type="button"
          key={j.id}
          className="rap-story"
          data-tone={toneFor(j.id)}
          onClick={() => goRoute(`job/${j.id}`)}
        >
          <Photo name={photoFor(j.title, j.id)} sizes="180px" />
          <span className="rap-story-badge">
            <Lg name={j.company_name || "?"} s={28} />
          </span>
          <span className="rap-story-text">
            <b>{j.title}</b> <span>{j.company_name || j.location || "Remote"}</span>
          </span>
        </button>
      ))}
      <button type="button" className="rap-story rap-story-more" onClick={() => goRoute("jobs")}>
        <Photo name="prism" sizes="180px" />
        <span className="rap-story-plus" aria-hidden>
          <Ic n="briefcase" s={20} />
        </span>
        <span className="rap-story-create-label">All jobs</span>
      </button>
    </section>
  );
}
