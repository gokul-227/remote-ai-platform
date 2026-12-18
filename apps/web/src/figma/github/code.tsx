import { Fragment, useEffect, useState, type ReactNode } from "react";

/* Code with line numbers and syntax colours. The highlighter loads on first use, and the colours are built as
 * React elements from its tree: no HTML strings. Very large files are shown without colours. */

type Hast = {
  type: string;
  value?: string;
  tagName?: string;
  properties?: { className?: string[] };
  children?: Hast[];
};
type Lowlight = { highlight: (lang: string, code: string) => Hast; registered: (lang: string) => boolean };
let engine: Promise<Lowlight> | null = null;
const load = () => (engine ??= import("lowlight").then((m) => m.createLowlight(m.common) as unknown as Lowlight));

const EXT: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  go: "go",
  rs: "rust",
  java: "java",
  kt: "kotlin",
  kts: "kotlin",
  swift: "swift",
  c: "c",
  h: "c",
  cc: "cpp",
  cpp: "cpp",
  hpp: "cpp",
  cs: "csharp",
  rb: "ruby",
  php: "php",
  html: "xml",
  xml: "xml",
  svg: "xml",
  vue: "xml",
  css: "css",
  scss: "scss",
  less: "less",
  json: "json",
  yml: "yaml",
  yaml: "yaml",
  toml: "ini",
  ini: "ini",
  md: "markdown",
  mdx: "markdown",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  sql: "sql",
  graphql: "graphql",
  lua: "lua",
  r: "r",
  pl: "perl",
  dart: "dart",
  diff: "diff",
  makefile: "makefile",
  dockerfile: "dockerfile",
};
export const langOf = (path: string) => {
  const name = path.split("/").pop()!.toLowerCase();
  return EXT[name] ?? EXT[name.split(".").pop() ?? ""] ?? "";
};
/** The language name the AI review expects. */
export const reviewLang = (path: string) => {
  const l = langOf(path);
  return ["typescript", "javascript", "python", "go", "rust", "java", "sql"].includes(l) ? l : l || "text";
};

function toReact(n: Hast, key: number): ReactNode {
  if (n.type === "text") return n.value;
  const kids = (n.children ?? []).map(toReact);
  if (n.type !== "element") return <Fragment key={key}>{kids}</Fragment>;
  return (
    <span key={key} className={(n.properties?.className ?? []).join(" ")}>
      {kids}
    </span>
  );
}

/** Highlighted React nodes for code, or the plain text until the highlighter is ready. */
export function useHighlight(code: string, lang: string): ReactNode {
  const [out, setOut] = useState<{ code: string; nodes: ReactNode } | null>(null);
  useEffect(() => {
    if (!lang || code.length > 300_000) return;
    let live = true;
    load()
      .then((l) => {
        if (live && l.registered(lang)) setOut({ code, nodes: toReact(l.highlight(lang, code), 0) });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [code, lang]);
  return out?.code === code ? out.nodes : code;
}

/** A whole file with line numbers. */
export function CodeView({ text, path }: { text: string; path: string }) {
  const body = text.endsWith("\n") ? text.slice(0, -1) : text;
  const lines = body.split("\n").length;
  const nodes = useHighlight(body, langOf(path));
  return (
    <div className="rap-gh-code" role="region" aria-label={`Code of ${path}`} tabIndex={0}>
      <div className="rap-gh-gutter" aria-hidden>
        {Array.from({ length: lines }, (_, i) => (
          <span key={i}>{i + 1}</span>
        ))}
      </div>
      <pre className="hljs">
        <code>{nodes}</code>
      </pre>
    </div>
  );
}

/** Each line highlighted on its own, for diffs. */
export function useLines(lines: string[], lang: string): ReactNode[] {
  const joined = lines.join("\n");
  const [out, setOut] = useState<{ joined: string; nodes: ReactNode[] } | null>(null);
  useEffect(() => {
    if (!lang || joined.length > 300_000) return;
    let live = true;
    load()
      .then((l) => {
        if (live && l.registered(lang))
          setOut({ joined, nodes: joined.split("\n").map((t, i) => toReact(l.highlight(lang, t), i)) });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [joined, lang]);
  return out?.joined === joined ? out.nodes : lines;
}
