/**
 * Original illustrations for Remote AI Platform, drawn in one style: soft colour fields from the
 * brand palette behind floating product cards (a job card, a match ring, a chat, a board). They show
 * what the product does, never people. Colours come from the theme tokens (--rap-*), so the same
 * picture is tuned for light and dark. No hooks and no external files: safe in Server Components,
 * no extra request and no layout shift. Always decorative (aria-hidden).
 */
import { Children, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from "react";

export type ArtName =
  | "home" | "jobs" | "people" | "companies" | "groups" | "events" | "work" | "projects" | "files"
  | "docs" | "inbox" | "assistant" | "tools" | "guides" | "salary" | "account" | "help" | "search"
  | "alerts" | "hiring" | "network" | "notifications" | "empty" | "auth" | "lost" | "pricing" | "trust"
  | "payments" | "deliveries" | "reviews" | "diary" | "offers" | "pools" | "invites";

/** The six category colours. Each place of the product keeps the same one everywhere. */
export const CATS = ["blue", "violet", "emerald", "amber", "rose", "cyan"] as const;
export type Cat = (typeof CATS)[number];

/** Category colour for a name (a company, a person, a group without a picture): stable per name. */
export function catFor(name: string | null | undefined): Cat {
  let h = 0;
  for (const ch of (name || "").trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CATS[h % CATS.length];
}

/** The colour each place of the product always uses. */
export const PLACE_CAT: Record<string, Cat> = {
  jobs: "blue", work: "amber", people: "violet", network: "violet", companies: "emerald",
  groups: "rose", events: "rose", inbox: "cyan", notifications: "cyan", projects: "amber",
  files: "cyan", docs: "blue", assistant: "violet", tools: "emerald", guides: "violet",
  salary: "emerald", account: "blue", help: "cyan", search: "blue", alerts: "amber",
  hiring: "emerald", home: "blue", pricing: "blue", trust: "emerald",
  payments: "emerald", deliveries: "amber", reviews: "amber", diary: "cyan", offers: "violet",
  pools: "violet", invites: "rose",
};

const v = (name: string): CSSProperties => ({ fill: `var(--rap-${name})` });
const S = v("surface");
const LINE = v("surface-3");

function Card({ x, y, w, h, r = 12, children }: { x: number; y: number; w: number; h: number; r?: number; children?: ReactNode }) {
  return (
    <g>
      <rect x={x + 1} y={y + 4} width={w} height={h} rx={r} style={{ fill: "#0b1b3a", opacity: 0.1 }} />
      <rect x={x} y={y} width={w} height={h} rx={r} style={S} />
      {children}
    </g>
  );
}
const Bar = ({ x, y, w, h = 7, c }: { x: number; y: number; w: number; h?: number; c?: string }) => (
  <rect x={x} y={y} width={w} height={h} rx={h / 2} style={c ? { fill: `var(--rap-cat-${c}-fg)`, opacity: 0.85 } : LINE} />
);
const Dot = ({ x, y, r, c, o = 1 }: { x: number; y: number; r: number; c: string; o?: number }) => (
  <circle cx={x} cy={y} r={r} style={{ fill: c.startsWith("#") ? c : `var(--rap-${c})`, opacity: o }} />
);
const Tile = ({ x, y, s = 26, c }: { x: number; y: number; s?: number; c: Cat }) => (
  <g>
    <rect x={x} y={y} width={s} height={s} rx={s * 0.3} style={{ fill: `var(--rap-cat-${c}-soft)` }} />
    <rect x={x + s * 0.28} y={y + s * 0.28} width={s * 0.44} height={s * 0.44} rx={s * 0.12} style={{ fill: `var(--rap-cat-${c}-fg)` }} />
  </g>
);
function Ring({ x, y, r, pct, c = "emerald" }: { x: number; y: number; r: number; pct: number; c?: Cat }) {
  const len = 2 * Math.PI * r;
  return (
    <g transform={`rotate(-90 ${x} ${y})`}>
      <circle cx={x} cy={y} r={r} style={{ fill: "none", stroke: "var(--rap-surface-3)", strokeWidth: r * 0.28 }} />
      <circle cx={x} cy={y} r={r} strokeDasharray={`${(len * pct) / 100} ${len}`} strokeLinecap="round"
        style={{ fill: "none", stroke: `var(--rap-cat-${c}-fg)`, strokeWidth: r * 0.28 }} />
    </g>
  );
}
const Check = ({ x, y, r = 10, c = "emerald" }: { x: number; y: number; r?: number; c?: Cat }) => (
  <g>
    <circle cx={x} cy={y} r={r} style={{ fill: `var(--rap-cat-${c}-fg)` }} />
    <path d={`M${x - r * 0.45} ${y}l${r * 0.32} ${r * 0.34} ${r * 0.6}-${r * 0.66}`} style={{ fill: "none", stroke: "var(--rap-surface)", strokeWidth: r * 0.26, strokeLinecap: "round", strokeLinejoin: "round" }} />
  </g>
);
/** A round placeholder "person": a coloured disc with an initial-like bar, never a face. */
const Person = ({ x, y, r = 14, c }: { x: number; y: number; r?: number; c: Cat }) => (
  <g>
    <circle cx={x} cy={y} r={r} style={{ fill: `var(--rap-cat-${c}-fg)` }} />
    <circle cx={x} cy={y - r * 0.22} r={r * 0.34} style={{ fill: "var(--rap-surface)", opacity: 0.92 }} />
    <path d={`M${x - r * 0.58} ${y + r * 0.62}a${r * 0.58} ${r * 0.5} 0 0 1 ${r * 1.16} 0`} style={{ fill: "var(--rap-surface)", opacity: 0.92 }} />
  </g>
);
const Bubble = ({ x, y, w, h, c }: { x: number; y: number; w: number; h: number; c?: Cat }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx={h / 2} style={c ? { fill: `var(--rap-cat-${c}-fg)` } : v("surface-2")} />
    <Bar x={x + 12} y={y + h / 2 - 3} w={w * 0.55} h={6} />
  </g>
);

/** Soft colour fields behind every scene: the same three hero colours, placed per picture. */
function Field({ a = "hero-1", b = "hero-2", c = "hero-3" }: { a?: string; b?: string; c?: string }) {
  return (
    <g>
      <Dot x={250} y={70} r={78} c={a} o={0.16} />
      <Dot x={120} y={160} r={70} c={b} o={0.13} />
      <Dot x={300} y={170} r={46} c={c} o={0.2} />
      <Dot x={70} y={50} r={20} c={c} o={0.25} />
    </g>
  );
}

function JobCard({ x, y, c = "blue", pct = 86 }: { x: number; y: number; c?: Cat; pct?: number }) {
  return (
    <Card x={x} y={y} w={170} h={74}>
      <Tile x={x + 14} y={y + 14} c={c} />
      <Bar x={x + 48} y={y + 16} w={76} c={c} />
      <Bar x={x + 48} y={y + 30} w={54} />
      <Bar x={x + 14} y={y + 52} w={38} h={10} c="emerald" />
      <Bar x={x + 58} y={y + 52} w={30} h={10} />
      <Ring x={x + 146} y={y + 28} r={12} pct={pct} />
    </Card>
  );
}
function Board({ x, y }: { x: number; y: number }) {
  return (
    <Card x={x} y={y} w={150} h={96}>
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <Bar x={x + 12 + i * 46} y={y + 12} w={30} h={6} c={(["blue", "amber", "emerald"] as Cat[])[i]} />
          {[0, 1, 2 - i].filter((n, k, a) => a.indexOf(n) === k).map((k) => (
            <rect key={k} x={x + 10 + i * 46} y={y + 26 + k * 22} width={40} height={17} rx={5} style={v("surface-2")} />
          ))}
        </g>
      ))}
    </Card>
  );
}
function Chat({ x, y }: { x: number; y: number }) {
  return (
    <Card x={x} y={y} w={132} h={84}>
      <Person x={x + 20} y={y + 22} r={10} c="violet" />
      <Bubble x={x + 36} y={y + 12} w={84} h={20} />
      <Bubble x={x + 14} y={y + 46} w={90} h={22} c="blue" />
    </Card>
  );
}
function Doc({ x, y, c = "blue" }: { x: number; y: number; c?: Cat }) {
  return (
    <Card x={x} y={y} w={96} h={118}>
      <Bar x={x + 12} y={y + 14} w={48} h={8} c={c} />
      {[0, 1, 2, 3, 4].map((i) => <Bar key={i} x={x + 12} y={y + 32 + i * 13} w={i % 2 ? 56 : 72} h={6} />)}
      <Check x={x + 78} y={y + 100} r={9} />
    </Card>
  );
}
function Chart({ x, y, c = "emerald" }: { x: number; y: number; c?: Cat }) {
  const hs = [26, 40, 32, 54, 46, 66];
  return (
    <Card x={x} y={y} w={150} h={96}>
      <Bar x={x + 14} y={y + 12} w={52} h={7} c={c} />
      {hs.map((h, i) => (
        <rect key={i} x={x + 16 + i * 21} y={y + 84 - h} width={13} height={h} rx={4}
          style={{ fill: `var(--rap-cat-${i === 5 ? c : i % 2 ? "blue" : "cyan"}-fg)`, opacity: i === 5 ? 1 : 0.55 }} />
      ))}
    </Card>
  );
}
function Calendar({ x, y }: { x: number; y: number }) {
  return (
    <Card x={x} y={y} w={120} h={104}>
      <rect x={x} y={y} width={120} height={26} rx={12} style={{ fill: "var(--rap-cat-rose-fg)" }} />
      <rect x={x} y={y + 14} width={120} height={12} style={{ fill: "var(--rap-cat-rose-fg)" }} />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={x + 12 + (i % 4) * 25} y={y + 36 + Math.floor(i / 4) * 21} width={19} height={15} rx={4}
          style={i === 6 ? { fill: "var(--rap-cat-rose-fg)" } : v("surface-2")} />
      ))}
    </Card>
  );
}
function Shield({ x, y, c = "emerald" }: { x: number; y: number; c?: Cat }) {
  return (
    <g>
      <path d={`M${x} ${y}l34 12v26c0 22-15 36-34 44-19-8-34-22-34-44V${y + 12}z`} style={{ fill: `var(--rap-cat-${c}-fg)` }} />
      <path d={`M${x - 13} ${y + 40}l9 9 18-20`} style={{ fill: "none", stroke: "var(--rap-surface)", strokeWidth: 6, strokeLinecap: "round", strokeLinejoin: "round" }} />
    </g>
  );
}
function Nodes({ x, y }: { x: number; y: number }) {
  const pts: [number, number, Cat][] = [[0, 0, "violet"], [70, -30, "blue"], [80, 40, "rose"], [-60, 44, "emerald"], [-50, -40, "amber"]];
  return (
    <g>
      {pts.slice(1).map(([dx, dy], i) => (
        <line key={i} x1={x} y1={y} x2={x + dx} y2={y + dy} style={{ stroke: "var(--rap-border)", strokeWidth: 3 }} />
      ))}
      {pts.map(([dx, dy, c], i) => (
        <g key={i}>
          <circle cx={x + dx} cy={y + dy} r={i ? 20 : 26} style={S} />
          <Person x={x + dx} y={y + dy} r={i ? 15 : 20} c={c} />
        </g>
      ))}
    </g>
  );
}
function Spark({ x, y, s = 1, c = "violet" }: { x: number; y: number; s?: number; c?: Cat }) {
  return (
    <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-22C3-8 8-3 22 0 8 3 3 8 0 22-3 8-8 3-22 0-8-3-3-8 0-22z"
      style={{ fill: `var(--rap-cat-${c}-fg)` }} />
  );
}
function Search({ x, y, w = 190 }: { x: number; y: number; w?: number }) {
  return (
    <Card x={x} y={y} w={w} h={34} r={17}>
      <circle cx={x + 20} cy={y + 16} r={6} style={{ fill: "none", stroke: "var(--rap-cat-blue-fg)", strokeWidth: 3 }} />
      <Bar x={x + 34} y={y + 14} w={w * 0.45} h={7} />
      <rect x={x + w - 46} y={y + 6} width={40} height={22} rx={11} style={{ fill: "var(--rap-cat-blue-fg)" }} />
    </Card>
  );
}
function Building({ x, y }: { x: number; y: number }) {
  return (
    <Card x={x} y={y} w={84} h={112} r={10}>
      <rect x={x} y={y} width={84} height={20} rx={10} style={{ fill: "var(--rap-cat-emerald-fg)" }} />
      {Array.from({ length: 9 }, (_, i) => (
        <rect key={i} x={x + 12 + (i % 3) * 22} y={y + 30 + Math.floor(i / 3) * 22} width={14} height={14} rx={3}
          style={{ fill: `var(--rap-cat-${i % 4 ? "emerald" : "cyan"}-soft)` }} />
      ))}
    </Card>
  );
}
function Bell({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <path d={`M${x} ${y - 26}c-14 0-22 10-22 24v14l-8 10h60l-8-10V${y - 2}c0-14-8-24-22-24z`} style={{ fill: "var(--rap-cat-cyan-fg)" }} />
      <circle cx={x} cy={y + 30} r={7} style={{ fill: "var(--rap-cat-cyan-fg)" }} />
      <circle cx={x + 20} cy={y - 24} r={9} style={{ fill: "var(--rap-cat-rose-fg)" }} />
    </g>
  );
}
function Compass({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={48} style={S} />
      <circle cx={x} cy={y} r={40} style={{ fill: "none", stroke: "var(--rap-cat-blue-fg)", strokeWidth: 5 }} />
      <path d={`M${x + 18} ${y - 18}l-10 26-26 10 10-26z`} style={{ fill: "var(--rap-cat-rose-fg)" }} />
      <circle cx={x} cy={y} r={5} style={S} />
    </g>
  );
}
function Toggles({ x, y }: { x: number; y: number }) {
  return (
    <Card x={x} y={y} w={140} h={92}>
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <Bar x={x + 14} y={y + 18 + i * 24} w={62} h={7} />
          <rect x={x + 96} y={y + 12 + i * 24} width={30} height={18} rx={9} style={i === 1 ? v("surface-3") : { fill: "var(--rap-cat-blue-fg)" }} />
          <circle cx={x + (i === 1 ? 105 : 117)} cy={y + 21 + i * 24} r={6.5} style={S} />
        </g>
      ))}
    </Card>
  );
}

