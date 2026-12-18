import type { ReactNode } from "react";
import { safeHref } from "../live";

/* A small Markdown reader for READMEs, pull requests and issues. It builds React elements only: HTML in the
 * text is not run; images inside it are kept, other tags are dropped. Relative links point into the repository. */

export type Base = { owner: string; repo: string; ref: string; dir: string };

const resolve = (url: string, base?: Base, image = false) => {
  if (/^(https?:)?\/\//i.test(url) || url.startsWith("#") || url.startsWith("mailto:")) return url;
  if (!base) return url;
  const parts = (url.startsWith("/") ? url.slice(1) : `${base.dir ? `${base.dir}/` : ""}${url}`).split("/");
  const out: string[] = [];
  for (const p of parts) p === ".." ? out.pop() : p !== "." && out.push(p);
  const path = out.join("/");
  return image
    ? `https://raw.githubusercontent.com/${base.owner}/${base.repo}/${base.ref}/${path}`
    : `https://github.com/${base.owner}/${base.repo}/blob/${base.ref}/${path}`;
};

function Link({ href, children }: { href: string; children: ReactNode }) {
  const safe = href.startsWith("#") ? null : safeHref(href);
  if (!safe) return <>{children}</>;
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
function Img({ src, alt, base }: { src: string; alt: string; base?: Base }) {
  const safe = safeHref(resolve(src, base, true));
  // eslint-disable-next-line @next/next/no-img-element
  return safe ? <img src={safe} alt={alt} loading="lazy" referrerPolicy="no-referrer" /> : null;
}

const INLINE =
  /\[!\[([^\]]*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)|(`+)([\s\S]*?[^`])\1(?!`)|!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|<img\b[^>]*?src=["']([^"']+)["'][^>]*>|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|(?<![\w*])\*([^*\s][^*]*?)\*(?!\w)|(?<!\w)_([^_\s][^_]*?)_(?!\w)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|<\/?[a-zA-Z][^>]*>/g;

export function inline(text: string, base?: Base, k = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    last = m.index! + m[0].length;
    const key = `${k}${n++}`;
    if (m[3] !== undefined)
      out.push(
        <Link key={key} href={resolve(m[3], base)}>
          <Img src={m[2]} alt={m[1]} base={base} />
        </Link>,
      );
    else if (m[5] !== undefined) out.push(<code key={key}>{m[5]}</code>);
    else if (m[7] !== undefined) out.push(<Img key={key} src={m[7]} alt={m[6]} base={base} />);
    else if (m[9] !== undefined)
      out.push(
        <Link key={key} href={resolve(m[9], base)}>
          {inline(m[8], base, key)}
        </Link>,
      );
    else if (m[10] !== undefined) out.push(<Img key={key} src={m[10]} alt="" base={base} />);
    else if (m[11] !== undefined || m[12] !== undefined)
      out.push(<strong key={key}>{inline(m[11] ?? m[12], base, key)}</strong>);
    else if (m[13] !== undefined) out.push(<del key={key}>{inline(m[13], base, key)}</del>);
    else if (m[14] !== undefined || m[15] !== undefined)
      out.push(<em key={key}>{inline(m[14] ?? m[15], base, key)}</em>);
    else if (m[16] !== undefined)
      out.push(
        <Link key={key} href={m[16]}>
          {m[16]}
        </Link>,
      );
    // Any other HTML tag is dropped.
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim());

export function Markdown({ text, base }: { text: string; base?: Base }) {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  const key = () => `b${out.length}`;
  while (i < lines.length) {
    const line = lines[i];
    const fence = /^\s*(```|~~~)\s*([\w+-]*)/.exec(line);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith(fence[1])) body.push(lines[i++]);
      i++;
      out.push(
        <pre key={key()}>
          <code>{body.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    const head = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (head) {
      const H = `h${head[1].length}` as "h1";
      out.push(<H key={key()}>{inline(head[2], base)}</H>);
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push(<hr key={key()} />);
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ""));
      out.push(
        <blockquote key={key()}>
          <Markdown text={body.join("\n")} base={base} />
        </blockquote>,
      );
      continue;
    }
    if (line.includes("|") && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")) {
      const headCells = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) rows.push(cells(lines[i++]));
      out.push(
        <div className="rap-md-table" key={key()}>
          <table>
            <thead>
              <tr>
                {headCells.map((c, x) => (
                  <th key={x}>{inline(c, base)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, y) => (
                <tr key={y}>
                  {headCells.map((_, x) => (
                    <td key={x}>{inline(r[x] ?? "", base)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      const ordered = /\d/.test(item[2]);
      const items: string[][] = [];
      while (i < lines.length) {
        const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
        if (m && m[1].length <= item[1].length) items.push([m[3]]);
        else if (lines[i].trim() && /^\s+/.test(lines[i]) && items.length) items.at(-1)!.push(lines[i].trim());
        else break;
        i++;
      }
      const List = ordered ? "ol" : "ul";
      out.push(
        <List key={key()}>
          {items.map(([first, ...rest], x) => {
            const task = /^\[([ xX])\]\s+(.*)$/.exec(first);
            return (
              <li key={x} className={task ? "is-task" : undefined}>
                {task && <input type="checkbox" checked={task[1] !== " "} readOnly disabled />}
                {inline(task ? task[2] : first, base)}
                {rest.length > 0 && <Markdown text={rest.join("\n")} base={base} />}
              </li>
            );
          })}
        </List>,
      );
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(#{1,6}\s|```|~~~|>|([-*+]|\d+[.)])\s)/.test(lines[i]) &&
      !(lines[i].includes("|") && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? ""))
    )
      para.push(lines[i++].trim());
    const joined = para.join(" ");
    // A paragraph that is only HTML with no images or text inside adds nothing.
    if (joined.replace(/<[^>]*>/g, "").trim() || /<img\b/i.test(joined))
      out.push(<p key={key()}>{inline(joined, base)}</p>);
  }
  return <div className="rap-md">{out}</div>;
}
