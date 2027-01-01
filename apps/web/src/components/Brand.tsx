/**
 * The owner's logo (tools/brand/generate.mjs cuts the light and dark versions out of the owner's file).
 * Both versions are in the page; CSS shows the light one in the light theme and the dark one in the dark
 * theme (`.rap-logo-light` / `.rap-logo-dark`), so a theme switch never waits for a download.
 */
const FILES = [40, 80, 192, 512] as const;
const src = (theme: "light" | "dark", px: number) => `/brand/logo-${theme}-${px}.webp`;
const pick = (px: number) => FILES.find((f) => f >= px) ?? 512;

export function Brand({ s = 40, decorative = false }: { s?: number; decorative?: boolean }) {
  const one = pick(s);
  const two = pick(s * 2);
  const alt = decorative ? "" : "Remote AI Platform";
  return (
    <span className="rap-logo" style={{ width: s, height: s }}>
      {(["light", "dark"] as const).map((t) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={t}
          className={`rap-logo-${t}`}
          src={src(t, one)}
          srcSet={`${src(t, one)} 1x, ${src(t, two)} 2x`}
          width={s}
          height={s}
          alt={t === "light" ? alt : ""}
          aria-hidden={t === "dark" ? true : undefined}
          decoding="async"
        />
      ))}
    </span>
  );
}

/**
 * Logo with the product name as real text (blue, like the sign-in page). `primary` adds the tagline.
 * `h` is the logo height in px.
 */
export function Logo({
  variant = "compact",
  h = 40,
  decorative = false,
}: {
  variant?: "primary" | "compact";
  h?: number;
  decorative?: boolean;
}) {
  return (
    <span className={`rap-logo-lockup rap-logo-lockup-${variant}`} aria-hidden={decorative ? true : undefined}>
      <Brand s={h} decorative />
      <span className="rap-logo-text">
        <span className="rap-logo-name">Remote AI Platform</span>
        {variant === "primary" && <span className="rap-logo-tag">Connect. Find work. Get work done.</span>}
      </span>
    </span>
  );
}
