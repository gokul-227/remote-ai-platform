/**
 * Original flat, colourful SVG illustrations for Remote AI Platform.
 * Safe in both Server and Client Components (no hooks, no external assets).
 * Animations are CSS-driven and respect prefers-reduced-motion.
 */

export function RemoteGlobeIllustration({ className = "rap-home-art" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 380 260"
      role="img"
      aria-label="Professionals collaborating remotely around the world"
    >
      <defs>
        <linearGradient id="rap-il-globe" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4fe3d8" />
          <stop offset="52%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
        <linearGradient id="rap-il-card" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e7f0ff" />
        </linearGradient>
        <linearGradient id="rap-il-shirt-a" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff7a00" />
          <stop offset="100%" stopColor="#f02849" />
        </linearGradient>
        <linearGradient id="rap-il-shirt-b" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#31a24c" />
          <stop offset="100%" stopColor="#00a3a3" />
        </linearGradient>
      </defs>

      {/* Soft orbital rings */}
      <ellipse
        cx="190"
        cy="132"
        rx="145"
        ry="56"
        transform="rotate(-14 190 132)"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.3"
        strokeWidth="2"
        strokeDasharray="6 7"
      />
      <ellipse
        cx="190"
        cy="132"
        rx="132"
        ry="42"
        transform="rotate(18 190 132)"
        fill="none"
        stroke="#a5f3fc"
        strokeOpacity="0.35"
        strokeWidth="2"
      />

      {/* Globe */}
      <g className="rap-il-float">
        <circle cx="190" cy="128" r="88" fill="url(#rap-il-globe)" />
        <path
          d="M128 96q20-28 42-10l12 18-18 16-28-4zm72-36 28 10 12 22-22 12-18-14zm-10 74 22-16 32 8 14 28-24 16-30-8zm-68 8 28 4 14 20-8 28-24-10-16-22z"
          fill="#ffffff"
          fillOpacity="0.72"
        />
        <circle cx="162" cy="108" r="5" fill="#f7b928" />
        <circle cx="218" cy="150" r="5" fill="#f02849" />
        <circle cx="214" cy="84" r="4" fill="#31a24c" />
      </g>

      {/* Floating job card */}
      <g className="rap-il-float-slow">
        <rect x="18" y="34" width="96" height="54" rx="12" fill="url(#rap-il-card)" />
        <rect x="30" y="46" width="22" height="22" rx="7" fill="#0866ff" />
        <rect x="59" y="48" width="44" height="7" rx="3" fill="#172b67" fillOpacity="0.75" />
        <rect x="59" y="60" width="32" height="6" rx="3" fill="#64748b" fillOpacity="0.45" />
        <rect x="30" y="74" width="46" height="6" rx="3" fill="#31a24c" />
      </g>

      {/* Floating chat bubble */}
      <g className="rap-il-float-alt">
        <rect x="268" y="32" width="92" height="48" rx="12" fill="#ffffff" />
        <circle cx="288" cy="56" r="10" fill="#8b5cf6" />
        <rect x="304" y="48" width="42" height="6" rx="3" fill="#172b67" fillOpacity="0.7" />
        <rect x="304" y="59" width="28" height="6" rx="3" fill="#ff7a00" fillOpacity="0.85" />
      </g>

      {/* Accent dots */}
      <circle className="rap-il-pulse" cx="318" cy="112" r="7" fill="#f7b928" />
      <circle className="rap-il-pulse-alt" cx="56" cy="122" r="6" fill="#f02849" />
      <circle className="rap-il-pulse" cx="192" cy="24" r="6" fill="#31a24c" />

      {/* Left remote professional */}
      <g>
        <path d="M52 246v-26c0-20 18-32 42-32s42 12 42 32v26z" fill="url(#rap-il-shirt-a)" />
        <circle cx="94" cy="166" r="21" fill="#8d5524" />
        <path d="M73 163c2-18 14-26 26-24 12 2 18 11 16 24-12-8-28-8-42 0z" fill="#1f2340" />
        <rect x="108" y="210" width="42" height="26" rx="4" fill="#1e293b" />
        <rect x="112" y="214" width="34" height="18" rx="2" fill="#60a5fa" />
      </g>

      {/* Right remote professional */}
      <g>
        <path d="M244 246v-26c0-20 18-32 42-32s42 12 42 32v26z" fill="url(#rap-il-shirt-b)" />
        <circle cx="286" cy="164" r="21" fill="#f1c27d" />
        <path d="M265 162c1-19 13-28 27-26 12 2 17 12 15 26-14-9-28-9-42 0z" fill="#2c2238" />
        <rect x="230" y="208" width="42" height="26" rx="4" fill="#0f172a" />
        <rect x="234" y="212" width="34" height="18" rx="2" fill="#a7f3d0" />
      </g>

      {/* Small connecting pills */}
      <rect x="148" y="220" width="84" height="24" rx="12" fill="#172b67" />
      <circle cx="164" cy="232" r="5" fill="#31a24c" />
      <rect x="175" y="229" width="46" height="6" rx="3" fill="#ffffff" fillOpacity="0.9" />
    </svg>
  );
}

