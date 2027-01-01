import type { ReactNode } from "react";
import { Photo, type PhotoName } from "@/components/Photo";
import { goRoute } from "./live";
import { Btn, Card, Ic, cx } from "./rap_kit";

/** One area of the product as a picture: its number, what is live in it and one button. */
export function Tile({
  title,
  photo,
  tone,
  count,
  big,
  wide,
  to,
  action,
  children,
  resource,
}: {
  title: string;
  photo: PhotoName;
  tone: "blue" | "violet" | "green" | "amber" | "pink" | "navy";
  count?: number;
  big?: boolean;
  wide?: boolean;
  to: string;
  action: string;
  children: ReactNode;
  resource?: { loading: boolean; error?: unknown; reload: () => void };
}) {
  return (
    <Card c={cx("rap-pic", big && "is-big", wide && "is-wide")} p="p-0">
      <div className="rap-pic-head" data-pic={tone}>
        <h2>{title}</h2>
        {!resource?.loading && !resource?.error && !!count && (
          <span key={count} className="rap-pic-count">
            {count.toLocaleString()}
          </span>
        )}
      </div>
      <Photo name={photo} />
      <div className="rap-pic-body" aria-busy={resource?.loading}>
        {resource?.loading ? (
          <p role="status">Loading {title.toLowerCase()}…</p>
        ) : resource?.error ? (
          <>
            <p role="status">Couldn’t load {title.toLowerCase()}. Try again.</p>
            <Btn v="gray" sm c="min-h-11" onClick={resource.reload}>
              Retry {title.toLowerCase()}
            </Btn>
          </>
        ) : (
          children
        )}
      </div>
      <button type="button" className="rap-pic-go" onClick={() => goRoute(to)}>
        {action}
        <Ic n="right" s={18} />
      </button>
    </Card>
  );
}
