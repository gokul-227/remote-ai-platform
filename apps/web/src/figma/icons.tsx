/** Line icons shared by the app and the server-rendered public pages (no hooks, safe in Server Components). */
export const P: Record<string, string> = {
  home: "M3 11l9-8 9 8|M5 10v10h5v-6h4v6h5V10",
  // An x with a small 2 below or above it, for the text tools.
  subscript: "M4 5l9 11|M13 5l-9 11|M16 15a2 2 0 1 1 3.5 1.3L16 21h4",
  superscript: "M4 8l9 11|M13 8l-9 11|M16 5a2 2 0 1 1 3.5 1.3L16 11h4",
  users:
    "M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2|M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8|M21 21v-2a4 4 0 0 0-3-3.9|M16 3.1a4 4 0 0 1 0 7.8",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2|M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  briefcase: "M3 8h18v12H3z|M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2|M3 14h18",
  board: "M4 4h16v16H4z|M9 4v16|M15 4v16",
  map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z|M9 4v14|M15 6v14",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8|M10.3 20a2 2 0 0 0 3.4 0",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14|M21 21l-4.3-4.3",
  plus: "M12 5v14|M5 12h14",
  more: "M5 12h.01|M12 12h.01|M19 12h.01",
  thumb: "M7 11v9H3v-9z|M7 11l4-8a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2l-1.5 7a2 2 0 0 1-2 1.5H7",
  comment: "M21 15a3 3 0 0 1-3 3H8l-5 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3z",
  share: "M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7|M16 6l-4-4-4 4|M12 2v13",
  repost: "M17 2l4 4-4 4|M3 11V9a3 3 0 0 1 3-3h15|M7 22l-4-4 4-4|M21 13v2a3 3 0 0 1-3 3H3",
  send: "M22 2L11 13|M22 2l-7 20-4-9-9-4z",
  star: "M12 2l3 6.5 7 1-5 5 1.2 7L12 18l-6.2 3.5L7 14.5l-5-5 7-1z",
  filter: "M3 5h18l-7 8v6l-4 2v-8z",
  check: "M20 6L9 17l-5-5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M12 7v5l3 2",
  video: "M3 6h13v12H3z|M16 10l5-3v10l-5-3",
  image: "M3 4h18v16H3z|M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3|M21 16l-5-5-8 8",
  calendar: "M4 5h16v16H4z|M4 10h16|M8 3v4|M16 3v4",
  bookmark: "M6 3h12v18l-6-4-6 4z",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6|M4 12h2|M18 12h2|M12 4v2|M12 18v2|M6.3 6.3l1.4 1.4|M16.3 16.3l1.4 1.4|M6.3 17.7l1.4-1.4|M16.3 7.7l1.4-1.4",
  dollar: "M12 2v20|M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  chart: "M4 20V10|M10 20V4|M16 20v-7|M22 20H2",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M3 12h18|M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18",
  spark: "M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z",
  heart: "M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z",
  link: "M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1|M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1",
  flag: "M4 22V4|M4 4h13l-2 4 2 4H4",
  menu: "M3 6h18|M3 12h18|M3 18h18",
  down: "M6 9l6 6 6-6",
  back: "M19 12H5|M12 19l-7-7 7-7",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4|M16 17l5-5-5-5|M21 12H9",
  right: "M9 6l6 6-6 6",
  x: "M6 6l12 12|M18 6L6 18",
  car: "M5 16l1.5-6A2 2 0 0 1 8.4 8.5h7.2a2 2 0 0 1 1.9 1.5L19 16|M3 16h18v3H3z|M7 19v2|M17 19v2",
  pin: "M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z|M12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  lock: "M5 11h14v10H5z|M8 11V7a4 4 0 0 1 8 0v4",
  file: "M6 2h9l5 5v15H6z|M14 2v6h6",
  layers: "M12 2l10 5-10 5L2 7z|M2 12l10 5 10-5|M2 17l10 5 10-5",
  list: "M8 6h13|M8 12h13|M8 18h13|M3 6h.01|M3 12h.01|M3 18h.01",
  grid: "M3 3h7v7H3z|M14 3h7v7h-7z|M3 14h7v7H3z|M14 14h7v7h-7z",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  trash: "M4 7h16|M9 7V4h6v3|M6 7l1 14h10l1-14",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z|M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  mail: "M3 5h18v14H3z|M3 6l9 7 9-7",
  award: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12|M8.5 14L7 22l5-3 5 3-1.5-8",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8|M12 12h.01",
  trend: "M3 17l6-6 4 4 8-8|M15 7h6v6",
  dot: "M12 12h.01",
  waffle: "M5 5h.01|M12 5h.01|M19 5h.01|M5 12h.01|M12 12h.01|M19 12h.01|M5 19h.01|M12 19h.01|M19 19h.01",
  question: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7|M12 17h.01",
  // Help/support bubble drawn without arcs, so rendered markup has no long digit runs (phone-number check).
  support:
    "M4 5h16v11h-9l-5 4v-4H4z|M9.8 9.2c.2-1.1 1.1-1.7 2.2-1.7 1.3 0 2.2.8 2.2 1.9 0 1.6-2.2 1.7-2.2 3.1|M12 14.6h.01",
  smile: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M8 14s1.5 2 4 2 4-2 4-2|M9 9h.01|M15 9h.01",
  paperclip: "M21 12l-9 9a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8",
  download: "M12 3v12|M7 10l5 5 5-5|M4 21h16",
  upload: "M12 21V9|M7 14l5-5 5 5|M5 3h14",
  external: "M14 3h7v7|M21 3l-9 9|M19 14v6H4V5h6",
  shieldcheck: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z|M9 12l2 2 4-4",
  building: "M4 21V4h11v17|M15 9h5v12|M8 8h3|M8 12h3|M8 16h3",
  wallet: "M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M3 7l2-3h12v3|M16 13h2",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8|M3 3v5h5|M12 7v5l3 2",
  zap: "M13 2L4 14h7l-1 8 9-12h-7z",
  folder:
    "M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z",
  tag: "M3 3h8l10 10-8 8L3 11z|M7.5 7.5h.01",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2|M5 5h14l3 7v7H2v-7z",
  bug: "M8 8h8v8a4 4 0 0 1-8 0z|M9 4l1.5 2|M15 4l-1.5 2|M3 12h5|M16 12h5|M4 19l4-2|M20 19l-4-2",
  compass: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M15.5 8.5l-2 5-5 2 2-5z",
  gift: "M3 8h18v4H3z|M5 12v9h14v-9|M12 8v13|M12 8a3 3 0 1 0-3-3c0 1.5 1.5 3 3 3z|M12 8a3 3 0 1 1 3-3c0 1.5-1.5 3-3 3z",
  play: "M6 4l14 8-14 8z",
  code: "M8 8l-5 4 5 4|M16 8l5 4-5 4|M14 5l-4 14",
  columns: "M3 4h6v16H3z|M15 4h6v16h-6z",
  timeline: "M3 6h9|M8 12h13|M5 18h10",
};
export function Ic({ n, s = 20, c = "" }: { n: string; s?: number; c?: string }) {
  const d = (P[n] || P.dot).split("|");
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={c ? `shrink-0 ${c}` : "shrink-0"}
    >
      {d.map((x, i) => (
        <path key={i} d={x} />
      ))}
    </svg>
  );
}

