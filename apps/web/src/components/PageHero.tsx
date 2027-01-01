/**
 * The visual page head used on public and member pages: a soft brand-tint gradient with a faint
 * glow and an illustration on the right (reduced on phones), or, with `strong`, the full hero
 * gradient with white text (home pages). Server-safe: no hooks.
 */
import type { ReactNode } from "react";
import { Art, PLACE_CAT, type ArtName, type Cat } from "./Art";

export function PageHero({
  title,
  sub,
  eyebrow,
  art,
  cat,
  actions,
  children,
  strong,
  id,
  className,
}: {
  title: ReactNode;
  sub?: ReactNode;
  eyebrow?: ReactNode;
  art?: ArtName;
  cat?: Cat;
  actions?: ReactNode;
  children?: ReactNode;
  strong?: boolean;
  id?: string;
  className?: string;
}) {
  const tone = cat ?? (art ? PLACE_CAT[art] : undefined) ?? "blue";
  return (
    <section
      className={["rap-hero", strong ? "rap-hero-strong" : "rap-hero-soft", className].filter(Boolean).join(" ")}
      data-cat={tone}
      aria-labelledby={id}
    >
      <div className="rap-hero-copy">
        {eyebrow ? <p className="rap-hero-eyebrow">{eyebrow}</p> : null}
        <h1 id={id}>{title}</h1>
        {sub ? <p className="rap-hero-sub">{sub}</p> : null}
        {children}
        {actions ? <div className="rap-hero-actions">{actions}</div> : null}
      </div>
      {art ? <Art name={art} className="rap-hero-art" /> : null}
    </section>
  );
}

/** A coloured chip for a category: every category keeps the same colour everywhere. */
export function CatChip({ cat, children }: { cat: Cat; children: ReactNode }) {
  return (
    <span className="rap-cat-chip" data-cat={cat}>
      {children}
    </span>
  );
}
