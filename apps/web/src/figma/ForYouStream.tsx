import { useCallback, useEffect, useRef, useState } from "react";
import { Av, Btn, Ic, Lg, Modal } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { displayName, goRoute, timeAgo } from "./live";

import { PostImageView } from "./PostImage";
import { ExternalArticleCard, type ExternalArticle as External } from "./ExternalArticleCard";

type Job = { id: string; title: string; slug: string; company_name: string; location?: string | null };
type Person = {
  id: string;
  full_name?: string;
  avatar_url?: string | null;
  headline?: string | null;
  reasons?: string[];
};
/** Identity of a stream item, so a page that overlaps the previous one adds nothing twice. */
function itemKey(it: StreamItem): string | null {
  if (it.type === "post") return `p${it.post.id}`;
  if (it.type === "external") return `e${it.external.id}`;
  if (it.type === "job") return `j${it.job.id}`;
  return null;
}

export type StreamItem =
  | { type: "post"; tier: string; post: any }
  | { type: "external"; tier: string; external: External }
  | { type: "job"; tier: string; job: Job }
  | { type: "jobs"; jobs: Job[] }
  | { type: "people"; people: Person[] }
  | { type: "welcome" };

// Combine recommendation batches across pages without repeating individual listings.
function mergeRecommendations(items: StreamItem[]): StreamItem[] {
  const individual = new Set(items.flatMap((item) => (item.type === "job" ? [item.job.id] : [])));
  const jobs = new Map<string, Job>();
  const result: StreamItem[] = [];
  let slot = -1;
  for (const item of items) {
    if (item.type !== "jobs") {
      result.push(item);
      continue;
    }
    for (const job of item.jobs) {
      if (!individual.has(job.id)) jobs.set(job.id, job);
    }
    if (jobs.size && slot < 0) slot = result.length;
  }
  if (slot >= 0) result.splice(slot, 0, { type: "jobs", jobs: Array.from(jobs.values()) });
  return result;
}

function JobCards({ jobs, title, grouped = false }: { jobs: Job[]; title: string; grouped?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className="rap-panel p-5" aria-label={title} data-feed-jobs={grouped || undefined}>
      <h3 className="mb-3 text-base font-semibold">
        <Ic n="briefcase" s={14} c="mr-1 inline" />
        {title}
      </h3>
      <ul className="divide-y divide-slate-100">
        {(expanded ? jobs : jobs.slice(0, 3)).map((j) => (
          <li key={j.id} className="flex min-w-0 items-start gap-3 py-3 first:pt-0 last:pb-0">
            <Lg name={j.company_name || "Company"} s={44} r={8} />
            <div className="min-w-0 flex-1">
              <button
                type="button"
                className="text-left text-base font-semibold leading-snug text-link hover:underline"
                onClick={() => goRoute(`job/${j.id}`)}
              >
                {j.title}
              </button>{" "}
              <p className="mt-1 text-sm text-slate-500">
                {j.company_name}
                {j.location ? ` · ${j.location}` : ""}
              </p>
              <Btn sm v="outline" c="mt-2" onClick={() => goRoute(`job/${j.id}`)}>
                View job
              </Btn>
            </div>
          </li>
        ))}
      </ul>
      {grouped && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          {jobs.length > 3 && (
            <button
              type="button"
              className="min-h-11 font-semibold text-link"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show fewer jobs" : `Show all ${jobs.length} jobs`}
            </button>
          )}
          <a className="inline-flex min-h-11 items-center font-semibold text-link" href="#jobs">
            Browse jobs
          </a>
        </div>
      )}
    </section>
  );
}

/**
 * "For you": member posts from your network first, then topics you follow,
 * then trending posts from around the web, with jobs and people blended in.
 * Infinite scroll over the API's cursor; never empty.
 */
