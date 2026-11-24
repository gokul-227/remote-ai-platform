import { useState } from "react";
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

/** The source's own favicon, falling back to its initials when it can't load. */
function SourceMark({ home, initials }: { home?: string; initials: string }) {
  const [broken, setBroken] = useState(false);
  let icon = "";
  try {
    if (home) icon = `${new URL(home).origin}/favicon.ico`;
  } catch {}
  return (
    <span className="rap-source-mark" aria-hidden="true">
      {icon && !broken ? (
        <img
          src={icon}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
        />
      ) : (
        initials
      )}
    </span>
  );
}

/** One reading card across both feed views; attribution stays separate from member posts. */
export function ExternalArticleCard({ item, onReport }: { item: ExternalArticle; onReport?: (id: string) => void }) {
  const href = safeHref(item.url);
  const home = safeHref(item.source.homepage);
  const image = safeHref(item.image_url);
  const discussion = safeHref(item.discussion_url);
  const social = item.source.name === "NEWS_MASTODON";
  const body = social ? item.excerpt || item.title : item.excerpt;
  const [shared, setShared] = useState("");
  const initials = item.source.label
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("");
  const share = async () => {
    if (!href) return;
    try {
      if (navigator.share) await navigator.share({ title: item.title, url: href });
      else {
        await navigator.clipboard.writeText(href);
        setShared("Link copied");
      }
    } catch {}
  };
  return (
    <article className="rap-panel rap-reading-card" data-external="true">
      <header className="rap-reading-source">
        <SourceMark home={home} initials={initials} />
        <div>
          <b>{item.author_name || item.source.label}</b>
          <p>
            From{" "}
            {home ? (
              <a href={home} {...outbound}>
                {item.source.label}
              </a>
            ) : (
              item.source.label
            )}{" "}
            · {timeAgo(item.published_at)}
          </p>
        </div>
        {onReport && (
          <details className="rap-reading-menu">
            <summary aria-label={`More options for ${item.title}`}>
              <Ic n="more" s={20} />
            </summary>
            <div className="rap-reading-menu-list">
              <button type="button" onClick={() => onReport(item.id)}>
                <Ic n="flag" s={16} />
                Report
              </button>
            </div>
          </details>
        )}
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
            <Ic n="external" s={18} />
            Read {social ? "original post" : "article"}
          </a>
        )}
        {discussion && (
          <a href={discussion} {...outbound}>
            <Ic n="comment" s={18} />
            Discussion
          </a>
        )}
        {href && (
          <button type="button" onClick={share}>
            <Ic n="share" s={18} />
            {shared || "Share"}
          </button>
        )}
      </footer>
    </article>
  );
}
