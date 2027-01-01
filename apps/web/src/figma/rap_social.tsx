import { Photo } from "@/components/Photo";
import { CompanyBranding } from "./rap_billing_extras";
import { StoriesRail } from "./StoriesRail";
import { ExternalReading } from "./ExternalReading";
import { Composer, MessageText } from "./Composer";
import { JobsForYou, PeopleCarousel, PostSkeleton } from "./FeedCards";
import { ForYouStream } from "./ForYouStream";
import { FeedTopics } from "./FeedTopics";
import { CompanyPosts } from "./CompanyPosts";
import { PostImagePicker, PostImageView, type PostImageDraft } from "./PostImage";
import { useState, useEffect, useRef } from "react";
import { ErrorState, LoadingState } from "./NetworkStates";
import { Ic, Av, Btn, Card, Modal, cx, Notice, Lg } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { ShareButtons } from "./ShareButtons";
import { useAuth } from "@/lib/auth";
import { useApi, dateTime, timeAgo, goRoute, safeHref, displayName } from "./live";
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
    // A jump never lands on the card it started from, however short the row is.
    const step = Math.sign(delta) * Math.min(Math.abs(delta), Math.max(cards.length - 1, 1));
    cards[(from + step + cards.length) % cards.length].focus();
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
  const [withPhoto, setWithPhoto] = useState(false);
  const [posting, setPosting] = useState(false);
  // One request at a time: a second click or Enter never posts twice.
  const sending = useRef(false);
  const write = (photo = false) => {
    setDraft("");
    setEdit(null);
    setWithPhoto(photo);
    if (photo) setAudience("Public");
    setCompose(true);
  };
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
    if (!txt.trim() || sending.current) return;
    sending.current = true;
    try {
      const r = await api.post(`/social/posts/${p.id}/comments`, { content: txt.trim() });
      setComments((c) => ({ ...c, [p.id]: [...(c[p.id] || []), { ...r.data, local: true }] }));
      patch(p.id, { comment_count: (p.comment_count || 0) + 1 });
      setTxt("");
    } catch (e) {
      fail(e, "Couldn't post your comment.");
    } finally {
      sending.current = false;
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
    if (!draft.trim() || sending.current) return;
    sending.current = true;
    setPosting(true);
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
      setNotice(edit ? "Your post was changed" : "Your post is live");
    } catch (e) {
      fail(e, "Couldn't save your post.");
    } finally {
      sending.current = false;
      setPosting(false);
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
                <button
                  type="button"
                  className="rap-post-name hover:underline"
                  onClick={() => (user ? go(`member/${encodeURIComponent(p.author_id)}`) : go("login"))}
                >
                  {by}
                </button>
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
          <p
            className="rap-post-body"
            data-tone={
              p.content && p.content.length < 110 && !p.image_url && !p.link_url
                ? [...p.id].reduce((h, c) => h + c.charCodeAt(0), 0) % 5
                : undefined
            }
          >
            {p.content}
          </p>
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
            <button onClick={() => write()} className="rap-composer-pill">
              What&apos;s on your mind, {first}?
            </button>
          </div>
          <div className="rap-composer-actions">
            <button onClick={() => write(true)}>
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
          <StoriesRail />
          <button type="button" aria-label="Next jobs" className="rap-story-next" onClick={() => moveStory(4)}>
            <Ic n="right" s={22} />
          </button>
        </div>
      )}
      <div className="rap-feed-bar">
        <h2 className="sr-only">Posts</h2>
        <div role="group" aria-label="Which posts">
          {(
            [
              ["foryou", "For you"],
              ...(user ? [["connections", "Connections"]] : []),
              ["public", "Everyone"],
              ["web", "Around the web"],
            ] as [string, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === (view === "members" ? (user ? scope : "public") : view)}
              onClick={() => {
                setPage(1);
                if (key === "foryou" || key === "web") {
                  setSearch("");
                  setQuery("");
                  setView(key);
                } else {
                  setScope(key);
                  setView("members");
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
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
        <div className="rap-write-who">
          <Av name={me} s={52} src={user?.avatar_url} />
          <div>
            <b>{me}</b>
            <select aria-label="Post visibility" value={audience} onChange={(e) => setAudience(e.target.value)}>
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
          className="rap-write"
        />
        {!edit && (
          <PostImagePicker
            value={audience === "Connections" ? null : image}
            open={withPhoto}
            onChange={setImage}
            disabled={audience === "Connections"}
            disabledReason="Images can be added to public posts."
          />
        )}
        <p className="rap-write-note">
          {audience === "Connections" ? "Visible to your connections." : "Visible to everyone on Remote AI Platform."}
        </p>
        <Btn full c="rap-write-go" disabled={posting || !draft.trim()} onClick={submitPost}>
          {posting ? "Posting…" : edit ? "Save changes" : "Post"}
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
        body: "",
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
      <h2>Recent activity</h2>
      {(connections.loading || notifications.loading) && <p role="status">Loading network activity…</p>}
      {Boolean(connections.error || notifications.error) && (
        <p role="alert">Some network activity could not be loaded.</p>
      )}
      {!connections.loading && !notifications.loading && !connections.error && !notifications.error && !rows.length && (
        <p className="mt-3">Nothing new yet. New connections and answers show up here.</p>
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
    </Card>
  );
}
