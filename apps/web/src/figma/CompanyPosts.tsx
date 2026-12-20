import { useState } from "react";
import { Btn, Card, Ic, Lg, Notice, cx, inputCls } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { displayName, goRoute, safeHref, timeAgo, useApi } from "./live";
import { PostSkeleton } from "./FeedCards";
import { ShareButtons } from "./ShareButtons";
import { PostImagePicker, PostImageView, type PostImageDraft } from "./PostImage";

const KINDS = [
  ["all", "All"],
  ["text", "Updates"],
  ["link", "Links"],
  ["image", "Images"],
] as const;

type CompanyPost = {
  id: string;
  content: string;
  link_url?: string | null;
  link_preview_title?: string | null;
  image_url?: string | null;
  like_count: number;
  comment_count: number;
  liked_by_me?: boolean;
  created_at: string;
  author?: { full_name?: string } | null;
};

/** Posts published as the organisation (company page "Posts" tab), with a composer for its owner and admins. */
export function CompanyPosts({ company }: { company: { id: string; name?: string } }) {
  const { user } = useAuth();
  const name = company.name || "This company";
  const [kind, setKind] = useState<string>("all");
  const [page, setPage] = useState(1);
  const list = useApi<{ posts: CompanyPost[]; has_more: boolean; can_post: boolean }>(
    `/social/companies/${company.id}/posts`,
    { kind, page, page_size: 10 },
  );
  const [draft, setDraft] = useState("");
  const [link, setLink] = useState("");
  const [image, setImage] = useState<PostImageDraft | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, Partial<CompanyPost> & { hidden?: boolean }>>({});
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const canPost = !!list.data?.can_post;
  const posts = (list.data?.posts ?? []).map((p) => ({ ...p, ...(local[p.id] || {}) })).filter((p) => !p.hidden);
  const patch = (id: string, v: Partial<CompanyPost> & { hidden?: boolean }) =>
    setLocal((l) => ({ ...l, [id]: { ...(l[id] || {}), ...v } }));

  const submit = async () => {
    if (!draft.trim() || busy) return;
    setBusy(true);
    try {
      if (editing) {
        await api.patch(`/social/posts/${editing}`, { content: draft.trim() });
        patch(editing, { content: draft.trim() });
      } else {
        await api.post(`/social/companies/${company.id}/posts`, {
          content: draft.trim(),
          ...(link.trim() ? { link_url: link.trim() } : {}),
          ...(image ? { image_file_id: image.fileId } : {}),
        });
        setImage(null);
        list.reload();
      }
      setDraft("");
      setLink("");
      setEditing(null);
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't save the post."));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    try {
      await api.delete(`/social/posts/${id}`);
      patch(id, { hidden: true });
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't delete that post."));
    }
  };
  const like = async (p: CompanyPost) => {
    if (!user) {
      goRoute("login");
      return;
    }
    try {
      const r = await api.post(`/social/posts/${p.id}/like`);
      patch(p.id, { liked_by_me: r.data.liked, like_count: r.data.like_count });
    } catch (e) {
      setNotice(extractErrorMessage(e, "Couldn't update your like."));
    }
  };

  return (
    <div className="space-y-4">
      {notice && <Notice text={notice} onDismiss={() => setNotice("")} />}
      {canPost && (
        <Card c="rounded-lg">
          <div className="flex items-start gap-3">
            <Lg name={name} s={44} />
            <div className="min-w-0 flex-1 space-y-2">
              <label className="sr-only" htmlFor="company-post-draft">
                {editing ? "Edit post" : `Post as ${name}`}
              </label>
              <textarea
                id="company-post-draft"
                className={cx(inputCls, "min-h-24")}
                placeholder={`Share an update as ${name}…`}
                maxLength={3000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              {!editing && (
                <input
                  aria-label="Link (optional)"
                  className={inputCls}
                  placeholder="Link (optional, https://…)"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                />
              )}
              {!editing && <PostImagePicker value={image} onChange={setImage} />}
              <div className="flex items-center justify-end gap-2">
                <span className="mr-auto text-xs text-slate-500">
                  <Ic n="globe" s={11} c="inline" /> Public · shown on this page and in the feed
                </span>
                {editing && (
                  <Btn
                    v="ghost"
                    sm
                    onClick={() => {
                      setEditing(null);
                      setDraft("");
                    }}
                  >
                    Cancel
                  </Btn>
                )}
                <Btn sm onClick={submit} disabled={!draft.trim() || busy}>
                  {editing ? "Save" : "Post"}
                </Btn>
              </div>
            </div>
          </div>
        </Card>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Post type">
        {KINDS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            className={cx(
              "rounded-full border px-3 py-1 text-sm font-semibold",
              kind === k ? "border-brand bg-brand-soft text-link" : "border-slate-300 text-slate-600",
            )}
            onClick={() => {
              setKind(k);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {list.loading && !list.data && <PostSkeleton />}
      {!!list.error && (
        <p role="alert" className="text-sm text-danger">
          Couldn’t load this company’s posts.{" "}
          <button onClick={list.reload} className="underline">
            Retry
          </button>
        </p>
      )}
      {!list.error && list.data && !posts.length && (
        <Card c="rounded-lg text-center">
          <p className="font-semibold">No posts yet</p>
          <p className="mt-1 text-sm text-slate-500">
            {canPost ? "Share your first update. It appears here and in members’ feeds." : `${name} hasn’t posted yet.`}
          </p>
        </Card>
      )}
      {posts.map((p) => (
        <article key={p.id} className="rap-panel overflow-hidden">
          <header className="flex items-start gap-3 p-5 pb-3">
            <Lg name={name} s={44} />
            <div className="min-w-0 flex-1">
              <b className="font-semibold">{name}</b>
              <p className="mt-1 text-xs text-slate-500">
                {timeAgo(p.created_at)} · <Ic n="globe" s={11} c="inline" />
                {canPost && p.author && <> · posted by {displayName(p.author)}</>}
              </p>
            </div>
            {canPost && (
              <details className="relative">
                <summary aria-label="Post options" className="cursor-pointer list-none p-2 text-slate-500">
                  <Ic n="more" />
                </summary>
                <div className="absolute right-0 top-9 z-10 w-44 rounded-lg border border-slate-200 bg-surface p-2 shadow-lg">
                  <button
                    className="rap-nav"
                    onClick={() => {
                      setEditing(p.id);
                      setDraft(p.content);
                    }}
                  >
                    Edit post
                  </button>
                  <button className="rap-nav" onClick={() => remove(p.id)}>
                    Delete post
                  </button>
                </div>
              </details>
            )}
          </header>
          <p className="whitespace-pre-line px-5 pb-5 leading-7">{p.content}</p>
          <PostImageView src={p.image_url} alt={`Image shared by ${name}`} />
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
          <details className="mx-5 mb-2 text-sm">
            <summary className="cursor-pointer font-semibold text-slate-500">Share</summary>
            <div className="mt-2">
              <ShareButtons
                url={`${window.location.origin}/posts/${p.id}`}
                title={`${name} on Remote AI Platform`}
                label="Share post"
              />
            </div>
          </details>
          <div className="mx-5 flex items-center justify-between border-b border-slate-200 py-3 text-sm text-slate-500">
            <span className="flex items-center gap-2">
              <span className="rounded-full bg-brand p-1 text-white">
                <Ic n="thumb" s={11} />
              </span>
              {p.like_count}
            </span>
            <span>{p.comment_count} comments</span>
          </div>
          <div className="flex p-2 px-4">
            <button
              onClick={() => like(p)}
              className={cx(
                "flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold hover:bg-slate-100",
                p.liked_by_me ? "text-link" : "text-slate-500",
              )}
            >
              <Ic n="thumb" s={19} />
              {p.liked_by_me ? "Liked" : "Like"}
            </button>
            <button
              onClick={() => goRoute("feed")}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-slate-500 hover:bg-slate-100"
            >
              <Ic n="comment" s={19} />
              Comment in feed
            </button>
          </div>
        </article>
      ))}
      {list.data?.has_more && (
        <div className="text-center">
          <Btn v="line" sm onClick={() => setPage((n) => n + 1)}>
            Older posts
          </Btn>
        </div>
      )}
      {page > 1 && (
        <div className="text-center">
          <Btn v="ghost" sm onClick={() => setPage(1)}>
            Back to newest
          </Btn>
        </div>
      )}
      {!user && <p className="text-center text-sm text-slate-500">Sign in to like and comment.</p>}
    </div>
  );
}
