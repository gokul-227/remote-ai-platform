import Link from "@/components/QuietLink";
import { Ic } from "@/figma/icons";
import { Art, PLACE_CAT, type ArtName } from "@/components/Art";

/**
 * Page header for public pages: breadcrumb, title, one-line description, the page's real
 * figures as a compact meta row, and its related links, on the soft brand gradient with a
 * picture of the place on the right (smaller on phones).
 * `eyebrow` is kept for callers and read only by screen readers as context.
 */
export function PublicDiscoveryHero({ title, eyebrow, description, stats, links = [], breadcrumbs = [], art = "jobs" }: {
  title: string; eyebrow: string; description: string;
  stats: { label: string; value: string | number; icon: string; tone?: string }[];
  links?: { label: string; href: string }[];
  breadcrumbs?: [string, string][];
  art?: ArtName;
}) {
  return (
    <section className="rap-pub-discovery rap-v4-pagehead rap-head-visual" data-cat={PLACE_CAT[art]} aria-label={title}>
      <Art name={art} className="rap-head-art" />
      <div className="rap-head-copy">
      {!!breadcrumbs?.length && (
        <nav aria-label="Breadcrumb" className="rap-pub-discovery-crumbs">
          {breadcrumbs.map(([label, href], i) => (
            <span key={href}>
              {i > 0 && <span aria-hidden="true"> / </span>}
              <Link href={href} aria-current={i === breadcrumbs.length - 1 ? "page" : undefined}>
                {label}
              </Link>
            </span>
          ))}
        </nav>
      )}
      <span className="sr-only">{eyebrow}</span>
      <h1>{title}</h1>
      <p>{description}</p>
      {!!stats.length && (
        <dl className="rap-v4-pagehead-meta">
          {stats.map((s) => (
            <div key={s.label} data-tone={s.tone ?? "blue"}>
              {/* The icon sits inside <dt>: a <dl> group may only hold <dt>/<dd> (axe definition-list). */}
              <dt><Ic n={s.icon} s={16} />{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {!!links.length && (
        <nav aria-label={`${title} links`} className="rap-v4-pagehead-links">
          {links.map((l) => (
            <Link key={l.href} href={l.href}>
              {l.label}
              <Ic n="right" s={16} />
            </Link>
          ))}
        </nav>
      )}
      </div>
    </section>
  );
}
