import { CompanyBranding } from "./rap_billing_extras";
import { StoriesRail } from "./StoriesRail";
import { notificationGroup, notificationTarget } from "./notification_routes";
import { navTone } from "./tone";
import type { ReactNode } from "react";
import { MessageCreditNote } from "./rap_billing_extras";
import { PrivateGroupAccess } from "./PrivateGroupAccess";
import { AttachmentPicker, MessageAttachments } from "./ChannelAttachments";
import { GroupModeration } from "./GroupModeration";
import { ExternalReading } from "./ExternalReading";
import { Composer, MessageText } from "./Composer";
import { JobsForYou, PeopleCarousel, PostSkeleton } from "./FeedCards";
import { ForYouStream } from "./ForYouStream";
import { FeedTopics } from "./FeedTopics";
import { CompanyPosts } from "./CompanyPosts";
import { PostImagePicker, PostImageView, type PostImageDraft } from "./PostImage";
import { Fragment, useState, useEffect, useRef } from "react";
import { EmptyState, ErrorState, LoadingState } from "./NetworkStates";
import { Ic, Av, Btn, Card, Tag, Modal, cx, Notice, Lg } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { ShareButtons } from "./ShareButtons";
import { useAuth } from "@/lib/auth";
import { useApi, useWide, dateTime, timeAgo, goRoute, safeHref, statusOf, displayName } from "./live";
const go = (r: string) => {
  goRoute(r);
};
const REACTION_LABEL: Record<string, string> = {
  LIKE: "Liked",
  CELEBRATE: "Celebrate",
  SUPPORT: "Support",
  INSIGHTFUL: "Insightful",
  CURIOUS: "Curious",
};

const REACTION_EMOJI: Record<string, string> = {
  LIKE: "👍",
  CELEBRATE: "🎉",
  SUPPORT: "🤝",
  INSIGHTFUL: "💡",
  CURIOUS: "🤔",
};

