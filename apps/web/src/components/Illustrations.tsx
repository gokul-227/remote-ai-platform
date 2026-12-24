/**
 * Original flat, colourful SVG illustrations for Remote AI Platform.
 * Safe in both Server and Client Components (no hooks, no external assets).
 * Animations are CSS-driven and respect prefers-reduced-motion.
 */

export function HeroWorkIllustration({ variant = "jobs" }: { variant?: "jobs" | "people" | "companies" | "guides" | "salaries" }) {
  const palette =
    variant === "people"
      ? { a: "#e4405f", b: "#8b5cf6", c: "#f7b928" }
      : variant === "companies"
        ? { a: "#00a3a3", b: "#0866ff", c: "#31a24c" }
        : variant === "guides"
          ? { a: "#8b5cf6", b: "#0866ff", c: "#ff7a00" }
          : variant === "salaries"
            ? { a: "#31a24c", b: "#00a3a3", c: "#f7b928" }
            : { a: "#0866ff", b: "#5b4bdb", c: "#00a3a3" };
  const gid = `rap-hero-art-${variant}`;
  return (
    <svg className="rap-hero-spot" viewBox="0 0 220 130" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.a} />
          <stop offset="100%" stopColor={palette.b} />
        </linearGradient>
      </defs>
      <rect x="10" y="14" width="200" height="102" rx="18" fill={`url(#${gid})`} fillOpacity="0.16" />
      <circle cx="176" cy="36" r="22" fill={palette.c} fillOpacity="0.35" />
      <circle cx="42" cy="96" r="26" fill={palette.a} fillOpacity="0.22" />
      <rect x="34" y="34" width="108" height="62" rx="12" fill="#ffffff" />
      <rect x="48" y="48" width="24" height="24" rx="7" fill={palette.a} />
      <rect x="80" y="50" width="48" height="7" rx="3.5" fill={palette.b} fillOpacity="0.7" />
      <rect x="80" y="63" width="36" height="6" rx="3" fill="#cbd5e1" />
      <rect x="48" y="79" width="52" height="6" rx="3" fill={palette.c} />
      <circle cx="164" cy="74" r="24" fill={palette.b} />
      <circle cx="164" cy="68" r="8" fill="#ffffff" />
      <path d="M148 88c3-9 29-9 32 0" fill="#ffffff" />
    </svg>
  );
}

export function EmptyIllustration({
  tone = "blue",
  kind = "general",
}: {
  tone?: "blue" | "green" | "purple" | "orange" | "pink" | "teal";
  kind?: "general" | "jobs" | "people" | "messages" | "events" | "groups" | "files" | "projects";
}) {
  const colors = {
    blue: ["#0866ff", "#8b5cf6", "#f7b928"],
    green: ["#31a24c", "#00a3a3", "#f7b928"],
    purple: ["#8b5cf6", "#e4405f", "#60a5fa"],
    orange: ["#ff7a00", "#f02849", "#f7b928"],
    pink: ["#e4405f", "#8b5cf6", "#00a3a3"],
    teal: ["#00a3a3", "#0866ff", "#31a24c"],
  }[tone];
  const gid = `rap-empty-${tone}-${kind}`;
  return (
    <svg className="rap-empty-svg" viewBox="0 0 120 96" width="120" height="96" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={colors[0]} />
          <stop offset="100%" stopColor={colors[1]} />
        </linearGradient>
      </defs>
      <circle cx="60" cy="50" r="38" fill={`url(#${gid})`} fillOpacity="0.16" />
      <circle cx="96" cy="24" r="6" fill={colors[2]} />
      <circle cx="24" cy="70" r="5" fill={colors[1]} />
      <rect x="28" y="24" width="64" height="50" rx="12" fill="#ffffff" stroke={colors[0]} strokeWidth="2.5" />
      {kind === "messages" ? (
        <>
          <rect x="40" y="38" width="38" height="7" rx="3.5" fill={colors[0]} />
          <rect x="40" y="51" width="26" height="7" rx="3.5" fill={colors[1]} fillOpacity="0.65" />
        </>
      ) : kind === "events" ? (
        <>
          <rect x="28" y="24" width="64" height="16" rx="10" fill={colors[0]} />
          <circle cx="46" cy="54" r="5" fill={colors[2]} />
          <circle cx="62" cy="54" r="5" fill={colors[1]} />
          <circle cx="78" cy="54" r="5" fill={colors[0]} />
        </>
      ) : kind === "people" || kind === "groups" ? (
        <>
          <circle cx="49" cy="43" r="8" fill={colors[0]} />
          <path d="M36 64c0-7 6-11 13-11s13 4 13 11z" fill={colors[0]} fillOpacity="0.7" />
          <circle cx="72" cy="46" r="7" fill={colors[1]} />
          <path d="M62 64c0-6 4-10 10-10s10 4 10 10z" fill={colors[1]} fillOpacity="0.75" />
        </>
      ) : kind === "projects" || kind === "files" ? (
        <>
          <rect x="38" y="35" width="12" height="28" rx="3" fill={colors[0]} />
          <rect x="54" y="35" width="12" height="19" rx="3" fill={colors[2]} />
          <rect x="70" y="35" width="12" height="24" rx="3" fill={colors[1]} />
        </>
      ) : (
        <>
          <rect x="40" y="36" width="18" height="18" rx="5" fill={`url(#${gid})`} />
          <rect x="64" y="38" width="20" height="6" rx="3" fill={colors[0]} fillOpacity="0.7" />
          <rect x="64" y="48" width="14" height="6" rx="3" fill="#cbd5e1" />
          <rect x="40" y="60" width="42" height="6" rx="3" fill={colors[2]} />
        </>
      )}
    </svg>
  );
}
