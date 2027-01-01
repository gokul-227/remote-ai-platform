import { notFound } from "next/navigation";
import { preview } from "@/lib/preview";
import { SITE_URL, summary } from "@/lib/site";
import { socialMetadata } from "@/lib/share";
import { ShareSheet } from "@/components/ShareSheet";
import { PublicFrame, JsonLd } from "./PublicChrome";
import LegacyRedirect from "./[...slug]/LegacyRedirect";
import { Art } from "@/components/Art";

type Kind = "groups" | "events";

/** A readable event time. The page is rendered on the server, so it names UTC rather than guessing the reader's zone. */
export function eventWhen(starts: string, ends?: string | null): string {
  const d = new Date(starts);
  if (Number.isNaN(d.getTime())) return "";
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
  const e = ends ? new Date(ends) : null;
  const sameDay = e && !Number.isNaN(e.getTime()) && day.format(e) === day.format(d);
  return `${day.format(d)} · ${time.format(d)}${sameDay ? ` – ${time.format(e)}` : ""} UTC`;
}
export async function communityMetadata(kind: Kind, id: string) {
  const data = await preview(kind, id);
  if (!data) return { robots: { index: false } };
  const path = "/" + kind + "/" + id;
  const title = data.title + " | Remote AI Platform";
  const description = summary(data.description || "Explore " + data.title + " on Remote AI Platform.");
  const eligible = kind !== "events" || (
    data.title.trim() && (data.description?.trim().length ?? 0) >= 40 &&
    Date.parse(data.ends_at || data.starts_at || "") > Date.now()
  );
  return { title, description, ...(!eligible && { robots: { index: false } }), alternates: { canonical: path }, ...socialMetadata({ title, description, path }) };
}

export async function CommunityPage({ kind, id }: { kind: Kind; id: string }) {
  const data = await preview(kind, id);
  const group = kind === "groups";
  if (!data) {
    if (group) return <LegacyRedirect route={"group/" + encodeURIComponent(id)} />;
    notFound();
  }
  const path = "/" + kind + "/" + id;
  const url = (SITE_URL || "https://remoteaiplatform.com") + path;
  return (
    <PublicFrame>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": group ? "Organization" : "Event",
          name: data.title,
          url,
          description: data.description,
          startDate: data.starts_at,
        }}
      />
      <article className="rap-pub-tint" data-cat="rose">
        <Art name={group ? "groups" : "events"} className="rap-head-art" />
        <strong className="text-link">{group ? "Public group" : "Community event"}</strong>
        <h1 className="my-4 break-words text-3xl font-bold">{data.title}</h1>
        {data.starts_at && <time dateTime={data.starts_at}>{eventWhen(data.starts_at, data.ends_at)}</time>}
        <p className="my-4 whitespace-pre-line break-words">{data.description}</p>
        <ShareSheet path={path} summary={data.title} />
        <a className="font-semibold text-link" href={"/#" + (group ? "group" : "events") + "/" + id}>
          {group ? "Open group" : "View event and RSVP"} →
        </a>
      </article>
    </PublicFrame>
  );
}