/** Facebook-style reactions: a small button opens a row of labelled reactions (Escape or a click outside closes it). */
function ReactionPicker({ current, onPick }: { current: string; onPick: (kind: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        box.current?.querySelector("button")?.focus();
      } else if (box.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={box} className="rap-reaction-picker">
      <button
        type="button"
        aria-label="Choose a reaction"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-full items-center rounded-lg px-2 text-slate-500 hover:bg-slate-100"
      >
        <span aria-hidden="true" className="text-[17px] leading-none">
          {REACTION_EMOJI[current] ?? "😊"}
        </span>
        <Ic n="down" s={14} />
      </button>
      {open && (
        <div role="group" aria-label="Reactions" className="rap-reaction-menu">
          {Object.entries(REACTION_LABEL).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={current === k}
              title={k === "LIKE" ? "Like" : label}
              onClick={() => {
                setOpen(false);
                box.current?.querySelector("button")?.focus();
                onPick(current === k ? "" : k);
              }}
            >
              <span aria-hidden="true">{REACTION_EMOJI[k]}</span>
              <span className="sr-only">{k === "LIKE" ? "Like" : label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const COMMENT_PAGE = 50;

export function Feed() {
  /* Live: /social feed, likes, comments, posts, moderation reports */ const { user } = useAuth();
  const me = user ? displayName(user) : "You";
  const first = me.split(" ")[0];
  // The signed-in desktop shell already mounts JobsRail. Match .rap-right in index.css.
  const [compactFeed, setCompactFeed] = useState(false);
  useEffect(() => {
    const compact = window.matchMedia?.("(max-width: 1200px)");
    if (!compact) return;
    const sync = () => setCompactFeed(compact.matches);
    sync();
    compact.addEventListener?.("change", sync);
    return () => compact.removeEventListener?.("change", sync);
  }, []);
  const inlineJobs = !user || compactFeed;
  const [filters, setFilters] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const moveStory = (delta: number) => {
    const cards = [...(rail.current?.querySelectorAll<HTMLButtonElement>(".rap-story") ?? [])];
    if (!cards.length) return;
    const from = Math.max(cards.indexOf(document.activeElement as HTMLButtonElement), 0);
    cards[(from + delta + cards.length) % cards.length].focus();
  };
  const [page, setPage] = useState(1);
  const [streamVersion, setStreamVersion] = useState(0);
  const [scope, setScope] = useState("connections");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("latest");
  const [view, setView] = useState<"foryou" | "members" | "web">("foryou");
  const feed = useApi<any>(
    view !== "members" ? null : user && scope === "connections" ? "/social/feed" : "/social/posts/public",
    {
      page,
      page_size: 20,
      q: query,
      order: sort,
    },
  );
  const [local, setLocal] = useState<Record<string, any>>({});
  // Never an empty feed: when your network is quiet (page 1, no search), fall
  // back to public member posts, then to the curated "From around the web" stream.
  const quiet =
    view === "members" && page === 1 && !query && !!feed.data && !feed.error && !(feed.data?.posts ?? []).length;
  const publicFallback = useApi<any>(quiet && scope === "connections" ? "/social/posts/public" : null, {
    page: 1,
    page_size: 10,
    q: "",
    order: sort,
  });
  const fallbackPosts: any[] = quiet ? (publicFallback.data?.posts ?? []) : [];
  const fallbackReady = !quiet || scope !== "connections" || !!publicFallback.data || !!publicFallback.error;
  const posts = (feed.data?.posts?.length ? feed.data.posts : fallbackPosts)
    .map((p: any) => ({ ...p, ...(local[p.id] || {}) }))
    .filter((p: any) => !p.hidden);
  const [compose, setCompose] = useState(() => !!user && window.location.hash === "#feed/compose");
  const [draft, setDraft] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const [comment, setComment] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, any[]>>({});
  const [commentsFailed, setCommentsFailed] = useState<string | null>(null);
  const [nextComments, setNextComments] = useState<Record<string, number>>({});
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [txt, setTxt] = useState("");
  const [report, setReport] = useState<string | null>(null);
  const [reason, setReason] = useState("Spam or misleading content");
  const [notice, setNotice] = useState("");
  const [audience, setAudience] = useState("Public");
  const [image, setImage] = useState<PostImageDraft | null>(null);
  const patch = (id: string, v: any) => setLocal((l) => ({ ...l, [id]: { ...(l[id] || {}), ...v } }));
  const fail = (e: unknown, m: string) => setNotice(extractErrorMessage(e, m));
  const like = async (p: any) => {
    if (!user) {
      go("login");
      return;
    }
    try {
      const r = await api.post(`/social/posts/${p.id}/like`);
      patch(p.id, { liked_by_me: r.data.liked, like_count: r.data.like_count });
    } catch (e) {
      fail(e, "Couldn't update your like.");
    }
  };
  const react = async (p: any, reaction: string) => {
    if (!user) {
      go("login");
      return;
    }
    try {
      const r = reaction
        ? await api.put(`/social/posts/${p.id}/reaction`, { reaction })
        : await api.delete(`/social/posts/${p.id}/reaction`);
      patch(p.id, {
        my_reaction: r.data.my_reaction,
        liked_by_me: !!r.data.my_reaction,
        like_count: r.data.like_count,
      });
    } catch (e) {
      fail(e, "Couldn't update your reaction.");
    }
  };
  // Oldest first, one page at a time: the API returns at most COMMENT_PAGE comments per request.
  const loadComments = async (id: string, page = 1) => {
    setCommentsFailed(null);
    try {
      const r = await api.get(`/social/posts/${id}/comments`, { params: { page, page_size: COMMENT_PAGE } });
      setComments((c) => {
        // A comment just written here sits at the end until its own page is loaded.
        const seen = new Set(r.data.map((x: any) => x.id));
        const kept = page === 1 ? [] : c[id] || [];
        const pending = kept.filter((x: any) => x.local && !seen.has(x.id));
        return { ...c, [id]: [...kept.filter((x: any) => !x.local && !seen.has(x.id)), ...r.data, ...pending] };
      });
      setNextComments((n) => ({ ...n, [id]: r.data.length === COMMENT_PAGE ? page + 1 : 0 }));
    } catch {
      setCommentsFailed(id);
    }
  };
  const openComments = async (id: string) => {
    if (comment === id) {
      setComment(null);
      return;
    }
    setComment(id);
    await loadComments(id);
  };
  const sendComment = async (p: any) => {
    if (!txt.trim()) return;
    try {
      const r = await api.post(`/social/posts/${p.id}/comments`, { content: txt.trim() });
      setComments((c) => ({ ...c, [p.id]: [...(c[p.id] || []), { ...r.data, local: true }] }));
      patch(p.id, { comment_count: (p.comment_count || 0) + 1 });
      setTxt("");
    } catch (e) {
      fail(e, "Couldn't post your comment.");
    }
  };
  // Your own comments, and any comment on your own post, can be removed.
  const removeComment = async (p: any, commentId: string) => {
    try {
      await api.delete(`/social/posts/${p.id}/comments/${commentId}`);
      setComments((c) => ({ ...c, [p.id]: (c[p.id] || []).filter((x: any) => x.id !== commentId) }));
      patch(p.id, { comment_count: Math.max(0, (p.comment_count || 1) - 1) });
    } catch (e) {
      fail(e, "Couldn't delete that comment.");
    }
  };
  const submitPost = async () => {
    if (!draft.trim()) return;
    try {
      if (edit) {
        await api.patch(`/social/posts/${edit}`, {
          content: draft.trim(),
          visibility: audience === "Connections" ? "CONNECTIONS" : "PUBLIC",
        });
        patch(edit, { content: draft.trim() });
      } else {
        await api.post("/social/posts", {
          content: draft.trim(),
          visibility: audience === "Connections" ? "CONNECTIONS" : "PUBLIC",
          ...(image && audience !== "Connections" ? { image_file_id: image.fileId } : {}),
        });
        setImage(null);
        feed.reload();
        setStreamVersion((v) => v + 1);
      }
      setCompose(false);
    } catch (e) {
      fail(e, "Couldn't save your post.");
    }
  };
  const remove = async (id: string) => {
    try {
      await api.delete(`/social/posts/${id}`);
      patch(id, { hidden: true });
      setConfirmDelete(null);
    } catch (e) {
      fail(e, "Couldn't delete that post.");
    }
  };
  const submitReport = async () => {
    if (!report) return;
    try {
      await api.post("/moderation/reports", { target_type: "POST", target_id: report, reason });
      setNotice("Report submitted for review");
    } catch (e) {
      fail(e, "Couldn't submit that report.");
    }
    setReport(null);
  };
  const sorted = posts;
  const renderPost = (raw: any, idx = -1) => {
    const p = { ...raw, ...(local[raw.id] || {}) };
    if (p.hidden) return null;

    const by = p.company?.name ?? displayName(p.author);
    // Company page posts are edited from the company page.
    const mine = !p.company_id && p.author_id === user?.id;
    return (
      <div key={p.id} className="space-y-4">
        {user && !quiet && idx === 2 && <PeopleCarousel onNotice={setNotice} />}
        {inlineJobs && idx === 5 && <JobsForYou />}
        <article className="rap-panel overflow-hidden">
          <header className="rap-post-head">
            {p.company ? <Lg name={by} s={40} /> : <Av name={by} s={40} src={p.author?.avatar_url} />}
            <div className="flex-1 min-w-0">
              {p.company ? (
                <button
                  type="button"
                  className="rap-post-name hover:underline"
                  onClick={() => go(`company/${p.company.id}`)}
                >
                  {by}
                </button>
              ) : (
                <b className="rap-post-name">{by}</b>
              )}
              {p.author?.headline && <p className="rap-post-meta truncate">{p.author.headline}</p>}
              <p className="rap-post-meta">
                {timeAgo(p.created_at)} ·{" "}
                <Ic n={p.visibility === "CONNECTIONS" ? "users" : "globe"} s={11} c="inline" />
              </p>
            </div>
            {user && (
              <details
                className="relative"
                onClickCapture={(event) => {
                  if ((event.target as Element).closest("button")) event.currentTarget.open = false;
                }}
              >
                <summary aria-label={"Post options for " + by} className="list-none cursor-pointer text-slate-500 p-2">
                  <Ic n="more" />
                </summary>
                <div className="absolute right-0 top-9 z-10 w-48 rounded-lg bg-surface border border-slate-200 shadow-lg p-2">
                  {mine && (
                    <>
                      <button
                        className="rap-nav"
                        onClick={() => {
                          setEdit(p.id);
                          setDraft(p.content);
                          setAudience(p.visibility === "CONNECTIONS" ? "Connections" : "Public");
                          setCompose(true);
                        }}
                      >
                        Edit post
                      </button>
                      <button className="rap-nav" onClick={() => setConfirmDelete(p.id)}>
                        Delete post
                      </button>
                    </>
                  )}
                  {!mine && (
                    <button className="rap-nav" onClick={() => setReport(p.id)}>
                      Report post
                    </button>
                  )}
                  <button className="rap-nav" onClick={() => patch(p.id, { hidden: true })}>
                    Hide from my feed
                  </button>
                </div>
              </details>
            )}
          </header>
          {confirmDelete === p.id && (
            <div
              role="alert"
              className="mx-5 mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm"
            >
              <span className="flex-1 font-semibold text-red-800">Delete this post? This can’t be undone.</span>
              <Btn v="danger" onClick={() => remove(p.id)}>
                Delete
              </Btn>
              <Btn v="gray" onClick={() => setConfirmDelete(null)}>
                Cancel
              </Btn>
            </div>
          )}
          <p className="rap-post-body">{p.content}</p>
          <PostImageView src={p.image_url} alt={`Image shared by ${by}`} />
          {p.link_url && (
            <a
              href={safeHref(p.link_url)}
              target="_blank"
              rel="noopener noreferrer"
              className="mx-5 mb-4 block rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm font-semibold text-link"
            >
              {p.link_preview_title || p.link_url}
            </a>
          )}
          {p.visibility === "PUBLIC" && sharing === p.id && (
            <div className="rap-post-share">
              <div>
                <ShareButtons
                  url={`${window.location.origin}/posts/${p.id}`}
                  title={`${by} on Remote AI Platform`}
                  label="Share post"
                />
              </div>
            </div>
          )}
          {(p.like_count > 0 || p.comment_count > 0) && (
            <div className="rap-post-counts">
              <span className="flex items-center gap-1.5">
                {p.like_count > 0 && (
                  <>
                    <span className="rap-post-reaction-dot">
                      <Ic n="thumb" s={11} />
                    </span>
                    {p.like_count}
                  </>
                )}
              </span>
              {p.comment_count > 0 && (
                <button onClick={() => openComments(p.id)}>
                  {p.comment_count} comment{p.comment_count === 1 ? "" : "s"}
                </button>
              )}
            </div>
          )}
          <div className="rap-post-actions">
            <button
              onClick={() => like(p)}
              className={cx(
                "flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 font-semibold text-sm hover:bg-slate-100",
                p.liked_by_me ? "text-link" : "text-slate-500",
              )}
            >
              <Ic n="thumb" s={19} />
              {p.liked_by_me ? (REACTION_LABEL[p.my_reaction] ?? "Liked") : "Like"}
            </button>
            <ReactionPicker current={p.my_reaction ?? ""} onPick={(k) => react(p, k)} />
            <button
              onClick={() => openComments(p.id)}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 font-semibold text-sm text-slate-500 hover:bg-slate-100"
            >
              <Ic n="comment" s={19} />
              Comment
            </button>
            {p.visibility === "PUBLIC" && (
              <button
                aria-expanded={sharing === p.id}
                onClick={() => setSharing(sharing === p.id ? null : p.id)}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 font-semibold text-sm text-slate-500 hover:bg-slate-100"
              >
                <Ic n="share" s={19} />
                Share
              </button>
            )}
          </div>
          {comment === p.id && (
            <div className="p-5 pt-1 space-y-4">
              {!comments[p.id] && commentsFailed !== p.id && <LoadingState text="Loading comments…" />}
              {commentsFailed === p.id && (
                <ErrorState
                  text="We couldn’t load the comments."
                  retry={() => loadComments(p.id, nextComments[p.id] || 1)}
                />
              )}
              {(comments[p.id] || []).map((c: any) => (
                <div key={c.id} className="flex gap-2">
                  <Av name={displayName(c.author)} s={32} src={c.author?.avatar_url} />
                  <div className="rounded-2xl bg-slate-100 px-4 py-2">
                    <b className="text-xs">{displayName(c.author)}</b>
                    <MessageText text={c.content || ""} c="text-sm" />
                  </div>
                  {user && (c.author_id === user.id || mine) && (
                    <button
                      type="button"
                      className="self-center text-xs font-semibold text-slate-500 hover:underline"
                      aria-label={`Delete comment by ${displayName(c.author)}`}
                      onClick={() => void removeComment(p, c.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              ))}
              {!!nextComments[p.id] && commentsFailed !== p.id && (
                <button
                  type="button"
                  className="text-sm font-semibold text-slate-600 hover:underline"
                  onClick={() => loadComments(p.id, nextComments[p.id])}
                >
                  View more comments
                </button>
              )}
              {user && (
                <div className="flex gap-2">
                  <Av name={me} s={32} src={user?.avatar_url} />
                  <div className="min-w-0 flex-1">
                    <Composer
                      compact
                      label="Write a comment"
                      placeholder="Write a comment…"
                      value={txt}
                      onChange={setTxt}
                      onSend={() => sendComment(p)}
                      sendLabel="Send comment"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </article>
      </div>
    );
  };
  return (
    <div className="rap-member-feed space-y-5">
      <h1 className="sr-only">Feed</h1>
      {user && (
        <div className="rap-panel rap-composer-card">
          <div className="flex items-center gap-2">
            <Av name={me} s={40} src={user?.avatar_url} />
            <button
              onClick={() => {
                setDraft("");
                setEdit(null);
                setCompose(true);
              }}
              className="rap-composer-pill"
            >
              What&apos;s on your mind, {first}?
            </button>
          </div>
          <div className="rap-composer-actions">
            <button
              onClick={() => {
                setDraft("");
                setEdit(null);
                setCompose(true);
              }}
            >
              <Ic n="image" c="rap-ic-photo" />
              Photo
            </button>
            <button onClick={() => go("postjob")}>
              <Ic n="briefcase" c="rap-ic-job" />
              Job
            </button>
            <button onClick={() => go("events")}>
              <Ic n="calendar" c="rap-ic-event" />
              Event
            </button>
          </div>
        </div>
      )}
      {user && (
        <div
          className="rap-story-strip"
          ref={rail}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            moveStory(event.key === "ArrowRight" ? 1 : -1);
          }}
        >
          <StoriesRail
            onCreate={() => {
              setDraft("");
              setEdit(null);
              setCompose(true);
            }}
          />
          <button type="button" aria-label="Next jobs" className="rap-story-next" onClick={() => moveStory(4)}>
            <Ic n="right" s={22} />
          </button>
        </div>
      )}
      <div className="rap-feed-bar">
        <h2>Posts</h2>
        <button type="button" aria-expanded={filters} aria-controls="feed-filters" onClick={() => setFilters(!filters)}>
          <Ic n="filter" s={16} />
          Filters
        </button>
      </div>
      <div
        id="feed-filters"
        hidden={!filters}
        className="rap-feed-controls"
        role="search"
        aria-label="Search and sort posts"
      >
        <div className="rap-feed-toolbar">
          {user && (
            <select
              aria-label="Feed audience"
              className="max-w-full"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value);
                setView("members");
                setPage(1);
              }}
            >
              <option value="connections">My connections</option>
              <option value="public">Discover public posts</option>
            </select>
          )}
          <select
            aria-label="Feed order"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setView("members");
              setPage(1);
            }}
          >
            <option value="latest">Latest</option>
            <option value="most_liked">Most liked</option>
          </select>
        </div>
        <form
          className="rap-feed-toolbar flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
            setView("members");
            setPage(1);
          }}
        >
          <input
            aria-label="Search post content"
            maxLength={200}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search post content"
            className="min-w-0 flex-1"
          />
          <button type="submit" className="h-9 rounded-lg bg-brand px-4 text-sm font-semibold text-white">
            Search posts
          </button>
          {query && (
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setSearch("");
                setQuery("");
                setPage(1);
              }}
            >
              Clear search
            </button>
          )}
          {view === "members" && (
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setSearch("");
                setQuery("");
                setSort("latest");
                setPage(1);
                setView("foryou");
              }}
            >
              Back to For you
            </button>
          )}
        </form>
      </div>
      {user && filters && <FeedTopics onSaved={() => setStreamVersion((v) => v + 1)} />}
      {view === "foryou" ? (
        <ForYouStream key={`${user?.id ?? "guest"}:${streamVersion}`} renderPost={renderPost} />
      ) : view === "web" ? (
        <ExternalReading />
      ) : (
        <>
          {feed.error && (
            <div role="alert">
              Couldn’t load posts.{" "}
              <button type="button" onClick={feed.reload}>
                Retry
              </button>
            </div>
          )}
          {((feed.loading && !feed.data) || (quiet && !fallbackReady)) && <PostSkeleton />}
          {quiet && fallbackReady && (
            <div className="rap-panel flex flex-wrap items-center gap-3 p-4" role="status">
              <Ic n="users" s={28} c="text-link" />
              <div className="min-w-0 flex-1">
                <h3>Your feed is quiet</h3>
                <p className="text-sm text-slate-500">
                  {fallbackPosts.length
                    ? "Here are public posts from across Remote AI Platform while your network grows."
                    : "Here is what is happening around the web while your network grows."}
                </p>
              </div>
              <Btn sm onClick={() => go("suggestions")}>
                Find people
              </Btn>
            </div>
          )}
          {user && quiet && <PeopleCarousel onNotice={setNotice} />}
          {sorted.map((p: any, idx: number) => renderPost(p, idx))}
          {quiet && fallbackReady && !fallbackPosts.length && (
            <>
              {inlineJobs && <JobsForYou />}
              <ExternalReading />
            </>
          )}
          {!feed.loading && !feed.error && !sorted.length && query && (
            <div className="rap-panel v2-empty">
              <Ic n="search" s={36} c="mx-auto" />
              <h3>No matching posts</h3>
              <p>Try another search or discover public posts.</p>
            </div>
          )}
          {(page > 1 || feed.data?.has_more) && (
            <nav aria-label="Feed pages" className="flex items-center justify-center gap-4 py-5">
              <button
                type="button"
                className="text-link disabled:text-slate-400"
                disabled={page === 1 || feed.loading}
                onClick={() => setPage(page - 1)}
              >
                Previous posts
              </button>
              <span aria-live="polite">Page {page}</span>
              <button
                type="button"
                className="text-link disabled:text-slate-400"
                disabled={!feed.data?.has_more || feed.loading}
                onClick={() => setPage(page + 1)}
              >
                Next posts
              </button>
            </nav>
          )}
        </>
      )}
      <Modal open={compose} onClose={() => setCompose(false)} title={edit ? "Edit post" : "Create a post"}>
        <div className="flex gap-3 items-center mb-5">
          <Av name={me} src={user?.avatar_url} />
          <div>
            <b>{me}</b>
            <select
              aria-label="Post visibility"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              className="block text-xs bg-slate-100 p-1 rounded mt-1"
            >
              <option>Public</option>
              <option>Connections</option>
            </select>
          </div>
        </div>
        <textarea
          aria-label="Post content"
          data-autofocus
          value={draft}
          maxLength={3000}
          onChange={(e) => setDraft(e.target.value)}
          rows={6}
          placeholder="Share something with your network…"
          className="w-full resize-none outline-none text-lg"
        />
        {!edit && (
          <PostImagePicker
            value={audience === "Connections" ? null : image}
            onChange={setImage}
            disabled={audience === "Connections"}
            disabledReason="Images can be added to public posts."
          />
        )}
        <p className="text-xs text-slate-500 mb-4">
          {audience === "Connections" ? "Visible to your connections." : "Visible to everyone on Remote AI Platform."}
        </p>
        <Btn full onClick={submitPost}>
          {edit ? "Save changes" : "Post"}
        </Btn>
      </Modal>
      <Modal open={report !== null} onClose={() => setReport(null)} title="Report this post">
        <p className="text-sm text-slate-500">Help keep the community useful and respectful.</p>
        <label className="v2-field">
          Reason
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option>Spam or misleading content</option>
            <option>Harassment</option>
            <option>Inappropriate content</option>
            <option>Other</option>
          </select>
        </label>
        <Btn full onClick={submitReport}>
          Submit report
        </Btn>
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
function CommunityCover({ banner, size }: { banner?: string; size: number }) {
  const url = safeHref(banner);
  const [failed, setFailed] = useState("");
  return url && failed !== url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      className="w-full h-full object-cover"
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(url)}
    />
  ) : (
    <Ic n="users" s={size} />
  );
}

function GroupPages({
  page,
  setPage,
  more,
  label,
}: {
  page: number;
  setPage: (page: number) => void;
  more: boolean;
  label: string;
}) {
  if (page === 1 && !more) return null;
  return (
    <nav aria-label={label + " pages"} className="flex flex-wrap gap-2 p-3">
      {page > 1 && (
        <Btn v="outline" onClick={() => setPage(page - 1)}>
          Previous {label}
        </Btn>
      )}
      {more && <Btn onClick={() => setPage(page + 1)}>More {label}</Btn>}
    </nav>
  );
}

export function Groups({ initial }: { initial?: string | null } = {}) {
  /* Live: /groups (discover, joined, detail, posts, members, join/leave, manage) */ const { user } = useAuth();
  const me = user?.full_name || "You";
  const [tab, setTab] = useState("Discover");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(
    () =>
      initial ||
      (typeof window !== "undefined" ? window.location.hash.match(/^#groups\/([a-f0-9-]{36})$/i)?.[1] : null) ||
      null,
  );
  const [create, setCreate] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [privateGroup, setPrivateGroup] = useState(false);
  const [detailTab, setDetailTab] = useState("Discussion");
  const [post, setPost] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(1);
  const [postPage, setPostPage] = useState(1);
  const [memberPage, setMemberPage] = useState(1);
  const params = { search: q.trim() || undefined, page_size: 50 };
  const discover = useApi<any>(user ? "/groups" : null, { ...params, page: tab === "Discover" ? page : 1 });
  const joined = useApi<any>(user ? "/groups/me/joined" : null, { ...params, page: tab === "Your groups" ? page : 1 });
  const gq = useApi<any>(selected ? `/groups/${selected}` : null);
  const posts = useApi<any>(selected && detailTab === "Discussion" ? `/groups/${selected}/posts` : null, {
    page_size: 50,
    page: postPage,
  });
  const members = useApi<any[]>(selected && detailTab === "Members" ? `/groups/${selected}/members` : null, {
    page_size: 100,
    page: memberPage,
  });
  const g = gq.error ? undefined : gq.data;
  const directory = tab === "Your groups" ? joined : discover;
  const list = directory.data?.groups ?? [];
  const canManage = g && ["owner", "admin"].includes((g.my_role || "").toLowerCase());
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) setNotice(ok);
      gq.reload();
      joined.reload();
      discover.reload();
    } catch (e) {
      setNotice(extractErrorMessage(e, "That didn't work. Please try again."));
    }
  };
  if (!user)
    return (
      <div className="v2-page rap-community">
        <div className="rap-panel v2-empty">
          <Ic n="users" s={36} c="mx-auto" />
          <h3>Sign in to find your community</h3>
          <p>Groups are for Remote AI Platform members.</p>
          <div className="mt-4">
            <Btn onClick={() => go("login")}>Sign in</Btn>
          </div>
        </div>
      </div>
    );
  return (
    <div className="v2-page rap-community">
      {selected ? (
        !g ? (
          <div className="rap-panel p-10 text-center text-slate-500">
            {statusOf(gq.error) === 403 ? (
              <PrivateGroupAccess key={selected} groupId={selected} onApproved={gq.reload} />
            ) : statusOf(gq.error) === 404 ? (
              "This group isn’t available."
            ) : gq.error ? (
              <div role="alert">
                <p>We couldn’t load this group.</p>
                <button className="mt-2 text-sm font-semibold text-link" onClick={gq.reload}>
                  Try again
                </button>
              </div>
            ) : (
              <span role="status">Loading group…</span>
            )}
            <div className="mt-4">
              <button
                className="text-link text-sm"
                onClick={() => {
                  setSelected(null);
                  setPost("");
                  go("groups");
                }}
              >
                ← All groups
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              className="text-link text-sm mb-5"
              onClick={() => {
                setSelected(null);
                setPost("");
                go("groups");
              }}
            >
              ← All groups
            </button>
            <div className="rap-panel overflow-hidden">
              <div
                className="rap-group-cover rap-group-hero flex items-center justify-center"
                data-tone={[...String(g.name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 6}
              >
                <CommunityCover banner={g.banner_url} size={72} />
              </div>
              <div className="p-4 flex flex-wrap gap-3 justify-between items-center">
                <div>
                  <h1>{g.name}</h1>
                  {g.public_page && (
                    <a className="text-link" href={"/groups/" + g.id}>
                      View public page and share
                    </a>
                  )}
                  <p className="mt-2 text-sm text-slate-500">
                    {g.is_private ? "Private" : "Public"} group · {g.member_count} member
                    {g.member_count === 1 ? "" : "s"}
                  </p>
                </div>
                {g.owner_id !== user?.id && (
                  <Btn
                    v={g.is_member ? "gray" : "primary"}
                    onClick={() =>
                      run(
                        () => api.post(`/groups/${g.id}/${g.is_member ? "leave" : "join"}`),
                        g.is_member
                          ? "You left the group"
                          : g.is_private
                            ? "Request sent to join"
                            : "Welcome to the group",
                      )
                    }
                  >
                    {g.is_member ? "Leave group" : "Join group"}
                  </Btn>
                )}
              </div>
              <div className="flex flex-wrap px-2 border-t border-slate-200">
                {["Discussion", "Members", "About", ...(canManage ? ["Manage"] : [])].map((t) => (
                  <button
                    key={t}
                    onClick={() => setDetailTab(t)}
                    aria-pressed={t === detailTab}
                    className="rap-community-tab"
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-6">
              {detailTab === "Discussion" ? (
                <div className="rap-community-columns">
                  <div className="min-w-0">
                    <form
                      className="rap-panel p-4 flex flex-wrap gap-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (post.trim() && g.is_member) {
                          run(async () => {
                            await api.post(`/groups/${g.id}/posts`, { content: post.trim() });
                            setPost("");
                            setPostPage(1);
                            posts.reload();
                          });
                        }
                      }}
                    >
                      <Av name={me} src={user?.avatar_url} />
                      <textarea
                        rows={2}
                        aria-label="Group post"
                        disabled={!g.is_member}
                        placeholder={g.is_member ? "Start a discussion…" : "Join to participate"}
                        value={post}
                        onChange={(e) => setPost(e.target.value)}
                        className="flex-1 min-w-0 bg-slate-100 rounded-lg px-3 py-2"
                      />
                      <button className="rap-button self-end" disabled={!g.is_member || !post.trim()}>
                        Post
                      </button>
                    </form>
                    {(posts.data?.posts ?? []).map((p: any) => (
                      <Card key={p.id} c="rap-group-post mt-4">
                        <div className="flex items-center gap-3">
                          <Av name={displayName(p.author)} s={40} src={p.author?.avatar_url} />
                          <span className="min-w-0">
                            <b className="block">{displayName(p.author)}</b>
                            <span className="block text-xs text-slate-500">
                              {timeAgo(p.created_at)} · {g.name}
                            </span>
                          </span>
                          {(p.author_id === user.id || canManage) && (
                            <button
                              className="ml-auto text-xs text-slate-500 hover:text-red-600"
                              onClick={() =>
                                run(async () => {
                                  await api.delete(`/groups/${g.id}/posts/${p.id}`);
                                  posts.reload();
                                })
                              }
                            >
                              Delete
                            </button>
                          )}
                        </div>
                        <p className="mt-3 whitespace-pre-line">{p.content}</p>
                      </Card>
                    ))}
                    <GroupPages
                      page={postPage}
                      setPage={setPostPage}
                      label="posts"
                      more={postPage * 50 < posts.data?.total}
                    />
                    {posts.loading && !posts.data && <LoadingState text="Loading discussion…" c="rap-panel mt-4" />}
                    {!!posts.error && <ErrorState text="Couldn’t load the discussion." retry={posts.reload} c="mt-4" />}
                    {!posts.loading && !posts.error && !(posts.data?.posts ?? []).length && (
                      <Card c="mt-4 !p-7">
                        <b>Welcome to {g.name}</b>
                        <p className="mt-3 text-slate-500">
                          Introduce yourself, share what you’re building, and ask your community for feedback.
                        </p>
                      </Card>
                    )}
                  </div>
                  <aside className="rap-panel p-4">
                    <h2>About this group</h2>
                    <p className="my-3 line-clamp-4">{g.description || "No description yet."}</p>
                    <Btn full v="gray" onClick={() => setDetailTab("Members")}>
                      View members
                    </Btn>
                  </aside>
                </div>
              ) : detailTab === "Members" ? (
                <div className="rap-panel v2-list">
                  {(members.data ?? []).map((m: any) => (
                    <div className="v2-row" key={m.id}>
                      <Av name={displayName(m.member)} src={m.member?.avatar_url} />
                      <div className="v2-row-main">
                        <a className="font-semibold hover:underline" href={`#member/${m.user_id}`}>
                          {displayName(m.member)}
                        </a>
                        <p>{m.member?.headline || ""}</p>
                      </div>
                      <Tag>{(m.role || "member").charAt(0).toUpperCase() + (m.role || "member").slice(1)}</Tag>
                    </div>
                  ))}
                  <GroupPages
                    page={memberPage}
                    setPage={setMemberPage}
                    label="members"
                    more={memberPage * 100 < g.member_count && members.data?.length === 100}
                  />
                  {members.loading && !members.data && <LoadingState text="Loading members…" />}
                  {!members.loading && !members.error && !members.data?.length && (
                    <EmptyState icon="users" title="No members to show" />
                  )}
                  {!!members.error &&
                    (statusOf(members.error) === 403 ? (
                      <div className="v2-row">Join this group to see its members.</div>
                    ) : (
                      <ErrorState text="Couldn’t load members." retry={members.reload} />
                    ))}
                </div>
              ) : detailTab === "About" ? (
                <Card c="!p-7">
                  <h2>About this community</h2>
                  <p className="mt-4 whitespace-pre-line">{g.description || "No description yet."}</p>
                  {(g.tags || []).length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {g.tags.map((t: string) => (
                        <Tag key={t}>{t}</Tag>
                      ))}
                    </div>
                  )}
                  <h3 className="mt-6">Community guidelines</h3>
                  <p className="mt-2 text-slate-500">
                    Be respectful. Share relevant work. Explain your questions and give constructive feedback.
                  </p>
                </Card>
              ) : (
                <Card c="!p-7">
                  <GroupModeration key={g.id} groupId={g.id} ownerId={g.owner_id} onChange={gq.reload} />
                  <h2 className="mt-6">Group settings</h2>
                  <label className="v2-field">
                    <span>
                      <input
                        type="checkbox"
                        checked={g.is_private}
                        onChange={(e) =>
                          run(() => api.patch(`/groups/${g.id}`, { is_private: e.target.checked }), "Privacy updated")
                        }
                      />{" "}
                      Private group
                    </span>
                  </label>
                  <a href={`#groups/${g.id}`}>Group access link</a>
                  <label className="v2-field">
                    Name
                    <input
                      defaultValue={g.name}
                      onBlur={(e) =>
                        e.target.value.trim() &&
                        e.target.value !== g.name &&
                        run(() => api.patch(`/groups/${g.id}`, { name: e.target.value.trim() }), "Group updated")
                      }
                    />
                  </label>
                  <label className="v2-field">
                    Description
                    <textarea
                      defaultValue={g.description || ""}
                      onBlur={(e) =>
                        e.target.value !== (g.description || "") &&
                        run(() => api.patch(`/groups/${g.id}`, { description: e.target.value }), "Group updated")
                      }
                    />
                  </label>
                  <p className="text-xs text-slate-500">Changes save when you leave a field.</p>
                </Card>
              )}
            </div>
          </>
        )
      ) : (
        <>
          <header className="rap-discovery-hero">
            <div className="rap-discovery-copy">
              <span className="rap-discovery-kicker">
                <Ic n="users" s={15} /> Communities
              </span>
              <h1>Groups</h1>
              <p>Meet people who care about the work you do.</p>
              <div className="rap-discovery-stats">
                <span>
                  <b>{discover.data?.total ?? discover.data?.groups?.length ?? "…"}</b> groups to explore
                </span>
                <span>
                  <b>{joined.data?.total ?? joined.data?.groups?.length ?? "…"}</b> joined
                </span>
              </div>
            </div>
            <div className="rap-discovery-art" aria-hidden="true">
              <svg viewBox="0 0 220 160">
                <rect x="26" y="22" width="76" height="46" rx="14" fill="#fff" />
                <path d="M46 68v16l18-16z" fill="#fff" />
                <rect x="40" y="36" width="48" height="6" rx="3" fill="#0866ff" />
                <rect x="40" y="49" width="32" height="6" rx="3" fill="#c7d7f2" />
                <rect x="124" y="12" width="70" height="40" rx="13" fill="#f7b928" />
                <path d="M172 52v14l-16-14z" fill="#f7b928" />
                <circle cx="148" cy="32" r="4" fill="#fff" />
                <circle cx="160" cy="32" r="4" fill="#fff" />
                <circle cx="172" cy="32" r="4" fill="#fff" />
                <circle cx="64" cy="106" r="14" fill="#fed7aa" />
                <path d="M36 150c2-18 13-27 28-27s26 9 28 27z" fill="#f02849" />
                <circle cx="158" cy="106" r="14" fill="#fde2c4" />
                <path d="M130 150c2-18 13-27 28-27s26 9 28 27z" fill="#31a24c" />
                <circle cx="111" cy="94" r="16" fill="#ffe0c2" />
                <path d="M78 150c2-23 16-34 33-34s31 11 33 34z" fill="#fff" />
              </svg>
            </div>
            <Btn icon="plus" onClick={() => setCreate(true)}>
              Create group
            </Btn>
          </header>
          <form
            className="rap-panel flex flex-wrap items-center gap-2 p-3 mb-4"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
            }}
          >
            <input
              type="search"
              className="rounded-full bg-slate-100 px-4 py-2 min-w-0 flex-auto"
              aria-label="Search groups"
              placeholder="Search groups"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
            {["Discover", "Your groups"].map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tab === t}
                className="rap-community-tab"
                onClick={() => {
                  setTab(t);
                  setPage(1);
                }}
              >
                {t}
              </button>
            ))}
          </form>
          <div className="rap-group-grid">
            {list.map((g: any) => (
              <div key={g.id} className="rap-panel rap-group-card overflow-hidden">
                <button
                  className="rap-group-cover flex w-full items-center justify-center"
                  data-tone={[...String(g.name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 6}
                  aria-label={`Open ${g.name}`}
                  onClick={() => {
                    setSelected(g.id);
                    go(`group/${g.id}`);
                    setDetailTab("Discussion");
                  }}
                >
                  <CommunityCover banner={g.banner_url} size={48} />
                </button>
                <div className="rap-group-card-body">
                  <button
                    onClick={() => {
                      setSelected(g.id);
                      go(`group/${g.id}`);
                      setDetailTab("Discussion");
                    }}
                    className="font-semibold text-left text-lg"
                  >
                    {g.name}
                  </button>
                  <p className="text-xs text-slate-500 mt-1">
                    {g.member_count} member{g.member_count === 1 ? "" : "s"} · {g.is_private ? "Private" : "Public"}
                  </p>
                  <p className="rap-group-card-desc">{g.description}</p>
                  <Btn
                    full
                    v={g.is_member ? "gray" : "outline"}
                    onClick={() => {
                      setSelected(g.id);
                      go(`group/${g.id}`);
                      setDetailTab("Discussion");
                    }}
                  >
                    {g.is_member ? "View group" : "Explore group"}
                  </Btn>
                </div>
              </div>
            ))}
          </div>
          <GroupPages page={page} setPage={setPage} label="groups" more={page * 50 < directory.data?.total} />
          {directory.loading && !list.length && <LoadingState text="Loading groups…" c="rap-panel mt-4" />}
          {!directory.loading && !list.length && directory.error ? (
            <ErrorState
              text="We couldn’t load groups."
              retry={() => {
                discover.reload();
                joined.reload();
              }}
              c="mt-4"
            />
          ) : (
            !directory.loading &&
            !list.length && (
              <EmptyState
                c="rap-panel mt-4"
                icon="users"
                title={tab === "Your groups" && !q ? "You haven’t joined any groups yet" : "No groups found"}
                text={
                  tab === "Your groups"
                    ? "Discover a community or create your own."
                    : "Try another search, or create the group you’re looking for."
                }
                action={
                  tab === "Your groups" && !q ? (
                    <Btn onClick={() => setTab("Discover")}>Discover groups</Btn>
                  ) : q ? (
                    <Btn
                      v="line"
                      onClick={() => {
                        setQ("");
                        setPage(1);
                      }}
                    >
                      Clear search
                    </Btn>
                  ) : undefined
                }
              />
            )
          )}
        </>
      )}
      <Modal open={create} onClose={() => setCreate(false)} title="Create a group">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const startedAt = window.location.hash;
            run(async () => {
              const r = await api.post("/groups", {
                name: name.trim(),
                description: desc.trim() || undefined,
                is_private: privateGroup,
              });
              setCreate(false);
              setName("");
              setDesc("");
              // Someone who has already moved to another page stays there.
              if (window.location.hash !== startedAt) return;
              setSelected(r.data.id);
              go(`group/${r.data.id}`);
            }, "Group created");
          }}
        >
          <label className="v2-field">
            Group name
            <input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="v2-field">
            Description
            <textarea required value={desc} onChange={(e) => setDesc(e.target.value)} rows={4} />
          </label>
          <label className="rap-check-row mb-4">
            <input type="checkbox" checked={privateGroup} onChange={(e) => setPrivateGroup(e.target.checked)} />
            <span>Private group. You approve each request to join.</span>
          </label>
          <button className="rap-button w-full">Create group</button>
        </form>
      </Modal>
      <Notice text={notice} onDismiss={() => setNotice("")} />
    </div>
  );
}
export function Messenger() {
  /* Live: /conversations + messages */ const { user } = useAuth();
  const convs = useApi<any[]>("/conversations");
  const [who, setWho] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [selection, setSelection] = useState<{ conversation: string; ids: string[] } | null>(null);
  const [sending, setSending] = useState(false);
  const [messageState, setMessageState] = useState<{ conversation: string; messages: any[] } | null>(null);
  const [info, setInfo] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [only, setOnly] = useState<"all" | "unread">("all");
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [startErr, setStartErr] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const list = (convs.data ?? []).filter(
    (c: any) =>
      (c.other_participant?.full_name || "").toLowerCase().includes(q.toLowerCase()) &&
      (only === "all" || c.unread_count > 0),
  );
  const unreadConversations = (convs.data ?? []).filter((c: any) => (c.unread_count ?? 0) > 0).length;
  // Phones show the list first and one chat at a time; wide screens show both, with the latest chat open.
  const wide = useWide();
  const cur = (convs.data ?? []).find((c: any) => c.id === who) || (wide ? list[0] : undefined);
  const draft = drafts[cur?.id] ?? "";
  const err = errors[cur?.id];
  const setErr = (message: string) => setErrors((old) => ({ ...old, [cur.id]: message }));
  const setDraft = (value: string) => setDrafts((old) => ({ ...old, [cur.id]: value.slice(0, 10000) }));
  const listHidden = !wide && (!!cur || !convs.data?.length);
  const msgsLoaded = !!cur && messageState?.conversation === cur.id;
  const msgs = msgsLoaded ? (messageState?.messages ?? []) : [];
  const setMsgs = (value: any[] | ((previous: any[]) => any[])) => {
    if (!cur) return;
    setMessageState((previous) => ({
      conversation: cur.id,
      messages:
        typeof value === "function"
          ? value(previous && previous.conversation === cur.id ? previous.messages : [])
          : value,
    }));
  };
  const name = displayName(cur?.other_participant);
  const attachmentIds = selection?.conversation === cur?.id ? (selection?.ids ?? []) : [];
  const setAttachmentIds = (ids: string[]) => setSelection(cur ? { conversation: cur.id, ids } : null);
  useEffect(() => {
    let to = new URLSearchParams(window.location.search).get("to");
    try {
      to ||= sessionStorage.getItem("rap-contact-id");
      if (to) sessionStorage.removeItem("rap-contact-id");
    } catch {
      // The inbox and URL links still work without session storage.
    }
    if (to) {
      api
        .post("/conversations", { participant_id: to })
        .then((r) => {
          convs.reload();
          setWho(r.data.id);
        })
        .catch((e) =>
          setStartErr(extractErrorMessage(e, "Couldn’t start that conversation. Try again from their profile.")),
        );
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!cur) return;
    let live = true;
    const id = cur.id;
    let request = 0;
    const load = () => {
      const current = ++request;
      return api
        .get(`/conversations/${id}/messages`)
        .then((r) => {
          if (!live || current !== request) return;
          setMsgs(r.data);
          setLoadFailed(null);
        })
        .catch(() => live && current === request && setLoadFailed(id));
    };
    load();
    // Poll for new messages only while the tab is visible.
    const t = setInterval(() => {
      if (!document.hidden) load();
    }, 8000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [cur?.id, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async () => {
    if (!draft.trim() || !cur || sending) return;
    setSending(true);
    setErr("");
    try {
      const r = await api.post(`/conversations/${cur.id}/messages`, {
        content: draft.trim(),
        attachment_ids: attachmentIds,
      });
      setMessageState((prev) =>
        prev && prev.conversation === cur.id && !prev.messages.some((m) => m.id === r.data.id)
          ? { ...prev, messages: [...prev.messages, r.data] }
          : prev,
      );
      setDrafts((old) => (old[cur.id] === draft ? { ...old, [cur.id]: "" } : old));
      setSelection((old) => (old?.conversation === cur.id ? null : old));
      setReloadKey((k) => k + 1);
      convs.reload();
    } catch (e) {
      setErr(extractErrorMessage(e, "Message not sent. Try again."));
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="rap-messages-page">
      <header className="rap-messages-heading">
        <div>
          <span className="rap-discovery-kicker">
            <Ic n="chat" s={15} /> Stay in touch
          </span>
          <h1>Messages</h1>
          <p>Keep conversations and shared work moving.</p>
        </div>
        <div className="rap-messages-summary">
          <span>
            <b>{(convs.data ?? []).length}</b>
            <small>Conversations</small>
          </span>
          <span>
            <b>{unreadConversations}</b>
            <small>Unread</small>
          </span>
        </div>
      </header>
      <div className="rap-panel rap-msgr rap-fill-pane">
        {listHidden && <h2 className="sr-only">Chats</h2>}
        <aside className={cx("rap-msgr-list", listHidden ? "hidden" : "flex")} aria-label="Conversations">
          <div className="rap-msgr-head">
            <h2 className="!text-2xl">Chats</h2>
            <button
              aria-label="New message"
              title="New message"
              onClick={() => go("network")}
              className="rap-msgr-icon"
            >
              <Ic n="edit" s={18} />
            </button>
          </div>
          <label className="rap-msgr-search">
            <Ic n="search" s={16} />
            <input
              type="search"
              aria-label="Search conversations"
              placeholder="Search conversations"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <div role="tablist" aria-label="Show chats" className="rap-msgr-pills">
            {(
              [
                ["all", "All"],
                ["unread", "Unread"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={only === k}
                onClick={() => setOnly(k)}
                className="rap-msgr-pill"
              >
                {label}
              </button>
            ))}
          </div>
          <div className="rap-msgr-rows">
            {list.map((c: any) => {
              const unread = c.unread_count > 0;
              const when = c.last_message?.created_at || c.updated_at;
              return (
                <button
                  key={c.id}
                  onClick={() => setWho(c.id)}
                  aria-current={cur?.id === c.id ? "true" : undefined}
                  className={cx("rap-msgr-row", unread && "rap-msgr-unread")}
                >
                  <Av name={displayName(c.other_participant)} src={c.other_participant?.avatar_url} s={56} />
                  <div className="min-w-0 flex-1">
                    <div className="rap-msgr-row-top">
                      <b className="truncate">{displayName(c.other_participant)}</b>
                      {when && <time>{timeAgo(when)}</time>}
                    </div>
                    <p className="rap-msgr-preview">
                      {c.last_message?.sender_id === user?.id && c.last_message ? "You: " : ""}
                      {c.last_message?.content || "Start a conversation"}
                    </p>
                  </div>
                  {unread && (
                    <span className="rap-msgr-dot" aria-label={`${c.unread_count} unread`}>
                      {c.unread_count}
                    </span>
                  )}
                </button>
              );
            })}
            {!convs.loading && !convs.error && !list.length && (
              <div className="rap-msgr-none">
                <Ic n="chat" s={28} />
                <p>
                  {only === "unread" ? "No unread chats. " : "No conversations yet. "}Message someone from{" "}
                  <button className="font-semibold text-link" onClick={() => go("network")}>
                    your network
                  </button>
                  .
                </p>
              </div>
            )}
          </div>
        </aside>
        <section className={cx("flex-1 flex-col min-w-0", wide || listHidden ? "flex" : "hidden")}>
          {startErr && (
            <p role="alert" className="px-5 pt-3 text-sm text-red-600">
              {startErr}
            </p>
          )}
          {cur ? (
            <>
              <header className="rap-msgr-thread-head">
                {!wide && (
                  <button aria-label="Back to chats" className="rap-msgr-back" onClick={() => setWho(null)}>
                    <Ic n="right" s={22} c="rotate-180" />
                  </button>
                )}
                <Av name={name} src={cur.other_participant?.avatar_url} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[15px] font-bold">{name}</h2>
                  <p className="truncate text-xs text-slate-500">
                    {cur.other_participant?.headline || "Your professional network"}
                  </p>
                </div>
                <button
                  aria-label="Conversation details"
                  aria-expanded={info}
                  aria-controls="rap-msgr-info"
                  onClick={() => setInfo(!info)}
                  className="text-link p-2"
                >
                  <Ic n="user" />
                </button>
              </header>
              {info && (
                <div id="rap-msgr-info" className="bg-brand-soft p-5 text-sm">
                  <b>{name}</b>
                  <p className="mt-1 text-slate-600">
                    Keep your conversations focused on professional opportunities and delivery.
                  </p>
                  {cur.other_participant?.engineer_profile_id && (
                    <button
                      className="mt-3 text-link"
                      onClick={() => {
                        go(`engineer/${encodeURIComponent(String(cur.other_participant.engineer_profile_id))}`);
                      }}
                    >
                      View profile →
                    </button>
                  )}
                </div>
              )}
              <div className="rap-msgr-thread" role="log" aria-live="polite" aria-label={`Messages with ${name}`}>
                {msgs.map((m: any, i: number) => {
                  const mine = m.sender_id === user?.id;
                  const day = m.created_at ? new Date(m.created_at).toDateString() : "";
                  const prev = i > 0 && msgs[i - 1].created_at ? new Date(msgs[i - 1].created_at).toDateString() : "";
                  return (
                    <Fragment key={m.id}>
                      {day && day !== prev && (
                        <div className="rap-msgr-day" role="separator">
                          <span>
                            {new Date(m.created_at).toLocaleDateString(undefined, {
                              weekday: "short",
                              month: "short",
                              day: "numeric",
                            })}
                          </span>
                        </div>
                      )}
                      <div className={cx("rap-msgr-msg", mine ? "rap-msgr-mine" : "rap-msgr-theirs")}>
                        {!mine && <Av name={name} src={cur.other_participant?.avatar_url} s={28} />}
                        <div className="min-w-0">
                          <div title={timeAgo(m.created_at)} className="rap-bubble">
                            <MessageText text={m.content || ""} />
                          </div>
                          <MessageAttachments conversationId={cur.id} messageId={m.id} attachments={m.attachments} />
                        </div>
                      </div>
                    </Fragment>
                  );
                })}
                {!msgsLoaded && loadFailed !== cur.id && <LoadingState text="Loading messages…" />}
                {loadFailed === cur.id && (
                  <ErrorState text="We couldn’t load these messages." retry={() => setReloadKey((k) => k + 1)} />
                )}
                {msgsLoaded && !msgs.length && loadFailed !== cur.id && (
                  <div className="rap-msgr-hello">
                    <Av name={name} src={cur.other_participant?.avatar_url} s={72} />
                    <b>{name}</b>
                    <p>No messages yet — say hello.</p>
                  </div>
                )}
              </div>
              {err && (
                <p role="alert" className="px-5 text-sm text-red-600">
                  {err}
                </p>
              )}
              <AttachmentPicker key={cur.id} selected={attachmentIds} onChange={setAttachmentIds} disabled={sending} />
              <MessageCreditNote
                participants={[String(cur.participant_one_id), String(cur.participant_two_id)]}
                conversationId={String(cur.id)}
                refresh={msgs.length}
              />
              <div className="rap-msgr-composer">
                <Composer
                  key={cur.id}
                  compact
                  label="Message"
                  placeholder="Write a message…"
                  value={draft.slice(0, 10000)}
                  onChange={setDraft}
                  onSend={send}
                  sending={sending}
                  sendLabel="Send message"
                />
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              {convs.loading && !convs.data ? (
                <LoadingState text="Loading conversations…" />
              ) : convs.error && !convs.data ? (
                <ErrorState text="We couldn’t load your conversations." retry={convs.reload} />
              ) : (
                <>
                  <span className="rap-msgr-art" aria-hidden>
                    <Ic n="chat" s={40} />
                  </span>
                  <h3 className="text-xl font-bold">
                    {(convs.data ?? []).length ? "No conversation selected" : "No conversations yet"}
                  </h3>
                  <p className="max-w-sm text-sm text-slate-500">
                    {(convs.data ?? []).length
                      ? "No chats match this view. Show all chats or start a new one."
                      : "Choose a connection from your network or find people in the professional directory."}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Btn icon="plus" onClick={() => go("network")}>
                      New message
                    </Btn>
                    {!convs.data?.length && (
                      <Btn v="outline" icon="search" onClick={() => go("engineers")}>
                        Find people
                      </Btn>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
export function Notifications() {
  const [filter, setFilter] = useState("All");
  const [skip, setSkip] = useState(0);
  const q = useApi<any[]>("/notifications", { skip, limit: 50, unread_only: filter === "Unread" });
  const [failedRoute, setFailedRoute] = useState("");
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState<Record<string, boolean>>({});
  const [readAllError, setReadAllError] = useState(false);
  const rows = (q.data ?? []).map((n: any) => ({ ...n, read: n.is_read || read[n.id] }));
  const visible = rows.filter((x: any) => filter === "All" || !x.read);
  const unreadCount = rows.filter((x: any) => !x.read).length;
  const groups: [string, any[]][] = [];
  for (const x of visible) {
    const g = notificationGroup(x.created_at);
    const last = groups[groups.length - 1];
    if (last && last[0] === g) last[1].push(x);
    else groups.push([g, [x]]);
  }
  const open = async (n: any) => {
    const route = notificationTarget(n.kind).route;
    if (!n.read) {
      setBusy(true);
      setFailedRoute("");
      try {
        await api.patch(`/notifications/${n.id}/read`);
        setRead((r) => ({ ...r, [n.id]: true }));
      } catch {
        setFailedRoute(route);
        return;
      } finally {
        setBusy(false);
      }
    }
    go(route);
  };
  const readAll = async () => {
    setReadAllError(false);
    setFailedRoute("");
    setBusy(true);
    try {
      await api.patch("/notifications/read-all");
      setRead(Object.fromEntries(rows.map((n: any) => [n.id, true])));
      if (filter === "Unread") setSkip(0);
      q.reload();
    } catch {
      setReadAllError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rap-community mx-auto max-w-[840px] space-y-3">
      <div className="rap-panel p-4 rap-notif-head">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1>Notifications</h1>
            <p className="mt-1 text-sm text-slate-500">Keep up with activity across your network and work.</p>
          </div>
          <div className="flex items-center gap-3">
            {rows.some((n: any) => !n.read) && (
              <button
                type="button"
                className="bg-slate-100 rounded-md px-3 py-2 text-[15px] font-semibold"
                disabled={busy}
                onClick={readAll}
              >
                Mark all as read
              </button>
            )}
            <button
              type="button"
              className="rounded-full bg-slate-100 p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Manage notification settings"
              title="Manage notification settings"
              onClick={() => go("notifysettings")}
            >
              <Ic n="settings" s={18} />
            </button>
          </div>
        </div>
        {failedRoute && (
          <p role="alert" className="mt-1 text-sm text-red-700">
            Couldn’t mark this notification as read. Select it to retry or{" "}
            <button className="underline" onClick={() => go(failedRoute)}>
              open anyway
            </button>
            .
          </p>
        )}
        {readAllError && (
          <p role="alert" className="mt-1 text-sm text-red-700">
            Could not mark everything as read. Try again.
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {["All", "Unread"].map((x) => (
            <button
              key={x}
              type="button"
              disabled={busy}
              onClick={() => {
                setSkip(0);
                setFilter(x);
                setFailedRoute("");
              }}
              aria-pressed={filter === x}
              className="rap-community-tab"
            >
              {x}
            </button>
          ))}
        </div>
        <div className="rap-notification-summary" aria-label="Notification summary">
          <div>
            <span className="rap-widget-icon" data-tone="blue">
              <Ic n="bell" s={17} />
            </span>
            <b>{rows.length}</b>
            <small>On this page</small>
          </div>
          <div>
            <span className="rap-widget-icon" data-tone="orange">
              <Ic n="spark" s={17} />
            </span>
            <b>{unreadCount}</b>
            <small>Unread</small>
          </div>
          <div>
            <span className="rap-widget-icon" data-tone="green">
              <Ic n="check" s={17} />
            </span>
            <b>{rows.length - unreadCount}</b>
            <small>Read</small>
          </div>
        </div>
      </div>
      <div className="rap-panel overflow-hidden">
        {q.loading && !q.data && (
          <ul className="rap-skel-list" aria-busy="true" aria-label="Loading notifications">
            {[0, 1, 2].map((i) => (
              <li key={i} className="rap-skel-row">
                <span className="rap-skel rap-skel-avatar" />
                <span className="flex-1 space-y-2">
                  <span className="rap-skel block h-3 w-3/4" />
                  <span className="rap-skel block h-3 w-1/2" />
                </span>
              </li>
            ))}
          </ul>
        )}
        {!!q.error && !q.data && (
          <div className="v2-empty" role="alert">
            <Ic n="bell" s={36} c="mx-auto" />
            <h3>Notifications could not be loaded</h3>
            <p>Check your connection and try again.</p>
            <Btn onClick={q.reload}>Try again</Btn>
          </div>
        )}
        {groups.map(([label, items]) => (
          <section key={label} aria-label={label}>
            <h2 className="px-4 pb-1 pt-3 text-[17px] font-bold text-slate-900">{label}</h2>
            {items.map((x: any) => {
              const t = notificationTarget(x.kind);
              return (
                <button
                  key={x.id}
                  type="button"
                  disabled={busy}
                  onClick={() => open(x)}
                  className={cx(
                    "rap-notif-row flex w-full items-center gap-3 px-4 py-3 text-left",
                    !x.read && "rap-notif-unread",
                  )}
                >
                  {!x.read ? (
                    <span className="order-last h-2 w-2 shrink-0 rounded-full bg-brand">
                      <span className="sr-only">Unread:</span>
                    </span>
                  ) : (
                    <span className="order-last w-2 shrink-0" />
                  )}
                  <span className="rap-notif-badge-wrap">
                    <span className="rap-notif-icon" data-tone={navTone(t.icon)} aria-hidden="true">
                      <Ic n={t.icon} s={26} />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-snug">
                      <b>{x.title}</b> {x.body}
                    </span>
                    <span className="block text-xs text-slate-500">{timeAgo(x.created_at)}</span>
                    {t.action && <span className="rap-notif-action">{t.action}</span>}
                  </span>
                </button>
              );
            })}
          </section>
        ))}
        {(skip > 0 || (q.total ?? 0) > 50) && (
          <nav aria-label="Notification pages" className="flex flex-wrap gap-2 p-3">
            {skip > 0 && (
              <Btn v="outline" disabled={busy} onClick={() => setSkip(skip - 50)}>
                Newer notifications
              </Btn>
            )}
            {skip + 50 < (q.total ?? 0) && (
              <Btn disabled={busy} onClick={() => setSkip(skip + 50)}>
                Older notifications
              </Btn>
            )}
          </nav>
        )}
        {!q.loading && !q.error && visible.length === 0 && (
          <div className="v2-empty">
            <Ic n="bell" s={36} c="mx-auto" />
            <h3>{filter === "Unread" ? "No unread notifications" : "You’re all caught up"}</h3>
            <p>New notifications will appear here.</p>
            <Btn v="outline" onClick={() => go("notifysettings")}>
              Notification settings
            </Btn>
          </div>
        )}
      </div>
    </div>
  );
}

/** Mount alongside the company page's existing Home/About/Jobs content. */
export function CompanySocialTabs({
  company,
  activeTab,
}: {
  activeTab?: "Posts" | "Life" | "Insights";
  company: {
    id: string;
    name?: string;
    description?: string | null;
    location?: string | null;
    industry?: string | null;
    company_size?: string | null;
    hiring_status?: string | null;
    tech_stack?: string[];
    updated_at?: string;
  };
}) {
  const [selected, setTab] = useState("Life");
  const tab = activeTab ?? selected;
  return (
    <Card c="rounded-lg">
      <div className="flex flex-wrap gap-2" aria-label="Company updates" hidden={!!activeTab}>
        {["Posts", "Life", "Insights"].map((t) => (
          <button
            key={t}
            type="button"
            className={cx("rap-pill-tab", tab === t && "is-on")}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      <section className="mt-4" aria-label={`Company ${tab.toLowerCase()}`}>
        {tab === "Posts" && (
          <>
            <h2 className="mb-3">Company posts</h2>
            <CompanyPosts company={company} />
          </>
        )}
        {tab === "Life" && (
          <>
            <h2>Life at this company</h2>
            <p className="mt-2 whitespace-pre-line">
              {company.description || "This company hasn’t shared its working culture yet."}
            </p>
            {company.location && <p className="mt-2">Location: {company.location}</p>}
            {!!company.tech_stack?.length && <p className="mt-2">Technology: {company.tech_stack.join(", ")}</p>}
            <CompanyBranding companyId={company.id} />
          </>
        )}
        {tab === "Insights" && (
          <>
            <h2>Company profile insights</h2>
            <p className="mt-2 text-sm text-slate-500">Details shared on this company’s profile.</p>
            <dl className="mt-3 space-y-2">
              {[
                ["Industry", company.industry],
                ["Company size", company.company_size],
                ["Hiring status", company.hiring_status?.replaceAll("_", " ")],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="font-semibold">{label}</dt>
                  <dd>{value || "Not provided"}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-slate-500">
              Workforce growth and employee activity data are not available.
            </p>
          </>
        )}
      </section>
    </Card>
  );
}

type CatchUpConnection = {
  id: string;
  status: string;
  sender_id: string;
  receiver_id: string;
  updated_at?: string;
  sender?: { full_name?: string; display_name?: string };
  receiver?: { full_name?: string; display_name?: string };
};
type CatchUpNotification = { id: string; kind: string; title: string; body?: string; created_at: string };

/** Keep the existing network UI as children; private activity loads only on Catch up. */
export function NetworkCatchUpTabs({ children }: { children: ReactNode }) {
  const [tab, setTab] = useState("Grow");
  return (
    <div className="space-y-3">
      <div className="mx-auto flex max-w-[1200px] gap-2 px-4" aria-label="Network views">
        {["Grow", "Catch up"].map((t) => (
          <button
            key={t}
            type="button"
            className={cx("rap-pill-tab", tab === t && "is-on")}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Grow" ? children : <NetworkCatchUp />}
    </div>
  );
}

export function NetworkCatchUp() {
  const { user } = useAuth();
  const connections = useApi<CatchUpConnection[]>(user ? "/connections" : null, {
    status: "ACCEPTED",
    limit: 200,
  });
  const notifications = useApi<CatchUpNotification[]>(user ? "/notifications" : null, { limit: 200 });
  if (!user)
    return (
      <Card>
        <h2>Catch up with your network</h2>
        <p>Sign in to see your connection activity.</p>
        <Btn
          onClick={() => {
            sessionStorage.setItem("rap-return-to", "network");
            go("login");
          }}
        >
          Sign in
        </Btn>
      </Card>
    );
  const rows = [
    ...(connections.data ?? [])
      .filter((c) => c.status === "ACCEPTED" && (c.sender_id === user.id || c.receiver_id === user.id))
      .map((c) => ({
        id: `connection-${c.id}`,
        at: c.updated_at,
        title: `Connected with ${displayName(c.sender_id === user.id ? c.receiver : c.sender)}`,
        body: "Connection record last updated",
      })),
    ...(notifications.data ?? [])
      .filter((n) => n.kind.startsWith("connection"))
      .map((n) => ({
        id: `notification-${n.id}`,
        at: n.created_at,
        title: n.title,
        body: n.body,
      })),
  ]
    .filter((r) => r.at && Number.isFinite(Date.parse(r.at)))
    .sort((a, b) => Date.parse(b.at!) - Date.parse(a.at!));
  return (
    <Card>
      <h2>Catch up with your network</h2>
      <p className="mt-2 text-sm text-slate-500">
        Recent connection records and notifications, ordered by their recorded timestamps.
      </p>
      {(connections.loading || notifications.loading) && <p role="status">Loading network activity…</p>}
      {Boolean(connections.error || notifications.error) && (
        <p role="alert">Some network activity could not be loaded.</p>
      )}
      {!connections.loading && !notifications.loading && !connections.error && !notifications.error && !rows.length && (
        <p className="mt-3">No connection activity to catch up on yet.</p>
      )}
      <ul className="mt-3 space-y-3">
        {rows.map((r) => (
          <li key={r.id} className="border-t pt-3">
            <p className="font-semibold">{r.title}</p>
            {r.body && <p>{r.body}</p>}
            <time dateTime={r.at}>{dateTime(r.at!)}</time>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-slate-500">Showing up to 200 connection records and 200 recent notifications.</p>
    </Card>
  );
}
