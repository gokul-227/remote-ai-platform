"use client";

/**
 * Original inline SVG illustrations and colourful monogram tiles for the operations console.
 * All animations are CSS-driven and disabled under prefers-reduced-motion.
 */

export function DashboardHeroArt() {
  return (
    <svg className="hero-art" viewBox="0 0 280 148" fill="none" role="img" aria-label="Operations overview illustration">
      <defs>
        <linearGradient id="rap-hero-glow" x1="0" y1="0" x2="280" y2="148" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id="rap-chart-area" x1="0" y1="48" x2="0" y2="108" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0866ff" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#0866ff" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {/* Soft backdrop orb */}
      <circle cx="152" cy="76" r="64" fill="url(#rap-hero-glow)" />

      {/* Decorative floating shapes */}
      <g className="art-float-slow">
        <circle cx="28" cy="108" r="11" fill="#ffb02e" />
        <circle cx="28" cy="108" r="5" fill="#fff3d1" />
      </g>
      <g className="art-float-fast">
        <circle cx="248" cy="30" r="9" fill="#ff5c77" />
        <rect x="234" y="106" width="22" height="22" rx="7" transform="rotate(14 234 106)" fill="#00c4b4" />
        <circle cx="40" cy="32" r="6" fill="#7be495" />
      </g>

      {/* Main dashboard window */}
      <g className="art-float">
        <rect x="48" y="20" width="184" height="110" rx="12" fill="#ffffff" />
        <rect x="48" y="20" width="184" height="22" rx="12" fill="#eef4ff" />
        <rect x="48" y="32" width="184" height="10" fill="#eef4ff" />
        <circle cx="62" cy="31" r="3.5" fill="#f02849" />
        <circle cx="74" cy="31" r="3.5" fill="#f7b928" />
        <circle cx="86" cy="31" r="3.5" fill="#31a24c" />
        <rect x="102" y="27" width="76" height="8" rx="4" fill="#d5e4ff" />

        {/* Live pulsing dot */}
        <circle cx="212" cy="31" r="4" fill="#31a24c" className="art-pulse" />
        <circle cx="212" cy="31" r="7" fill="#31a24c" opacity="0.24" className="art-pulse-ring" />

        {/* Left chart card */}
        <rect x="60" y="50" width="96" height="68" rx="8" fill="#f5f8ff" />
        <rect x="68" y="58" width="44" height="6" rx="3" fill="#c7d8ff" />
        <path
          d="M68 104 L82 92 L95 97 L110 78 L126 84 L144 64 L144 108 L68 108 Z"
          fill="url(#rap-chart-area)"
        />
        <path
          d="M68 104 L82 92 L95 97 L110 78 L126 84 L144 64"
          stroke="#0866ff"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="110" cy="78" r="3.5" fill="#8b5cf6" stroke="#fff" strokeWidth="1.5" />
        <circle cx="144" cy="64" r="4" fill="#31a24c" stroke="#fff" strokeWidth="1.5" />

        {/* Right mini status cards */}
        <rect x="164" y="50" width="56" height="20" rx="6" fill="#e6f7ec" />
        <circle cx="175" cy="60" r="5" fill="#31a24c" />
        <rect x="184" y="57" width="28" height="6" rx="3" fill="#9edcb2" />

        <rect x="164" y="75" width="56" height="20" rx="6" fill="#f2edff" />
        <circle cx="175" cy="85" r="5" fill="#8b5cf6" />
        <rect x="184" y="82" width="24" height="6" rx="3" fill="#c9b8ff" />

        <rect x="164" y="100" width="56" height="18" rx="6" fill="#fff2df" />
        <circle cx="175" cy="109" r="5" fill="#ff7a00" />
        <rect x="184" y="106" width="20" height="6" rx="3" fill="#ffd09b" />
      </g>

      {/* Overlapping check badge */}
      <g className="art-float-slow">
        <rect x="206" y="72" width="38" height="38" rx="19" fill="#31a24c" stroke="#ffffff" strokeWidth="3" />
        <path d="M217 91l5.5 5.5 10.5-11" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* Overlapping bar-spark badge */}
      <g className="art-float-fast">
        <rect x="24" y="54" width="40" height="32" rx="9" fill="#8b5cf6" stroke="#ffffff" strokeWidth="3" />
        <rect x="33" y="69" width="5" height="9" rx="2" fill="#ffffff" />
        <rect x="41" y="63" width="5" height="15" rx="2" fill="#ffe17a" />
        <rect x="49" y="66" width="5" height="12" rx="2" fill="#7be495" />
      </g>
    </svg>
  );
}

