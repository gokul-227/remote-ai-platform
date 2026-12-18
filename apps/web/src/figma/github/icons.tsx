/* Small line icons for the GitHub screens, drawn for this app on a 16 × 16 grid. */
const PATHS: Record<string, string> = {
  repo: "M3 2.5A1.5 1.5 0 0 1 4.5 1H13v11H4.5A1.5 1.5 0 0 0 3 13.5zM3 13.5A1.5 1.5 0 0 0 4.5 15H13v-3M6 4h4",
  branch: "M5 2.5v8M5 10.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM11 5.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM11 5.5c0 3-6 2-6 5",
  commit: "M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM1 8h4.5M10.5 8H15",
  pr: "M4 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM4 5.5v5M4 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 10.5V6a2 2 0 0 0-2-2H7M8.5 2.5 7 4l1.5 1.5",
  merged:
    "M4 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM4 5.5v8M12 9a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM4 5.5c0 3 3 5 6.5 5",
  issue: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM8 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2z",
  closed: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM5.5 8l2 2 3.5-4",
  star: "m8 1.5 2 4.1 4.5.6-3.3 3.1.8 4.5L8 11.6l-4 2.2.8-4.5L1.5 6.2 6 5.6z",
  fork: "M4 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM8 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM4 5.5v.5a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-.5M8 8v2.5",
  eye: "M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5zM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  dir: "M1.5 3.5a1 1 0 0 1 1-1h3.6l1.5 1.5h5.9a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z",
  file: "M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3",
  book: "M1.5 2.5h4a2.5 2.5 0 0 1 2.5 2.5v9a2 2 0 0 0-2-2h-4.5zM14.5 2.5h-4A2.5 2.5 0 0 0 8 5v9a2 2 0 0 1 2-2h4.5z",
  code: "m5.5 4.5-4 3.5 4 3.5M10.5 4.5l4 3.5-4 3.5",
  history: "M1.5 8a6.5 6.5 0 1 0 2-4.7M1.5 1.5v3h3M8 4.5V8l2.5 1.5",
  law: "M8 1.5v13M3.5 14.5h9M2 4.5h12M4 4.5 1.5 10a2.5 2.5 0 0 0 5 0zM12 4.5 9.5 10a2.5 2.5 0 0 0 5 0z",
  link: "M7 9a3 3 0 0 0 4.2.3l2-2a3 3 0 0 0-4.2-4.2l-1 1M9 7a3 3 0 0 0-4.2-.3l-2 2a3 3 0 0 0 4.2 4.2l1-1",
  tag: "M1.5 2.5v5l7 7 6-6-7-7h-5a1 1 0 0 0-1 1zM5 5h.01",
  plus: "M8 3v10M3 8h10",
  people:
    "M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM1.5 14c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M11 2.8a2.5 2.5 0 0 1 0 4.4M12.5 10c1.2.5 2 1.8 2 4",
  external: "M9.5 1.5h5v5M14.5 1.5 8 8M12.5 9.5v5h-11v-11h5",
  search: "M7 1.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM11 11l3.5 3.5",
  comment:
    "M1.5 3a1.5 1.5 0 0 1 1.5-1.5h10A1.5 1.5 0 0 1 14.5 3v7a1.5 1.5 0 0 1-1.5 1.5H6l-3.5 3v-3H3A1.5 1.5 0 0 1 1.5 10z",
  spark: "M8 1.5 9.5 6.5 14.5 8 9.5 9.5 8 14.5 6.5 9.5 1.5 8 6.5 6.5z",
  copy: "M5.5 5.5h8v9h-8zM10.5 5.5v-4h-8v9h3",
  down: "m4 6 4 4 4-4",
  trash: "M2.5 4h11M6 4V2.5h4V4M4 4l.7 10.5h6.6L12 4",
};

export function Oi({ n, s = 16, c }: { n: string; s?: number; c?: string }) {
  return (
    <svg
      className={c}
      width={s}
      height={s}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={PATHS[n] ?? PATHS.file} />
    </svg>
  );
}

/** GitHub's own colours for the commonest languages, so the language bar reads the same as on GitHub. */
export const LANG_COLOR: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  Go: "#00ADD8",
  Rust: "#dea584",
  Java: "#b07219",
  Kotlin: "#A97BFF",
  Swift: "#F05138",
  "C++": "#f34b7d",
  C: "#555555",
  "C#": "#178600",
  Ruby: "#701516",
  PHP: "#4F5D95",
  HTML: "#e34c26",
  CSS: "#563d7c",
  SCSS: "#c6538c",
  Shell: "#89e051",
  Dockerfile: "#384d54",
  Vue: "#41b883",
  Dart: "#00B4AB",
  Makefile: "#427819",
  MDX: "#fcb32c",
  Jupyter: "#DA5B0B",
  "Jupyter Notebook": "#DA5B0B",
  Lua: "#000080",
  Elixir: "#6e4a7e",
  Scala: "#c22d40",
  HCL: "#844FBA",
  Svelte: "#ff3e00",
};
export const langColor = (l?: string | null) => (l && LANG_COLOR[l]) || "#8b949e";
