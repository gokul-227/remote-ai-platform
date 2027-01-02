import Link from "@/components/QuietLink";
import { Art, type ArtName } from "@/components/Art";
import { GUIDES } from "@/lib/guides";

const ART: Record<string, ArtName> = {
  "how-to-find-a-remote-job": "search",
  "remote-salary-guide": "salary",
  "remote-work-location-and-time-zones": "groups",
};

/** Every guide as a picture card; the whole card is the link. */
export function GuideCards() {
  return (
    <ul className="rap-guide-grid">
      {GUIDES.map((g) => (
        <li key={g.slug} className="rap-guide-card rap-guide-pic" data-art={ART[g.slug] ?? "guides"}>
          <Art name={ART[g.slug] ?? "guides"} />
          <div>
            <Link href={`/guides/${g.slug}`}>{g.title}</Link>
            <p>{g.description}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
