import type { ReactNode } from "react";

/** A drawing, a few words and the next step, for a project view that has nothing in it yet. */
const ART = {
  backlog: (
    <>
      <rect x="18" y="58" width="84" height="20" rx="7" opacity=".45" />
      <rect x="18" y="34" width="84" height="20" rx="7" opacity=".7" />
      <g className="rap-pj-drop-in">
        <rect x="18" y="10" width="84" height="20" rx="7" />
        <circle cx="30" cy="20" r="4" className="rap-pj-hole" />
        <rect x="40" y="17" width="44" height="6" rx="3" className="rap-pj-hole" />
      </g>
    </>
  ),
  release: (
    <>
      <path d="M20 80h80" stroke="currentColor" strokeWidth="6" strokeLinecap="round" opacity=".4" />
      <g className="rap-pj-lift">
        <path d="M60 6c13 10 17 26 13 46H47C43 32 47 16 60 6Z" />
        <path d="M46 38 34 54l12 2ZM74 38l12 16-12 2Z" opacity=".7" />
        <circle cx="60" cy="30" r="7" className="rap-pj-hole" />
        <path d="M53 57h14l-7 15Z" opacity=".55" />
      </g>
    </>
  ),
  burndown: (
    <>
      <path d="M18 10v66h86" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" opacity=".4" />
      <path
        d="M28 20h18v14h18v16h18v16h16"
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        className="rap-pj-draw"
      />
    </>
  ),
};

export function Nothing({ art, title, children }: { art: keyof typeof ART; title: string; children?: ReactNode }) {
  return (
    <div className="rap-pj-nothing" data-art={art}>
      <svg viewBox="0 0 120 88" fill="currentColor" aria-hidden>
        {ART[art]}
      </svg>
      <b>{title}</b>
      {children}
    </div>
  );
}