export function ForYouStream({ renderPost }: { renderPost?: (p: any) => React.ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<StreamItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<string | null>(null);
  const [reason, setReason] = useState("Spam or misleading");
  const [notice, setNotice] = useState("");
  const sentinel = useRef<HTMLDivElement | null>(null);

  const inFlight = useRef(false);
  const load = useCallback(
    async (reset = false) => {
      // The scroll sentinel can fire while the first page is still loading; one request at a time.
      if (inFlight.current || (!more && !reset)) return;
      inFlight.current = true;
      setLoading(true);
      setError("");
      try {
        const r = await api.get("/social/stream", { params: { limit: 20, ...(!reset && cursor ? { cursor } : {}) } });
        setItems((prev) => {
          if (reset) return r.data.items;
          const seen = new Set(prev.map(itemKey));
          return [
            ...prev,
            ...r.data.items.filter((it: StreamItem) => {
              const k = itemKey(it);
              return k === null || !seen.has(k);
            }),
          ];
        });
        setCursor(r.data.next_cursor);
        setMore(!!r.data.has_more);
      } catch (e) {
        setError(extractErrorMessage(e, "Couldn’t load your feed."));
      } finally {
        inFlight.current = false;
        setLoading(false);
      }
    },
    [cursor, more],
  );

  useEffect(() => {
    // Start after mounting and cancel a pending start when identity changes.
    const start = window.setTimeout(() => void load(true), 0);
    return () => window.clearTimeout(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => entries[0]?.isIntersecting && load(), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [load]);

  const submitReport = async () => {
    if (!report) return;
    if (!user) {
      goRoute("login");
      return;
    }
    try {
      await api.post(`/social/external/${report}/report`, { reason });
      setItems((prev) => prev.filter((i) => !(i.type === "external" && i.external.id === report)));
      setNotice("Thanks. We’ll review it.");
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn’t send your report."));
    }
    setReport(null);
  };

  return (
    <section aria-label="For you" className="space-y-3">
      {mergeRecommendations(items).map((it, i) => {
        if (it.type === "post")
          return renderPost ? (
            <div key={`p${it.post.id}`}>{renderPost(it.post)}</div>
          ) : (
            <article key={`p${it.post.id}`} className="rap-panel p-5">
              <header className="flex items-center gap-3">
                <Av name={displayName(it.post.author)} s={36} src={it.post.author?.avatar_url} />
                <div>
                  <b>{displayName(it.post.author)}</b>
                  <p className="text-xs text-slate-500">{timeAgo(it.post.created_at)}</p>
                </div>
              </header>
              <p className="mt-3 whitespace-pre-wrap">{it.post.content}</p>
              <div className="-mx-5 mt-3">
                <PostImageView src={it.post.image_url} />
              </div>
            </article>
          );
        if (it.type === "external")
          return <ExternalArticleCard key={`e${it.external.id}`} item={it.external} onReport={setReport} />;
        if (it.type === "job") return <JobCards key={`j${it.job.id}`} jobs={[it.job]} title="Job" />;
        if (it.type === "jobs") return <JobCards key="recommendations" grouped jobs={it.jobs} title="Jobs for you" />;
        if (it.type === "people")
          return (
            <section key={`pp${i}`} className="rap-panel p-5" aria-label="People you may know">
              <h3 className="mb-2 text-sm font-semibold">People you may know</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                {it.people.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="flex min-w-0 flex-col items-center gap-2 rounded-lg border border-slate-200 p-4 text-center hover:bg-slate-50"
                    onClick={() => goRoute(`engineer/${p.id}`)}
                  >
                    <Av name={displayName(p)} s={48} src={p.avatar_url} />
                    <span className="text-sm font-semibold">{displayName(p)}</span>
                    {p.headline && <span className="line-clamp-2 text-xs text-slate-700">{p.headline}</span>}
                    {!!p.reasons?.length && (
                      <span className="text-xs text-slate-500">{p.reasons.slice(0, 2).join(" · ")}</span>
                    )}
                    <span className="text-sm font-semibold text-link">View profile</span>
                  </button>
                ))}
              </div>
            </section>
          );
        return (
          <div key="welcome" className="rap-panel v2-empty">
            <Ic n="users" s={36} c="mx-auto" />
            <h3>Welcome to your feed</h3>
            <p>Posts from your network and from around the web will appear here.</p>
            <Btn v="outline" sm onClick={() => goRoute("network")}>
              Find people
            </Btn>
          </div>
        );
      })}
      {error && (
        <div role="alert">
          {error}{" "}
          <button type="button" onClick={() => load()}>
            Retry
          </button>
        </div>
      )}
      {loading && <div className="rap-panel p-6 text-center text-slate-500">Loading…</div>}
      <div ref={sentinel} aria-hidden="true" />
      {more && !loading && (
        <div className="flex justify-center py-4">
          <Btn v="outline" sm onClick={() => load()}>
            Load more
          </Btn>
        </div>
      )}
      {notice && (
        <p role="status" className="text-center text-sm text-slate-600">
          {notice}
        </p>
      )}
      <Modal open={report !== null} onClose={() => setReport(null)} title="Report this post">
        <label className="v2-field">
          Reason
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option>Spam or misleading</option>
            <option>Offensive or harmful</option>
            <option>Broken or wrong link</option>
            <option>Other</option>
          </select>
        </label>
        <Btn full onClick={submitReport}>
          Submit report
        </Btn>
      </Modal>
    </section>
  );
}
