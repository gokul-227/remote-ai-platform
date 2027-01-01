/** The owner's logo: light version in the light theme, dark version in the dark theme (CSS `.brand-logo`). */
export function BrandLogo({ s = 40, alt = "" }: { s?: number; alt?: string }) {
  const one = s <= 40 ? 40 : 80;
  return (
    <span className="brand-logo" style={{ width: s, height: s }}>
      {(["light", "dark"] as const).map((t) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={t}
          className={`brand-logo-${t}`}
          src={`/brand/logo-${t}-${one}.webp`}
          srcSet={`/brand/logo-${t}-${one}.webp 1x, /brand/logo-${t}-80.webp 2x`}
          width={s}
          height={s}
          alt={t === "light" ? alt : ""}
          aria-hidden={t === "dark" ? true : undefined}
        />
      ))}
    </span>
  );
}