/** Filled versions of the navigation icons, shown for the current section. */
const SOLID: Record<string, string> = {
  home: "M12 2.4 21.8 10.6V20a1.8 1.8 0 0 1-1.8 1.8h-4.8V15H8.8v6.8H4A1.8 1.8 0 0 1 2.2 20v-9.4z",
  users:
    "M9 11.6a4.3 4.3 0 1 0 0-8.6 4.3 4.3 0 0 0 0 8.6zM1.4 21v-1c0-3.9 3.3-6.4 7.6-6.4s7.6 2.5 7.6 6.4v1zM16 11.4a3.8 3.8 0 1 0-1.2-7.3 6.4 6.4 0 0 1-.3 6.9c.5.3 1 .4 1.5.4zM18.8 21h3.8v-1c0-3.2-2.2-5.4-5.5-5.9 1.1 1.6 1.7 3.6 1.7 5.9z",
  briefcase:
    "M8 7V5a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3v2h4a2 2 0 0 1 2 2v3.6H2V9a2 2 0 0 1 2-2zm2 0h4V5a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1zM2 14.6h7.6v1.6h4.8v-1.6H22V19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z",
  zap: "M13.4 1.6 3.4 14.2h7l-1 8.2L20.6 9.4h-7.4z",
  chat: "M12 2.6a9.4 9.4 0 1 1-4.4 17.7L2.8 21.6l1.3-4.7A9.4 9.4 0 0 1 12 2.6z",
  bell: "M12 2.2A6.8 6.8 0 0 0 5.2 9c0 5.6-2.8 7.2-2.8 8.9h19.2c0-1.7-2.8-3.3-2.8-8.9A6.8 6.8 0 0 0 12 2.2zM8.8 19.4a3.2 3.2 0 0 0 6.4 0z",
  board:
    "M3 5.2A2.2 2.2 0 0 1 5.2 3h3v18h-3A2.2 2.2 0 0 1 3 18.8zM9.8 3h4.4v18H9.8zM15.8 3h3A2.2 2.2 0 0 1 21 5.2v13.6a2.2 2.2 0 0 1-2.2 2.2h-3z",
  inbox: "M5.2 3.6h13.6l3.6 8V19a2 2 0 0 1-2 2H3.6a2 2 0 0 1-2-2v-7.4zm.9 1.9-2.6 5.9h5l1.6 2.6h3.8l1.6-2.6h5l-2.6-5.9z",
  building: "M3.6 2.6h12v6h5v13H3.6zm3 4v2h2.4v-2zm4 0v2H13v-2zm-4 4v2h2.4v-2zm4 0v2H13v-2zm-4 4v2h2.4v-2zm4 0v2H13v-2zm5 0v2H18v-2z",
};
export function NavIc({ n, s = 24, on = false }: { n: string; s?: number; on?: boolean }) {
  if (!on || !SOLID[n]) return <Ic n={n} s={s} />;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" className="shrink-0">
      <path d={SOLID[n]} />
    </svg>
  );
}
