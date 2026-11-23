import { useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Av, Btn, Ic } from "./rap_kit";
import { displayName, goRoute, useApi } from "./live";

type Suggestion = {
  id: string;
  full_name?: string | null;
  headline?: string | null;
  engineer_profile_id?: string | null;
  reasons: string[];
};

/** Loading placeholder shaped like a post card (avatar, two lines, body). */
export function PostSkeleton({ n = 2 }: { n?: number }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading posts" className="space-y-4">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="rap-panel rap-skeleton p-5">
          <div className="flex items-center gap-3">
            <span className="rap-skel h-11 w-11 rounded-full" />
            <span className="flex-1 space-y-2">
              <span className="rap-skel block h-3 w-40 rounded" />
              <span className="rap-skel block h-3 w-24 rounded" />
            </span>
          </div>
          <span className="rap-skel mt-4 block h-3 w-full rounded" />
          <span className="rap-skel mt-2 block h-3 w-4/5 rounded" />
          <span className="rap-skel mt-4 block h-32 w-full rounded-lg" />
        </div>
      ))}
    </div>
  );
}

/** Horizontal "People you may know" carousel shown inside the feed. */
export function PeopleCarousel({
  onNotice,
  grid = false,
  limit = 10,
}: {
  onNotice: (m: string) => void;
  grid?: boolean;
  limit?: number;
}) {
  const { user } = useAuth();
  const list = useApi<Suggestion[]>(user ? "/connections/suggestions" : null, { limit });
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [gone, setGone] = useState<Record<string, boolean>>({});
  const people = (Array.isArray(list.data) ? list.data : []).filter((p) => !gone[p.id]);
  if (!user || (!list.loading && !people.length)) return null;
  const connect = async (id: string) => {
    try {
      await api.post("/connections", { receiver_id: id });
      setSent((s) => ({ ...s, [id]: true }));
      onNotice("Connection request sent");
    } catch (e) {
      onNotice(extractErrorMessage(e, "Couldn't send that request."));
    }
  };
  return (
    <section aria-label="People you may know" className="rap-panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3>People you may know</h3>
        {!grid && (
          <button className="text-sm font-semibold text-link" onClick={() => goRoute("suggestions")}>
            See all
          </button>
        )}
      </div>
      <div className={grid ? "rap-person-grid" : "rap-carousel"}>
        {list.loading && !list.data
          ? Array.from({ length: 3 }, (_, i) => <div key={i} className="rap-person-card rap-skel h-52" />)
          : people.map((p) => (
              <div key={p.id} className="rap-person-card">
                <button
                  aria-label={`Dismiss ${displayName(p)}`}
                  className="rap-person-dismiss"
                  onClick={() => setGone((g) => ({ ...g, [p.id]: true }))}
                >
                  <Ic n="x" s={14} />
                </button>
                <Av name={displayName(p)} s={72} />
                <button
                  className="mt-2 line-clamp-2 font-semibold hover:underline"
                  onClick={() =>
                    p.engineer_profile_id && goRoute(`engineer/${encodeURIComponent(p.engineer_profile_id)}`)
                  }
                >
                  {displayName(p)}
                </button>
                <p className="line-clamp-2 min-h-[2.5em] text-xs text-slate-500">{p.headline || p.reasons[0] || ""}</p>
                <Btn v={sent[p.id] ? "gray" : "soft"} sm full c="mt-auto" onClick={() => !sent[p.id] && connect(p.id)}>
                  {sent[p.id] ? "Requested" : "Connect"}
                </Btn>
              </div>
            ))}
      </div>
    </section>
  );
}

type JobLite = { id: string; title: string; company_name?: string | null; location?: string | null };

/** "Jobs for you": AI matches for members with a profile, else the latest remote jobs. */
export function JobsForYou() {
  const { user } = useAuth();
  const recs = useApi<{ job?: JobLite }[]>(user ? "/matching/recommendations" : null, { limit: 3 });
  const latest = useApi<JobLite[]>("/jobs", { limit: 3 });
  const matched = (Array.isArray(recs.data) ? recs.data : []).map((r) => r.job).filter((j): j is JobLite => !!j);
  const jobs = (matched.length ? matched : Array.isArray(latest.data) ? latest.data : []).slice(0, 3);
  if (!jobs.length) return null;
  return (
    <section aria-label="Jobs for you" className="rap-panel p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3>{matched.length ? "Jobs for you" : "New remote jobs"}</h3>
        <button className="text-sm font-semibold text-link" onClick={() => goRoute(matched.length ? "recs" : "jobs")}>
          See all
        </button>
      </div>
      {jobs.map((j) => (
        <button
          key={j.id}
          className="rap-nav"
          onClick={() => {
            localStorage.setItem("rap-selected-job", j.id);
            goRoute("jobs");
          }}
        >
          <span className="rap-company-mark !h-10 !w-10 !text-base">
            {(j.company_name || "?").slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 text-left">
            <b className="block truncate">{j.title}</b>
            <span className="block truncate text-xs text-slate-500">
              {j.company_name} · {j.location || "Remote"}
            </span>
          </span>
        </button>
      ))}
    </section>
  );
}

/** Right-rail "People you may know": three compact rows with Connect. */
export function PeopleRail() {
  const list = useApi<Suggestion[]>("/connections/suggestions", { limit: 3 });
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const people = Array.isArray(list.data) ? list.data : [];
  if (!people.length) return null;
  return (
    <section aria-label="Suggested people">
      <h3>People you may know</h3>
      {people.map((p) => (
        <div key={p.id} className="rap-contact">
          <Av name={displayName(p)} s={37} />
          <span className="min-w-0 flex-1">
            <b className="block truncate text-sm">{displayName(p)}</b>
            {p.headline && <span className="block truncate text-xs text-slate-500">{p.headline}</span>}
          </span>
          <Btn
            v={sent[p.id] ? "gray" : "soft"}
            sm
            onClick={async () => {
              if (sent[p.id]) return;
              try {
                await api.post("/connections", { receiver_id: p.id });
                setSent((x) => ({ ...x, [p.id]: true }));
              } catch {}
            }}
          >
            {sent[p.id] ? "Sent" : "Connect"}
          </Btn>
        </div>
      ))}
      <div className="rap-divider" />
    </section>
  );
}