export function EmptyStateArt({ variant = "inbox" }: { variant?: string }) {
  const palette: Record<string, { bg: string; main: string; accent: string; spark: string }> = {
    search: { bg: "#e8f2ff", main: "#0866ff", accent: "#8b5cf6", spark: "#ff7a00" },
    check: { bg: "#e5f6eb", main: "#31a24c", accent: "#00a3a3", spark: "#f7b928" },
    flag: { bg: "#ffedf0", main: "#f02849", accent: "#ff7a00", spark: "#8b5cf6" },
    list: { bg: "#fff4e0", main: "#e07b00", accent: "#0866ff", spark: "#31a24c" },
    layers: { bg: "#e4f6f6", main: "#00a3a3", accent: "#0866ff", spark: "#8b5cf6" },
    shield: { bg: "#f1ebff", main: "#8b5cf6", accent: "#0866ff", spark: "#31a24c" },
    inbox: { bg: "#e9e3ff", main: "#0866ff", accent: "#31a24c", spark: "#ff7a00" },
  };
  const c = palette[variant] ?? palette.inbox;
  return (
    <svg className="empty-art" viewBox="0 0 180 112" fill="none" aria-hidden="true">
      <circle cx="90" cy="56" r="44" fill={c.bg} />
      <circle cx="38" cy="30" r="8" fill={c.spark} opacity="0.9" className="art-float-fast" />
      <circle cx="144" cy="34" r="6" fill={c.accent} opacity="0.9" className="art-float-slow" />
      <rect x="44" y="34" width="92" height="54" rx="10" fill={c.main} />
      <rect x="52" y="42" width="76" height="38" rx="6" fill="#ffffff" />
      {variant === "check" ? (
        <path
          d="M74 62l10 10 22-22"
          stroke={c.main}
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : variant === "search" ? (
        <>
          <circle cx="84" cy="58" r="10" stroke={c.main} strokeWidth="4" />
          <path d="M92 66l9 9" stroke={c.accent} strokeWidth="4" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path
            d="M62 67l11-11 10 8 13-14 14 15"
            stroke={c.accent}
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="96" cy="50" r="3.5" fill={c.spark} />
        </>
      )}
      <path d="M36 96h108" stroke={c.accent} strokeWidth="5" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

export function SignInArt() {
  return (
    <svg className="signin-art" viewBox="0 0 320 220" fill="none" role="img" aria-label="Operations console illustration">
      <circle cx="160" cy="112" r="88" fill="#ffffff" fillOpacity="0.14" />
      <circle cx="52" cy="60" r="14" fill="#ffb02e" className="art-float-slow" />
      <circle cx="272" cy="68" r="10" fill="#ff5c77" className="art-float-fast" />
      <rect x="242" y="152" width="28" height="28" rx="8" transform="rotate(15 242 152)" fill="#00c4b4" className="art-float-slow" />

      <g className="art-float">
        <rect x="64" y="42" width="192" height="132" rx="14" fill="#ffffff" />
        <rect x="64" y="42" width="192" height="28" rx="14" fill="#eef4ff" />
        <rect x="64" y="56" width="192" height="14" fill="#eef4ff" />
        <circle cx="82" cy="56" r="4.5" fill="#f02849" />
        <circle cx="96" cy="56" r="4.5" fill="#f7b928" />
        <circle cx="110" cy="56" r="4.5" fill="#31a24c" />

        {/* Mini KPI tiles */}
        <rect x="80" y="82" width="48" height="32" rx="7" fill="#ebf5ff" />
        <rect x="87" y="90" width="22" height="5" rx="2.5" fill="#8dbbff" />
        <rect x="87" y="100" width="32" height="7" rx="3.5" fill="#0866ff" />

        <rect x="136" y="82" width="48" height="32" rx="7" fill="#e6f7ec" />
        <rect x="143" y="90" width="22" height="5" rx="2.5" fill="#86d59d" />
        <rect x="143" y="100" width="28" height="7" rx="3.5" fill="#31a24c" />

        <rect x="192" y="82" width="48" height="32" rx="7" fill="#f3eeff" />
        <rect x="199" y="90" width="22" height="5" rx="2.5" fill="#c7b2ff" />
        <rect x="199" y="100" width="30" height="7" rx="3.5" fill="#8b5cf6" />

        {/* Activity bars */}
        <rect x="80" y="126" width="160" height="34" rx="8" fill="#f6f8fb" />
        <rect x="92" y="142" width="14" height="12" rx="3" fill="#0866ff" />
        <rect x="114" y="136" width="14" height="18" rx="3" fill="#31a24c" />
        <rect x="136" y="140" width="14" height="14" rx="3" fill="#8b5cf6" />
        <rect x="158" y="132" width="14" height="22" rx="3" fill="#00a3a3" />
        <rect x="180" y="138" width="14" height="16" rx="3" fill="#ff7a00" />
        <rect x="202" y="134" width="14" height="20" rx="3" fill="#e4405f" />
      </g>

      {/* Shield pill */}
      <g className="art-float-fast">
        <circle cx="62" cy="144" r="24" fill="#31a24c" stroke="#ffffff" strokeWidth="4" />
        <path
          d="M62 132l10 4v7c0 6.5-4.3 11.4-10 13-5.7-1.6-10-6.5-10-13v-7l10-4z"
          fill="#ffffff"
        />
        <path d="M58 143l3 3 6-6" stroke="#31a24c" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function RailShieldArt() {
  return (
    <svg className="rail-art" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="32" r="28" fill="#ffffff" fillOpacity="0.2" />
      <path
        d="M32 13l15 6v12c0 9.5-6.2 17-15 20-8.8-3-15-10.5-15-20V19l15-6z"
        fill="#ffffff"
      />
      <path d="M25.5 32l4.5 4.5 9-9.5" stroke="#1b8a42" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="50" cy="15" r="4" fill="#ffde59" />
    </svg>
  );
}

const MONOGRAM_GRADIENTS = [
  "linear-gradient(135deg, #0866ff, #4f94ff)",
  "linear-gradient(135deg, #31a24c, #00a3a3)",
  "linear-gradient(135deg, #8b5cf6, #5b4bdb)",
  "linear-gradient(135deg, #f02849, #ff7a00)",
  "linear-gradient(135deg, #00a3a3, #0866ff)",
  "linear-gradient(135deg, #e4405f, #8b5cf6)",
];

/** Deterministic colourful gradient monogram tile for organisations, services, sources, and tools. */
export function Monogram({ name, size = 34 }: { name: string; size?: number }) {
  const clean = (name || "?").trim();
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  const bg = MONOGRAM_GRADIENTS[hash % MONOGRAM_GRADIENTS.length];
  const letter = clean.charAt(0).toUpperCase();
  return (
    <span
      className="monogram"
      style={{ background: bg, width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.44)) }}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