function Coin({ x, y, r = 22, c = "amber" }: { x: number; y: number; r?: number; c?: Cat }) {
  return (
    <g>
      <ellipse cx={x} cy={y + r * 0.22} rx={r} ry={r * 0.9} style={{ fill: `var(--rap-cat-${c}-fg)`, opacity: 0.55 }} />
      <ellipse cx={x} cy={y} rx={r} ry={r * 0.9} style={{ fill: `var(--rap-cat-${c}-fg)` }} />
      <ellipse cx={x} cy={y} rx={r * 0.66} ry={r * 0.58} style={{ fill: "none", stroke: "var(--rap-surface)", strokeWidth: 3, opacity: 0.7 }} />
    </g>
  );
}
/** A gold star: the same warm gold in light and dark, so it reads on any colour. */
function Star({ x, y, s = 1, o = 1 }: { x: number; y: number; s?: number; o?: number }) {
  return (
    <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-20l6 12.6 13.8 1.8-10.1 9.6 2.5 13.7L0 11.1-12.2 17.7l2.5-13.7L-19.8-5.6-6-7.4z"
      style={{ fill: "#fcd34d", stroke: "#b45309", strokeWidth: 1.5, strokeLinejoin: "round", opacity: o }} />
  );
}
function Parcel({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y + 4} width={96} height={78} rx={10} style={{ fill: "#0b1b3a", opacity: 0.1 }} />
      <rect x={x} y={y} width={96} height={78} rx={10} style={{ fill: "#e0a96d" }} />
      <rect x={x} y={y} width={96} height={24} rx={10} style={{ fill: "#f0c38e" }} />
      <rect x={x + 40} y={y} width={16} height={78} style={{ fill: "#a16207", opacity: 0.55 }} />
      <rect x={x + 12} y={y + 46} width={22} height={16} rx={3} style={S} opacity={0.9} />
    </g>
  );
}
function Envelope({ x, y, c = "violet" }: { x: number; y: number; c?: Cat }) {
  return (
    <g>
      <rect x={x + 1} y={y + 5} width={150} height={96} rx={12} style={{ fill: "#0b1b3a", opacity: 0.1 }} />
      <rect x={x} y={y} width={150} height={96} rx={12} style={{ fill: `var(--rap-cat-${c}-fg)` }} />
      <path d={`M${x + 6} ${y + 8}l69 48 69-48`} style={{ fill: "none", stroke: "var(--rap-surface)", strokeWidth: 5, strokeLinejoin: "round", opacity: 0.8 }} />
    </g>
  );
}
function Clock({ x, y, r = 40, c = "cyan" }: { x: number; y: number; r?: number; c?: Cat }) {
  return (
    <g>
      <circle cx={x} cy={y + 4} r={r} style={{ fill: "#0b1b3a", opacity: 0.1 }} />
      <circle cx={x} cy={y} r={r} style={S} />
      <circle cx={x} cy={y} r={r - 7} style={{ fill: "none", stroke: `var(--rap-cat-${c}-fg)`, strokeWidth: 5 }} />
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={x + Math.sin((i * Math.PI) / 2) * (r - 16)} cy={y - Math.cos((i * Math.PI) / 2) * (r - 16)} r={3} style={v("surface-3")} />
      ))}
      <path d={`M${x} ${y}V${y - r * 0.5}M${x} ${y}l${r * 0.38} ${r * 0.22}`} style={{ fill: "none", stroke: `var(--rap-cat-${c}-fg)`, strokeWidth: 5, strokeLinecap: "round" }} />
      <circle cx={x} cy={y} r={5} style={{ fill: `var(--rap-cat-${c}-fg)` }} />
    </g>
  );
}
function Week({ x, y, c = "cyan" }: { x: number; y: number; c?: Cat }) {
  const hs = [40, 52, 30, 58, 46, 14, 10];
  return (
    <Card x={x} y={y} w={170} h={100}>
      <Bar x={x + 14} y={y + 12} w={60} h={7} c={c} />
      {hs.map((h, i) => (
        <g key={i}>
          <rect x={x + 16 + i * 21} y={y + 82 - h} width={13} height={h} rx={4}
            style={{ fill: `var(--rap-cat-${c}-fg)`, opacity: i > 4 ? 0.35 : 0.85 }} />
          <rect x={x + 18 + i * 21} y={y + 88} width={9} height={4} rx={2} style={LINE} />
        </g>
      ))}
    </Card>
  );
}
function Pool({ x, y, c }: { x: number; y: number; c: Cat }) {
  return (
    <Card x={x} y={y} w={120} h={86}>
      <Bar x={x + 14} y={y + 14} w={54} h={7} c={c} />
      {[0, 1, 2].map((i) => <Person key={i} x={x + 26 + i * 24} y={y + 50} r={13} c={(["violet", "blue", "rose"] as Cat[])[i]} />)}
      <circle cx={x + 100} cy={y + 50} r={13} style={v("surface-2")} />
      <path d={`M${x + 94} ${y + 50}h12M${x + 100} ${y + 44}v12`} style={{ fill: "none", stroke: `var(--rap-cat-${c}-fg)`, strokeWidth: 3, strokeLinecap: "round" }} />
    </Card>
  );
}

