import { useCallback, useEffect, useRef, useState } from "react";
import { Av, Btn, Ic, Modal, Tag } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { displayName, goRoute, safeHref, timeAgo } from "./live";

type External = {
  id: string;
  title: string;
  excerpt?: string | null;
  url: string;
  discussion_url?: string | null;
  author_name?: string | null;
  image_url?: string | null;
  tags: string[];
  published_at: string;
  source: { name: string; label: string; homepage?: string | null };
};
type Job = { id: string; title: string; slug: string; company_name: string; location?: string | null };
type Person = { id: string; full_name?: string; avatar_url?: string | null; reasons?: string[] };
export type StreamItem =
  | { type: "post"; tier: string; post: any }
  | { type: "external"; tier: string; external: External }
  | { type: "job"; tier: string; job: Job }
  | { type: "jobs"; jobs: Job[] }
  | { type: "people"; people: Person[] }
  | { type: "welcome" };

const ext = { target: "_blank", rel: "noopener noreferrer nofollow" } as const;

function ExternalCard({ it, onReport }: { it: External; onReport: (id: string) => void }) {
  const href = safeHref(it.url);
  const home = safeHref(it.source.homepage);
  const img = safeHref(it.image_url);
  const discussion = safeHref(it.discussion_url);
  return (
    <article className="rap-panel overflow-hidden" data-external="true">
      {img && href && (
        <a href={href} {...ext} tabIndex={-1} aria-hidden="true">
          <img
            src={img}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="max-h-56 w-full object-cover"
            onError={(e) => ((e.target as HTMLImageElement).style.display = "none")}
          />
        </a>
      )}
      <div className="p-5">
        <p className="text-xs text-slate-500">
          <Tag v="gray">External</Tag>{" "}
          {home ? (
            <a href={home} {...ext} className="hover:underline">
              {it.source.label}
            </a>
          ) : (
            it.source.label
          )}
          {it.author_name ? ` · ${it.author_name}` : ""} · {timeAgo(it.published_at)}
        </p>
        <h3 className="mt-1 text-base font-semibold">
          {href ? (
            <a href={href} {...ext} className="hover:underline">
              {it.title}
            </a>
          ) : (
            it.title
          )}
        </h3>
        {it.excerpt && <p className="mt-1 text-sm text-slate-600">{it.excerpt}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {it.tags.slice(0, 4).map((t) => (
            <Tag key={t} v="gray">
              {t}
            </Tag>
          ))}
          {href && (
            <a href={href} {...ext} className="font-semibold text-blue-600">
              Read on {it.source.label}
            </a>
          )}
          {discussion && (
            <a href={discussion} {...ext} className="text-blue-600">
              Discussion
            </a>
          )}
          <button type="button" className="ml-auto text-xs text-slate-500" onClick={() => onReport(it.id)}>
            Report
          </button>
        </div>
      </div>
    </article>
  );
}

function JobCards({ jobs, title }: { jobs: Job[]; title: string }) {
  return (
    <section className="rap-panel p-5" aria-label={title}>
      <h3 className="mb-2 text-sm font-semibold">
        <Ic n="briefcase" s={14} c="mr-1 inline" />
        {title}
      </h3>
      <ul className="space-y-2">
        {jobs.map((j) => (
          <li key={j.id}>
            <button
              type="button"
              className="text-left text-blue-600 hover:underline"
              onClick={() => goRoute(`job/${j.id}`)}
            >
              {j.title}
            </button>{" "}
            <span className="text-sm text-slate-500">
              {j.company_name}
              {j.location ? ` · ${j.location}` : ""}
            </span>
          </li>
        ))}
      </ul>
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

  const load = useCallback(
    async (reset = false) => {
      if (loading || (!more && !reset)) return;
      setLoading(true);
      setError("");
      try {
        const r = await api.get("/social/stream", { params: { limit: 20, ...(!reset && cursor ? { cursor } : {}) } });
        setItems((prev) => (reset ? r.data.items : [...prev, ...r.data.items]));
        setCursor(r.data.next_cursor);
        setMore(!!r.data.has_more);
      } catch (e) {
        setError(extractErrorMessage(e, "Couldn’t load your feed."));
      } finally {
        setLoading(false);
      }
    },
    [cursor, loading, more],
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
      {items.map((it, i) => {
        if (it.type === "post")
          return renderPost ? (
            <div key={`p${it.post.id}`}>{renderPost(it.post)}</div>
          ) : (
            <article key={`p${it.post.id}`} className="rap-panel p-5">
              <header className="flex items-center gap-3">
                <Av name={displayName(it.post.author)} s={36} />
                <div>
                  <b>{displayName(it.post.author)}</b>
                  <p className="text-xs text-slate-500">{timeAgo(it.post.created_at)}</p>
                </div>
              </header>
              <p className="mt-3 whitespace-pre-wrap">{it.post.content}</p>
            </article>
          );
        if (it.type === "external")
          return <ExternalCard key={`e${it.external.id}`} it={it.external} onReport={setReport} />;
        if (it.type === "job") return <JobCards key={`j${it.job.id}`} jobs={[it.job]} title="Job" />;
        if (it.type === "jobs") return <JobCards key={`js${i}`} jobs={it.jobs} title="Jobs for you" />;
        if (it.type === "people")
          return (
            <section key={`pp${i}`} className="rap-panel p-5" aria-label="People you may know">
              <h3 className="mb-2 text-sm font-semibold">People you may know</h3>
              <div className="flex flex-wrap gap-4">
                {it.people.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="flex items-center gap-2"
                    onClick={() => goRoute(`engineer/${p.id}`)}
                  >
                    <Av name={displayName(p)} s={32} />
                    <span className="text-sm">{displayName(p)}</span>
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