export function StepIllustration({ step }: { step: 1 | 2 | 3 }) {
  if (step === 1) {
    return (
      <svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">
        <rect x="8" y="10" width="40" height="44" rx="8" fill="#ffffff" fillOpacity="0.22" />
        <rect x="15" y="20" width="22" height="5" rx="2.5" fill="#ffffff" />
        <rect x="15" y="30" width="16" height="5" rx="2.5" fill="#a5f3fc" />
        <circle cx="40" cy="40" r="12" fill="#f7b928" />
        <circle cx="40" cy="40" r="7" fill="#173b87" />
        <path d="M49 49l7 7" stroke="#f7b928" strokeWidth="5" strokeLinecap="round" />
      </svg>
    );
  }
  if (step === 2) {
    return (
      <svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">
        <circle cx="22" cy="24" r="9" fill="#f7b928" />
        <path d="M8 50c0-9 6-15 14-15s14 6 14 15z" fill="#31a24c" />
        <circle cx="43" cy="22" r="8" fill="#ff9f68" />
        <path d="M32 50c0-8 5-13 11-13s11 5 11 13z" fill="#00a3a3" />
        <circle cx="32" cy="14" r="4" fill="#f02849" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">
      <rect x="6" y="10" width="52" height="44" rx="9" fill="#ffffff" fillOpacity="0.22" />
      <rect x="12" y="18" width="12" height="28" rx="4" fill="#60a5fa" />
      <rect x="26" y="18" width="12" height="20" rx="4" fill="#f7b928" />
      <rect x="40" y="18" width="12" height="24" rx="4" fill="#31a24c" />
      <circle cx="32" cy="46" r="4" fill="#f02849" />
    </svg>
  );
}

const GUIDE_THEMES = [
  { a: "#0866ff", b: "#8b5cf6", accent: "#f7b928" },
  { a: "#00a3a3", b: "#31a24c", accent: "#a5f3fc" },
  { a: "#ff7a00", b: "#f02849", accent: "#fef08a" },
  { a: "#4f46e5", b: "#0866ff", accent: "#34d399" },
];

export function GuideCoverArt({ variant = 0 }: { variant?: number }) {
  const t = GUIDE_THEMES[variant % GUIDE_THEMES.length];
  const gid = `rap-guide-grad-${variant % GUIDE_THEMES.length}`;
  return (
    <svg className="rap-guide-cover" viewBox="0 0 320 112" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={t.a} />
          <stop offset="100%" stopColor={t.b} />
        </linearGradient>
      </defs>
      <rect width="320" height="112" fill={`url(#${gid})`} />
      <circle cx="272" cy="24" r="46" fill="#ffffff" fillOpacity="0.14" />
      <circle cx="44" cy="108" r="54" fill="#ffffff" fillOpacity="0.1" />
      {variant % 3 === 0 ? (
        <g>
          <rect x="26" y="24" width="126" height="66" rx="10" fill="#ffffff" fillOpacity="0.92" />
          <rect x="38" y="38" width="44" height="7" rx="3" fill={t.a} />
          <rect x="38" y="51" width="90" height="6" rx="3" fill="#cbd5e1" />
          <rect x="38" y="63" width="68" height="6" rx="3" fill="#cbd5e1" />
          <circle cx="222" cy="58" r="24" fill={t.accent} />
          <circle cx="222" cy="58" r="14" fill="#ffffff" />
          <path d="M238 74l16 16" stroke={t.accent} strokeWidth="7" strokeLinecap="round" />
        </g>
      ) : variant % 3 === 1 ? (
        <g>
          <rect x="26" y="56" width="22" height="34" rx="5" fill="#ffffff" fillOpacity="0.9" />
          <rect x="58" y="42" width="22" height="48" rx="5" fill={t.accent} />
          <rect x="90" y="28" width="22" height="62" rx="5" fill="#ffffff" fillOpacity="0.95" />
          <path
            d="M36 46l34-16 32-12 42 12"
            fill="none"
            stroke="#ffffff"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="226" cy="56" r="28" fill="#ffffff" fillOpacity="0.2" />
          <rect x="196" y="46" width="60" height="20" rx="10" fill="#ffffff" fillOpacity="0.9" />
          <rect x="208" y="53" width="36" height="6" rx="3" fill={t.b} />
        </g>
      ) : (
        <g>
          <circle cx="96" cy="56" r="34" fill="#ffffff" fillOpacity="0.22" />
          <circle cx="96" cy="56" r="22" fill="#ffffff" fillOpacity="0.92" />
          <path d="M84 56h24M96 44v24" stroke={t.a} strokeWidth="3" strokeLinecap="round" />
          <rect x="158" y="28" width="128" height="24" rx="12" fill="#ffffff" fillOpacity="0.9" />
          <rect x="172" y="37" width="70" height="6" rx="3" fill={t.a} />
          <rect x="180" y="62" width="106" height="24" rx="12" fill={t.accent} />
          <rect x="194" y="71" width="60" height="6" rx="3" fill="#1f2937" fillOpacity="0.65" />
        </g>
      )}
    </svg>
  );
}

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