const SCENES: Record<ArtName, () => ReactNode> = {
  home: () => (<><Field /><JobCard x={24} y={30} /><Chat x={206} y={20} /><Board x={150} y={116} /><Spark x={48} y={150} s={0.9} c="amber" /></>),
  jobs: () => (<><Field /><Search x={40} y={22} w={220} /><JobCard x={30} y={72} /><JobCard x={150} y={132} c="violet" pct={72} /></>),
  search: () => (<><Field /><Search x={40} y={30} w={250} /><JobCard x={40} y={86} /><Person x={270} y={120} r={20} c="violet" /></>),
  alerts: () => (<><Field a="cat-amber-fg" /><JobCard x={30} y={96} /><Bell x={250} y={80} /><Spark x={190} y={44} s={0.7} c="amber" /></>),
  people: () => (<><Field b="cat-violet-fg" /><Nodes x={180} y={110} /><Spark x={300} y={40} s={0.6} c="amber" /></>),
  network: () => (<><Field b="cat-violet-fg" /><Nodes x={170} y={110} /><Check x={250} y={80} r={12} /></>),
  companies: () => (<><Field a="cat-emerald-fg" /><Building x={60} y={50} /><JobCard x={160} y={40} c="emerald" /><JobCard x={150} y={124} pct={64} /></>),
  hiring: () => (<><Field a="cat-emerald-fg" /><Board x={30} y={40} /><Person x={230} y={70} r={22} c="violet" /><Person x={280} y={110} r={18} c="rose" /><Check x={250} y={150} r={14} /></>),
  groups: () => (<><Field a="cat-rose-fg" /><Chat x={40} y={40} /><Chat x={180} y={100} /><Person x={270} y={46} r={18} c="rose" /><Person x={90} y={160} r={16} c="amber" /></>),
  events: () => (<><Field a="cat-rose-fg" /><Calendar x={60} y={44} /><Chat x={190} y={90} /><Spark x={250} y={44} s={0.8} c="rose" /></>),
  work: () => (<><Field a="cat-amber-fg" /><Doc x={50} y={40} c="amber" /><Chart x={166} y={30} c="amber" /><Check x={250} y={160} r={16} /></>),
  projects: () => (<><Field a="cat-amber-fg" /><Board x={40} y={40} /><Chart x={170} y={96} /><Check x={60} y={160} r={12} /></>),
  files: () => (<><Field c="cat-cyan-fg" /><Doc x={70} y={56} c="cyan" /><Doc x={120} y={36} c="blue" /><Doc x={170} y={60} c="violet" /></>),
  docs: () => (<><Field /><Doc x={60} y={40} /><Chart x={170} y={40} c="blue" /><Board x={160} y={110} /></>),
  inbox: () => (<><Field c="cat-cyan-fg" /><Chat x={40} y={30} /><Chat x={170} y={96} /><Bell x={290} y={60} /></>),
  notifications: () => (<><Field c="cat-cyan-fg" /><Bell x={200} y={90} /><JobCard x={30} y={120} /></>),
  assistant: () => (<><Field b="cat-violet-fg" /><Chat x={40} y={60} /><Spark x={230} y={70} s={1.6} /><Spark x={290} y={140} s={0.7} c="cyan" /><Spark x={200} y={150} s={0.5} c="amber" /></>),
  tools: () => (<><Field a="cat-emerald-fg" /><Doc x={50} y={40} c="emerald" /><Ring x={220} y={84} r={36} pct={82} /><Check x={250} y={150} r={14} /></>),
  guides: () => (<><Field b="cat-violet-fg" /><Doc x={60} y={50} c="violet" /><Doc x={120} y={30} c="blue" /><Spark x={250} y={80} s={1} c="amber" /></>),
  salary: () => (<><Field a="cat-emerald-fg" /><Chart x={40} y={50} /><Ring x={250} y={90} r={30} pct={64} c="blue" /></>),
  account: () => (<><Field /><Toggles x={40} y={50} /><Shield x={250} y={50} c="blue" /></>),
  trust: () => (<><Field a="cat-emerald-fg" /><Shield x={200} y={40} /><Doc x={40} y={50} c="emerald" /></>),
  pricing: () => (<><Field /><Card x={60} y={40} w={110} h={130}><Bar x={74} y={56} w={50} c="blue" /><Bar x={74} y={76} w={70} h={16} c="blue" />{[0, 1, 2].map((i) => <Check key={i} x={82} y={114 + i * 20} r={7} />)}</Card><Spark x={240} y={80} s={1.2} c="amber" /></>),
  help: () => (<><Field c="cat-cyan-fg" /><Chat x={50} y={50} /><Compass x={250} y={100} /></>),
  empty: () => (<><Field /><Card x={110} y={60} w={140} h={90}><Tile x={126} y={76} c="blue" /><Bar x={160} y={80} w={70} c="blue" /><Bar x={126} y={114} w={100} /><Bar x={126} y={128} w={70} /></Card><Spark x={270} y={50} s={0.7} c="amber" /></>),
  auth: () => (<><Field /><JobCard x={30} y={20} /><Chat x={190} y={70} /><Board x={40} y={112} /><Check x={200} y={30} r={12} /></>),
  payments: () => (<><Field a="cat-emerald-fg" /><Card x={40} y={46} w={150} h={104}><Bar x={56} y={62} w={60} c="emerald" /><Bar x={56} y={84} w={96} h={16} c="emerald" /><Bar x={56} y={112} w={70} /><Bar x={56} y={126} w={48} /></Card><g><Coin x={236} y={132} r={26} /><Coin x={262} y={108} r={24} c="emerald" /></g><Check x={290} y={60} r={20} /></>),
  deliveries: () => (<><Field a="cat-amber-fg" /><Doc x={40} y={40} c="amber" /><Parcel x={170} y={88} /><path d="M150 70c30-20 60-20 86 4" style={{ fill: "none", stroke: "var(--rap-cat-amber-fg)", strokeWidth: 4, strokeDasharray: "6 8", strokeLinecap: "round" }} /><Check x={276} y={70} r={16} /></>),
  reviews: () => (<><Field a="cat-amber-fg" /><Card x={40} y={88} w={170} h={80}><Person x={64} y={114} r={13} c="violet" /><Bar x={86} y={108} w={70} c="violet" /><Bar x={56} y={138} w={130} /><Bar x={56} y={152} w={90} /><path d="M80 168l-8 16 22-16z" style={S} /></Card><g><Star x={90} y={46} s={1.1} /><Star x={150} y={40} s={1.3} /><Star x={212} y={46} s={1.1} /></g><Star x={290} y={120} s={1.6} o={0.9} /></>),
  diary: () => (<><Field c="cat-cyan-fg" /><Week x={30} y={80} /><Clock x={270} y={74} r={46} /><Check x={230} y={170} r={14} /></>),
  offers: () => (<><Field b="cat-violet-fg" /><Envelope x={40} y={86} /><Card x={150} y={30} w={150} h={96}><Bar x={166} y={46} w={56} c="violet" /><Bar x={166} y={66} w={96} h={16} c="violet" /><Bar x={166} y={94} w={70} /><Check x={276} y={100} r={11} /></Card><Spark x={300} y={170} s={0.8} c="amber" /></>),
  pools: () => (<><Field b="cat-violet-fg" /><Pool x={40} y={40} c="violet" /><Pool x={180} y={96} c="blue" /><Spark x={300} y={46} s={0.7} c="amber" /></>),
  invites: () => (<><Field a="cat-rose-fg" /><Envelope x={50} y={70} c="rose" /><Person x={250} y={70} r={26} c="violet" /><g><circle cx={282} cy={142} r={22} style={S} /><path d="M272 142h20M282 132v20" style={{ fill: "none", stroke: "var(--rap-cat-rose-fg)", strokeWidth: 5, strokeLinecap: "round" }} /></g></>),
  lost: () => (<><Field /><Compass x={180} y={110} /><Spark x={270} y={50} s={0.6} c="amber" /></>),
};

