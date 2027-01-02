import Link from "@/components/QuietLink";
import { catFor } from "@/components/Art";
import { Ic } from "@/figma/icons";
import { countLabel } from "@/lib/landing";

export type HubTile = { href: string; label: string; /** Full link name for search engines and screen readers. */ name: string; total: number; capped?: boolean };

const SHOWN = 12;

/** Roles or places as coloured tiles with their live number, busiest first; the rest opens in place. Nothing when empty. */
export function HubTiles({ title, icon, items, more, all }: { title: string; icon: string; items: HubTile[]; more?: string; all?: { href: string; label: string } }) {
  if (!items.length) return null;
  const sorted = [...items].sort((a, b) => b.total - a.total);
  const tiles = (list: HubTile[]) => (
    <ul className="rap-hub-tiles">
      {list.map((t) => (
        <li key={t.href}>
          <Link href={t.href} data-cat={catFor(t.label)} aria-label={t.total ? `${t.name} (${countLabel(t.total, t.capped)})` : t.name}>
            <Ic n={icon} s={22} />
            <strong>{t.label}</strong>
            {!!t.total && <span>{countLabel(t.total, t.capped)} jobs</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
  const first = more ? sorted.slice(0, SHOWN) : sorted;
  const rest = sorted.slice(first.length);
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {tiles(first)}
      {rest.length > 0 && (
        <details className="rap-hub-more">
          <summary>{more}</summary>
          {tiles(rest)}
        </details>
      )}
      {all && (
        <p className="mt-3 text-sm">
          <Link href={all.href} className="font-semibold text-brand underline">
            {all.label}
          </Link>
        </p>
      )}
    </section>
  );
}
