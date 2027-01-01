import { Photo, photoFor } from "@/components/Photo";
import { useAuth } from "@/lib/auth";
import { Av, Ic, Lg } from "./rap_kit";
import { displayName, goRoute, useApi } from "./live";

type JobLite = { id: string; title: string; company_name?: string | null; location?: string | null };

/** Flat colour per job, so the strip costs no image downloads on mobile data. */
const toneFor = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 5) % 5;

/**
 * Facebook-style stories strip at the top of the feed: a "Create post" card, then the newest
 * jobs (the member's best matches, else the newest remote jobs) as tall colour cards, then a card that opens every job. Hidden for guests.
 */
export function StoriesRail({ onCreate }: { onCreate: () => void }) {
  const { user } = useAuth();
  // A member's own best matches come first; the newest jobs fill in when there are none yet
  // (no profile, or matching has not run), so the strip never shows unrelated roles first.
  const recs = useApi<{ job?: JobLite | null }[]>(user ? "/matching/recommendations" : null, { limit: 6 });
  const matched = (Array.isArray(recs.data) ? recs.data : []).flatMap((m) => (m.job ? [m.job] : []));
  const needLatest = !!user && !recs.loading && matched.length === 0;
  const latest = useApi<JobLite[]>(needLatest ? "/jobs" : null, { diverse: true, limit: 6 });
  if (!user) return null;
  const jobs = (matched.length ? matched : Array.isArray(latest.data) ? latest.data : []).slice(0, 6);
  const me = displayName(user);
  return (
    <section className="rap-stories" aria-label="Stories">
      <button type="button" className="rap-story rap-story-create" onClick={onCreate}>
        <span
          className="rap-story-me"
          style={user?.avatar_url ? { backgroundImage: `url(${user.avatar_url})` } : undefined}
        >
          {!user?.avatar_url && <Av name={me} s={56} />}
        </span>
        <span className="rap-story-plus" aria-hidden>
          <Ic n="plus" s={20} />
        </span>
        <span className="rap-story-create-label">Create post</span>
      </button>
      {jobs.map((j) => (
        <button
          type="button"
          key={j.id}
          className="rap-story"
          data-tone={toneFor(j.id)}
          onClick={() => {
            localStorage.setItem("rap-selected-job", j.id);
            goRoute("jobs");
          }}
        >
          <Photo name={photoFor(j.title, j.id)} sizes="180px" />
          <span className="rap-story-badge">
            <Lg name={j.company_name || "?"} s={36} />
          </span>
          <span className="rap-story-text">
            <b>{j.title}</b>{" "}
            <span>{j.company_name || j.location || "Remote"}</span>
          </span>
        </button>
      ))}
      {jobs.length > 0 && (
        <button type="button" className="rap-story rap-story-more" onClick={() => goRoute("jobs")}>
          <Photo name="prism" sizes="180px" />
          <span className="rap-story-plus" aria-hidden>
            <Ic n="briefcase" s={20} />
          </span>
          <span className="rap-story-create-label">All jobs</span>
        </button>
      )}
    </section>
  );
}
