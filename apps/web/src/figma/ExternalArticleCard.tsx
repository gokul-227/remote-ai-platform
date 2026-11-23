import { Ic } from "./rap_kit";
import { safeHref, timeAgo } from "./live";

export type ExternalArticle = {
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
const outbound = { target: "_blank", rel: "noopener noreferrer nofollow" } as const;

/** One reading card across both feed views; attribution stays separate from member posts. */
export function ExternalArticleCard({ item, onReport }: { item: ExternalArticle; onReport?: (id: string) => void }) {
  const href = safeHref(item.url);
  const home = safeHref(item.source.homepage);
  const image = safeHref(item.image_url);
  const discussion = safeHref(item.discussion_url);
  const social = item.source.name === "NEWS_MASTODON";
  const body = social ? item.excerpt || item.title : item.excerpt;
  const initials = item.source.label
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("");
  return (
    <article className="rap-panel rap-reading-card" data-external="true">
      <header className="rap-reading-source">
        <span className="rap-source-mark" aria-hidden="true">
          {initials}
        </span>
        <div>
          {home ? (
            <a href={home} {...outbound}>
              {item.source.label}
            </a>
          ) : (
            <b>{item.source.label}</b>
          )}
          <p>
            {item.author_name ? `${item.author_name} · ` : ""}
            {timeAgo(item.published_at)}
          </p>
        </div>
        <span className="rap-external-label">External</span>
      </header>
      <div className="rap-reading-body">
        {!social && (
          <h3>
            {href ? (
              <a href={href} {...outbound}>
                {item.title}
              </a>
            ) : (
              item.title
            )}
          </h3>
        )}
        {body && <p className={social ? "rap-reading-post" : "rap-reading-excerpt"}>{body}</p>}
      </div>
      {image && href && (
        <a className="rap-reading-image" href={href} {...outbound} tabIndex={-1} aria-hidden="true">
          <img
            src={image}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(event) => {
              event.currentTarget.parentElement!.style.display = "none";
            }}
          />
        </a>
      )}
      <footer className="rap-reading-footer">
        {href && (
          <a href={href} {...outbound}>
            Read {social ? "original post" : "article"}
            <Ic n="right" s={14} />
          </a>
        )}
        {discussion && (
          <a href={discussion} {...outbound}>
            Discussion
          </a>
        )}
        {onReport && (
          <button type="button" onClick={() => onReport(item.id)}>
            Report
          </button>
        )}
      </footer>
    </article>
  );
}