/**
 * A picture for a page head, a hero, an empty state or the sign-in panel. `className` sizes it;
 * the viewBox keeps the 360×220 shape so it never shifts the layout.
 */
/** Page heads and heroes show a real photo of remote work (CC0, sources in design/IMAGE-SOURCES.md) that fills the
 * head behind its title; visual layer look.css adds the scrim. Every other place keeps the drawn scene. */
const HEAD_PHOTO: Partial<Record<ArtName, string>> = {
  home: "skyline", jobs: "prism", hiring: "glass", people: "handshake", network: "handshake", companies: "glass",
  groups: "pair", events: "boardroom", work: "signing", projects: "notes", files: "supplies", docs: "desk",
  inbox: "pair", notifications: "blinds", alerts: "blinds", assistant: "swirl", tools: "palette", guides: "plant",
  salary: "signing", account: "watercolour", help: "plant", search: "prism", pricing: "palette", trust: "towers", auth: "skyline",
  lost: "lamp", empty: "swirl", payments: "signing", deliveries: "supplies", reviews: "pair", diary: "desk",
  offers: "signing", pools: "handshake", invites: "handshake",
};
export const isHeadArt = (className?: string) => !!className && /\brap-(head|hero)-art\b/.test(className);
export const headPhoto = (name: ArtName) => `/photos/${HEAD_PHOTO[name] ?? "skyline"}`;

