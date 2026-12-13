import { useAuth } from "@/lib/auth";
import { Av, Ic, Lg } from "./rap_kit";
import { displayName, goRoute, useApi } from "./live";

type JobLite = { id: string; title: string; company_name?: string | null; location?: string | null };

/** Decorative scenes for story cards (public/images/stock, D-36: decoration only). */
const SCENES = ["office", "desk", "laptops", "planning", "homeoffice", "collab", "typing", "workspace", "code"];

const sceneFor = (id: string) =>
  `/images/stock/${SCENES[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 5) % SCENES.length]}.webp`;

/**
 * Facebook-style stories strip at the top of the feed: a "Create post" card, then the newest
 * remote jobs as tall photo cards, then a card that opens every job. Hidden for guests.
 */
export function StoriesRail({ onCreate }: { onCreate: () => void }) {
  const { user } = useAuth();
  const latest = useApi<JobLite[]>(user ? "/jobs" : null, { limit: 6 });
  if (!user) return null;
  const jobs = (Array.isArray(latest.data) ? latest.data : []).slice(0, 6);
  const me = displayName(user);
  return (
    <section className="rap-stories" aria-label="Stories">
      <button type="button" className="rap-story rap-story-create" onClick={onCreate}>
        <span
          className="rap-story-me"
          style={{ backgroundImage: `url(${user?.avatar_url || "/images/stock/homeoffice.webp"})` }}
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
          style={{ backgroundImage: `url(${sceneFor(j.id)})` }}
          aria-label={`${j.title} at ${j.company_name || "a company"}`}
          onClick={() => {
            localStorage.setItem("rap-selected-job", j.id);
            goRoute("jobs");
          }}
        >
          <span className="rap-story-badge">
            <Lg name={j.company_name || "?"} s={36} />
          </span>
          <span className="rap-story-text">
            <b>{j.title}</b>
            <span>{j.company_name || j.location || "Remote"}</span>
          </span>
        </button>
      ))}
      {jobs.length > 0 && (
        <button type="button" className="rap-story rap-story-more" onClick={() => goRoute("jobs")}>
          <span className="rap-story-plus" aria-hidden>
            <Ic n="briefcase" s={20} />
          </span>
          <span className="rap-story-create-label">All remote jobs</span>
        </button>
      )}
    </section>
  );
}
