"use client";

/**
 * Original inline SVG illustrations and colourful monogram tiles for the operations console.
 * All animations are CSS-driven and disabled under prefers-reduced-motion.
 */

/** Empty-state picture. Colours come from the theme (energy.css) through data-variant. */
export function EmptyStateArt({ variant = "inbox" }: { variant?: string }) {
  const known = ["search", "check", "flag", "list", "layers", "shield", "inbox"];
  const v = known.includes(variant) ? variant : "inbox";
  return (
    <svg className="empty-art" data-variant={v} viewBox="0 0 180 112" fill="none" aria-hidden="true">
      <circle className="ea-bg" cx="90" cy="56" r="44" />
      <circle className="ea-spark art-float-fast" cx="38" cy="30" r="8" opacity="0.9" />
      <circle className="ea-accent art-float-slow" cx="144" cy="34" r="6" opacity="0.9" />
      <rect className="ea-main" x="44" y="34" width="92" height="54" rx="10" />
      <rect className="ea-paper" x="52" y="42" width="76" height="38" rx="6" />
      {v === "check" ? (
        <path className="ea-main-stroke" d="M74 62l10 10 22-22" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      ) : v === "search" ? (
        <>
          <circle className="ea-main-stroke" cx="84" cy="58" r="10" strokeWidth="4" />
          <path className="ea-accent-stroke" d="M92 66l9 9" strokeWidth="4" strokeLinecap="round" />
        </>
      ) : v === "flag" ? (
        <>
          <path className="ea-main-stroke" d="M78 74V48" strokeWidth="4" strokeLinecap="round" />
          <path className="ea-accent" d="M80 48h22l-5 7 5 7H80z" />
        </>
      ) : v === "shield" ? (
        <>
          <path className="ea-main" d="M90 46l13 5v9c0 7-5.5 12.5-13 15-7.5-2.5-13-8-13-15v-9l13-5z" />
          <path d="M84 60l4 4 8-8" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : v === "layers" ? (
        <>
          <path className="ea-main" d="M90 48l18 8-18 8-18-8z" />
          <path className="ea-accent-stroke" d="M72 64l18 8 18-8" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <path
            className="ea-accent-stroke"
            d="M62 67l11-11 10 8 13-14 14 15"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle className="ea-spark" cx="96" cy="50" r="3.5" />
        </>
      )}
      <path className="ea-accent-stroke" d="M36 96h108" strokeWidth="5" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

/** Which drawing a page head shows: one per console area. */
export type HeadScene =
  | "chart"
  | "growth"
  | "people"
  | "shield"
  | "briefcase"
  | "board"
  | "coins"
  | "chat"
  | "robot"
  | "switches"
  | "scroll";

/** The drawing inside the floating window, one per area. Coordinates sit in the 18..122 x 18..76 window. */
function SceneBody({ scene }: { scene: HeadScene }) {
  switch (scene) {
    case "growth":
      return (
        <>
          <rect className="pha-bar-1" x="30" y="60" width="10" height="10" rx="2" />
          <rect className="pha-bar-2" x="46" y="54" width="10" height="16" rx="2" />
          <rect className="pha-bar-3" x="62" y="46" width="10" height="24" rx="2" />
          <rect className="pha-bar-1" x="78" y="38" width="10" height="32" rx="2" />
          <path className="pha-stroke" d="M30 52 L50 44 L66 38 L96 28" />
          <path className="pha-stroke" d="M88 27 L97 27.5 L94 36" />
        </>
      );
    case "people":
      return (
        <>
          <circle className="pha-bar-2" cx="44" cy="44" r="8" />
          <path className="pha-bar-2" d="M30 70 a14 12 0 0 1 28 0 Z" />
          <circle className="pha-bar-1" cx="70" cy="40" r="9" />
          <path className="pha-bar-1" d="M54 70 a16 14 0 0 1 32 0 Z" />
          <circle className="pha-bar-3" cx="96" cy="46" r="7" />
          <path className="pha-bar-3" d="M84 70 a12 11 0 0 1 24 0 Z" />
        </>
      );
    case "shield":
      return (
        <>
          <path className="pha-bar-1" d="M52 36 L70 30 L88 36 V50 C88 61 80 67 70 71 C60 67 52 61 52 50 Z" />
          <path className="pha-tick" d="M62 50 L68 56 L79 44" />
          <rect className="pha-line" x="96" y="34" width="3" height="36" rx="1.5" />
          <path className="pha-bar-3" d="M99 35 H113 L109 41 L113 47 H99 Z" />
        </>
      );
    case "briefcase":
      return (
        <>
          <path className="pha-stroke" d="M60 42 V37 a4 4 0 0 1 4 -4 H76 a4 4 0 0 1 4 4 V42" />
          <rect className="pha-bar-1" x="44" y="42" width="52" height="28" rx="5" />
          <rect className="pha-bar-3" x="44" y="52" width="52" height="4" />
          <rect className="pha-window" x="66" y="50" width="8" height="8" rx="2" />
        </>
      );
    case "board":
      return (
        <>
          <rect className="pha-line" x="28" y="36" width="26" height="34" rx="3" />
          <rect className="pha-line" x="58" y="36" width="26" height="34" rx="3" />
          <rect className="pha-line" x="88" y="36" width="26" height="34" rx="3" />
          <rect className="pha-bar-1" x="31" y="40" width="20" height="8" rx="2" />
          <rect className="pha-bar-2" x="31" y="51" width="20" height="8" rx="2" />
          <rect className="pha-bar-3" x="61" y="40" width="20" height="8" rx="2" />
          <rect className="pha-bar-1" x="91" y="40" width="20" height="8" rx="2" />
        </>
      );
    case "coins":
      return (
        <>
          <ellipse className="pha-bar-3" cx="52" cy="64" rx="14" ry="5" />
          <rect className="pha-bar-3" x="38" y="56" width="28" height="8" />
          <ellipse className="pha-coin-top" cx="52" cy="56" rx="14" ry="5" />
          <ellipse className="pha-bar-1" cx="80" cy="66" rx="14" ry="5" />
          <rect className="pha-bar-1" x="66" y="48" width="28" height="18" />
          <ellipse className="pha-coin-top" cx="80" cy="48" rx="14" ry="5" />
          <circle className="pha-bar-2" cx="104" cy="40" r="8" />
        </>
      );
    case "chat":
      return (
        <>
          <path className="pha-bar-1" d="M28 36 H78 a5 5 0 0 1 5 5 V54 a5 5 0 0 1 -5 5 H44 L36 66 V59 H28 a5 5 0 0 1 -5 -5 V41 a5 5 0 0 1 5 -5 Z" />
          <rect className="pha-window" x="32" y="43" width="34" height="4" rx="2" />
          <rect className="pha-window" x="32" y="50" width="22" height="4" rx="2" />
          <path className="pha-bar-3" d="M72 50 H112 a4 4 0 0 1 4 4 V64 a4 4 0 0 1 -4 4 H108 V74 L101 68 H72 a4 4 0 0 1 -4 -4 V54 a4 4 0 0 1 4 -4 Z" />
        </>
      );
    case "robot":
      return (
        <>
          <rect className="pha-line" x="68.5" y="30" width="3" height="8" rx="1.5" />
          <circle className="pha-bar-3" cx="70" cy="30" r="3.5" />
          <rect className="pha-bar-1" x="48" y="38" width="44" height="32" rx="9" />
          <circle className="pha-window" cx="61" cy="52" r="5" />
          <circle className="pha-window" cx="79" cy="52" r="5" />
          <rect className="pha-window" x="62" y="62" width="16" height="3" rx="1.5" />
          <rect className="pha-bar-2" x="42" y="48" width="6" height="12" rx="3" />
          <rect className="pha-bar-2" x="92" y="48" width="6" height="12" rx="3" />
        </>
      );
    case "switches":
      return (
        <>
          <rect className="pha-bar-1" x="32" y="36" width="30" height="14" rx="7" />
          <circle className="pha-window" cx="55" cy="43" r="5" />
          <rect className="pha-line" x="70" y="40" width="40" height="5" rx="2.5" />
          <rect className="pha-line" x="32" y="56" width="30" height="14" rx="7" />
          <circle className="pha-window" cx="39" cy="63" r="5" />
          <rect className="pha-line" x="70" y="60" width="28" height="5" rx="2.5" />
        </>
      );
    case "scroll":
      return (
        <>
          <rect className="pha-bar-3" x="40" y="32" width="58" height="8" rx="4" />
          <rect className="pha-coin-top" x="44" y="38" width="50" height="30" />
          <rect className="pha-bar-3" x="40" y="66" width="58" height="8" rx="4" />
          <rect className="pha-bar-1" x="50" y="44" width="32" height="3.5" rx="1.75" />
          <rect className="pha-bar-1" x="50" y="51" width="38" height="3.5" rx="1.75" />
          <rect className="pha-bar-2" x="50" y="58" width="24" height="3.5" rx="1.75" />
        </>
      );
    default:
      return (
        <>
          <rect className="pha-line" x="28" y="38" width="40" height="4" rx="2" />
          <rect className="pha-line" x="28" y="46" width="28" height="4" rx="2" />
          <rect className="pha-bar-1" x="32" y="58" width="9" height="12" rx="2" />
          <rect className="pha-bar-2" x="45" y="54" width="9" height="16" rx="2" />
          <rect className="pha-bar-3" x="58" y="50" width="9" height="20" rx="2" />
          <rect className="pha-bar-1" x="71" y="56" width="9" height="14" rx="2" />
        </>
      );
  }
}

/**
 * Picture on the right of every page head: a floating window in the section's colour holding that area's
 * own drawing (people, shield and flag, briefcase, chat bubbles, coins, robot, switches, scroll...), with the
 * screen's icon on a floating tile. Decoration only; hidden on phones.
 */
export function PageHeadArt({ children, scene = "chart" }: { children?: React.ReactNode; scene?: HeadScene }) {
  return (
    <span className="page-head-art" aria-hidden="true" data-scene={scene}>
      <svg viewBox="0 0 184 84" fill="none">
        <circle className="pha-blob-a" cx="146" cy="42" r="34" />
        <circle className="pha-blob-b" cx="104" cy="74" r="20" />
        <circle className="pha-blob-c" cx="44" cy="22" r="16" />
        <g className="art-float-slow">
          <rect className="pha-window" x="18" y="18" width="104" height="58" rx="8" />
          <rect className="pha-window-bar" x="18" y="18" width="104" height="12" rx="6" />
          <circle className="pha-dot" cx="27" cy="24" r="2.5" />
          <circle className="pha-spark" cx="35" cy="24" r="2.5" />
          <SceneBody scene={scene} />
        </g>
        <circle className="pha-spark art-float-fast" cx="12" cy="66" r="4" />
      </svg>
      <span className="pha-badge art-float">{children}</span>
    </span>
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