/** Each part of a scene in its own layer, so an empty card can let two or three of them float gently. */
function layers(scene: ReactNode): ReactNode {
  const kids = isValidElement(scene) ? (scene as ReactElement<{ children?: ReactNode }>).props.children : scene;
  return Children.toArray(kids).map((k, i) => <g key={i} className={`rap-art-l rap-art-l${i}`}>{k}</g>);
}

export function Art({ name, className }: { name: ArtName; className?: string }) {
  if (isHeadArt(className))
    return (
      // eslint-disable-next-line @next/next/no-img-element -- pre-sized AVIF; the head has a fixed height, so no shift
      <img className="rap-head-photo" data-art={name} src={`${headPhoto(name)}-1280.avif`} srcSet={`${headPhoto(name)}-640.avif 640w, ${headPhoto(name)}-1280.avif 1200w`} sizes="(max-width: 720px) 100vw, 1100px" alt="" decoding="async" />
    );
  // Empty screens draw their own place (a job card, a board, a chat) in the place's colour: a picture of
  // the thing itself, never a stock photo.
  if (className?.includes("rap-empty-art"))
    return (
      <span className="rap-empty-drawing" data-art={name} data-cat={PLACE_CAT[name] ?? "blue"} aria-hidden="true">
        <svg className="rap-art" viewBox="0 0 360 220" width="360" height="220" focusable="false">
          {layers(SCENES[name]())}
        </svg>
      </span>
    );
  return (
    <svg className={className ? `rap-art ${className}` : "rap-art"} viewBox="0 0 360 220" width="360" height="220"
      aria-hidden="true" focusable="false" data-art={name}>
      {SCENES[name]()}
    </svg>
  );
}

/** The picture an empty state shows for its icon, so every empty screen gets a matching scene. */
const ICON_ART: Record<string, ArtName> = {
  bookmark: "jobs", briefcase: "jobs", search: "search", find: "search", bell: "alerts", users: "people",
  user: "people", chat: "inbox", comment: "inbox", inbox: "inbox", send: "inbox", message: "inbox",
  calendar: "events", file: "files", folder: "files", upload: "files", picture: "files", board: "projects",
  layers: "projects", building: "companies", spark: "assistant", code: "docs", star: "work", check: "work",
  clock: "work", shield: "trust", shieldcheck: "trust", question: "help", help: "help", globe: "groups",
  chart: "salary", bars: "salary", money: "salary", payments: "payments", deliveries: "deliveries",
  reviews: "reviews", diary: "diary", offers: "offers", pools: "pools", invites: "invites", lock: "account", settings: "account", video: "events",
  phone: "inbox", link: "network", plus: "empty",
};
export const artForIcon = (icon?: string): ArtName => (icon && ICON_ART[icon]) || "empty";
