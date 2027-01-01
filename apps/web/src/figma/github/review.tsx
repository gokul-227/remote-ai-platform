import { Fragment, useMemo, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "../live";
import { cx } from "../rap_kit";
import { ago, useGh } from "./api";
import { langOf, reviewLang, useLines } from "./code";
import { Oi } from "./icons";
import { Markdown } from "./markdown";

/* "Files changed" for a pull request: every file's diff, line comments kept in Remote AI, and an AI review of
 * the changed code, shown on the lines it is about. */

export type GhFile = {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
  previous_filename?: string;
  blob_url?: string;
};
export type Row = { kind: "hunk" | "ctx" | "add" | "del"; old?: number; new?: number; text: string };

/** The rows of a unified diff. */
export function parsePatch(patch: string): Row[] {
  const rows: Row[] = [];
  let a = 0;
  let b = 0;
  for (const line of patch.split("\n")) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (h) {
      a = Number(h[1]);
      b = Number(h[2]);
      rows.push({ kind: "hunk", text: line });
    } else if (line.startsWith("+")) rows.push({ kind: "add", new: b++, text: line.slice(1) });
    else if (line.startsWith("-")) rows.push({ kind: "del", old: a++, text: line.slice(1) });
    else if (line.startsWith("\\")) continue;
    else if (rows.length) rows.push({ kind: "ctx", old: a++, new: b++, text: line.slice(1) });
  }
  return rows;
}

/** The new side of a diff as code for the AI review, with the file line of each snippet line. */
export function snippetOf(rows: Row[]) {
  const kept = rows.filter((r) => r.kind === "add" || r.kind === "ctx");
  return { code: kept.map((r) => r.text).join("\n"), lines: kept.map((r) => r.new!) };
}

type Comment = {
  id: string;
  path: string;
  line: number;
  side: "new" | "old";
  body: string;
  public: boolean;
  author_name: string;
  mine: boolean;
  created_at: string;
  /** Written on GitHub and shown read-only. */
  github?: boolean;
};
type GhNote = {
  id: number;
  path: string;
  line: number | null;
  side?: "LEFT" | "RIGHT";
  body: string;
  user: { login: string } | null;
  created_at: string;
};
type Finding = { line: number | null; severity: string; comment: string };
type FileReview = { score: number; grade: string; summary: string; findings: Finding[] } | { error: string } | "busy";

const SEV: Record<string, string> = { critical: "high", high: "high", warning: "mid", medium: "mid" };

/** One file's diff. Without `onAdd` it is read-only. */
export function Diff({
  file,
  comments = [],
  findings = [],
  onAdd,
  onDelete,
}: {
  file: GhFile;
  comments?: Comment[];
  findings?: Finding[];
  onAdd?: (line: number, side: "new" | "old", body: string) => Promise<boolean>;
  onDelete?: (id: string) => void;
}) {
  const canComment = !!onAdd;
  const rows = useMemo(() => parsePatch(file.patch ?? ""), [file.patch]);
  const code = useLines(
    rows.map((r) => (r.kind === "hunk" ? "" : r.text)),
    langOf(file.filename),
  );
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  if (!file.patch)
    return (
      <p className="rap-gh-nodiff">
        {file.status === "renamed" && !file.additions && !file.deletions
          ? "File renamed without changes."
          : "This diff is too large or binary, so GitHub doesn’t show it here."}
      </p>
    );
  const notes = (side: "new" | "old", n?: number) =>
    n === undefined ? [] : comments.filter((c) => c.side === side && c.line === n);
  return (
    <table className="rap-gh-diff">
      <colgroup>
        <col className="rap-gh-lncol" />
        <col className="rap-gh-lncol" />
        <col />
      </colgroup>
      <tbody>
        {rows.map((r, i) => {
          if (r.kind === "hunk")
            return (
              <tr key={i} className="is-hunk">
                <td colSpan={3}>{r.text}</td>
              </tr>
            );
          const side = r.kind === "del" ? "old" : "new";
          const n = side === "old" ? r.old! : r.new!;
          const here = [...notes("new", r.new), ...(r.kind === "del" ? notes("old", r.old) : [])];
          const ai = side === "new" ? findings.filter((f) => f.line === r.new) : [];
          const id = `${side}:${n}`;
          return (
            <Fragment key={i}>
              <tr className={`is-${r.kind}`}>
                <td className="rap-gh-ln">{r.old ?? ""}</td>
                <td className="rap-gh-ln">
                  {r.new ?? ""}
                  {canComment && (
                    <button
                      type="button"
                      className="rap-gh-addc"
                      aria-label={`Comment on line ${n}`}
                      onClick={() => {
                        setOpen(id);
                        setDraft("");
                      }}
                    >
                      <Oi n="plus" s={12} />
                    </button>
                  )}
                </td>
                <td className="rap-gh-src">
                  <span className="rap-gh-sign">{r.kind === "add" ? "+" : r.kind === "del" ? "-" : " "}</span>
                  {code[i]}
                </td>
              </tr>
              {(here.length > 0 || ai.length > 0 || open === id) && (
                <tr className="is-thread">
                  <td colSpan={3}>
                    {ai.map((f, x) => (
                      <div key={`ai${x}`} className="rap-gh-ai" data-sev={SEV[f.severity.toLowerCase()] ?? "low"}>
                        <Oi n="spark" s={14} />
                        <div>
                          <b>AI review · {f.severity}</b>
                          <p>{f.comment}</p>
                        </div>
                      </div>
                    ))}
                    {here.map((c) => (
                      <div key={c.id} className="rap-gh-comment">
                        <span className="rap-gh-avatar" aria-hidden>
                          {c.author_name.slice(0, 1).toUpperCase()}
                        </span>
                        <div>
                          <p className="rap-gh-meta">
                            <b>{c.author_name}</b> · {ago(c.created_at)}
                            {c.github ? " · on GitHub" : !c.public && " · only you can see this"}
                            {c.mine && (
                              <button type="button" aria-label="Delete comment" onClick={() => onDelete?.(c.id)}>
                                <Oi n="trash" s={13} />
                              </button>
                            )}
                          </p>
                          <Markdown text={c.body} />
                        </div>
                      </div>
                    ))}
                    {open === id && (
                      <form
                        className="rap-gh-form"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!draft.trim() || busy) return;
                          setBusy(true);
                          if (await onAdd!(n, side, draft)) setOpen(null);
                          setBusy(false);
                        }}
                      >
                        <textarea
                          aria-label={`Comment on line ${n}`}
                          autoFocus
                          rows={3}
                          maxLength={5000}
                          placeholder="Leave a comment"
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                        />
                        <div>
                          <small>Saved in Remote AI. It isn’t posted to GitHub.</small>
                          <button type="button" className="rap-gh-btn" onClick={() => setOpen(null)}>
                            Cancel
                          </button>
                          <button type="submit" className="rap-gh-btn is-primary" disabled={!draft.trim() || busy}>
                            Comment
                          </button>
                        </div>
                      </form>
                    )}
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

/** Every changed file of a pull request, with comments and the AI review. */
export function PullFiles({
  owner,
  repo,
  number,
  title,
  body,
  htmlUrl,
}: {
  owner: string;
  repo: string;
  number: number;
  title: string;
  body?: string | null;
  htmlUrl?: string;
}) {
  const { user } = useAuth();
  const files = useGh<GhFile[]>(`repos/${owner}/${repo}/pulls/${number}/files`, { per_page: 100 });
  const thread = useApi<Comment[]>(user ? `/github/reviews/${owner}/${repo}/${number}/comments` : null);
  const [reviews, setReviews] = useState<Record<string, FileReview>>({});
  const [shut, setShut] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  const [finish, setFinish] = useState(false);
  const list = files.data ?? [];
  // Comments left on GitHub show beside the ones saved here; outdated ones have no line in this diff.
  const theirs = useGh<GhNote[]>(`repos/${owner}/${repo}/pulls/${number}/comments`, { per_page: 100 });
  const comments: Comment[] = [
    ...(Array.isArray(theirs.data) ? theirs.data : [])
      .filter((c) => c.line)
      .map((c) => ({
        id: `gh${c.id}`,
        path: c.path,
        line: c.line!,
        side: c.side === "LEFT" ? ("old" as const) : ("new" as const),
        body: c.body,
        public: true,
        author_name: c.user?.login ?? "Someone",
        mine: false,
        created_at: c.created_at,
        github: true,
      })),
    ...(thread.data ?? []),
  ];

  const review = async (f: GhFile) => {
    const { code, lines } = snippetOf(parsePatch(f.patch ?? ""));
    if (!code.trim()) return;
    setReviews((r) => ({ ...r, [f.filename]: "busy" }));
    try {
      const res = await api.post("/quality/review-code", {
        task_description: `Pull request “${title}” changes ${f.filename}.\n${(body ?? "").slice(0, 1500)}`,
        code_snippet: code.slice(0, 60_000),
        language: reviewLang(f.filename),
      });
      const findings = (res.data.line_comments ?? []).map((c: any) => ({
        line: typeof c.line === "number" ? (lines[c.line - 1] ?? null) : null,
        severity: String(c.severity ?? "info"),
        comment: String(c.comment ?? ""),
      }));
      setReviews((r) => ({
        ...r,
        [f.filename]: { score: res.data.overall_score, grade: res.data.grade, summary: res.data.summary, findings },
      }));
    } catch (e) {
      setReviews((r) => ({
        ...r,
        [f.filename]: { error: extractErrorMessage(e, "The AI review is unavailable right now. Try again shortly.") },
      }));
    }
  };
  const reviewAll = async () => {
    for (const f of list.filter((x) => x.patch && x.additions > 0).slice(0, 5)) await review(f);
  };
  const add = async (path: string, line: number, side: "new" | "old", text: string) => {
    try {
      await api.post(`/github/reviews/${owner}/${repo}/${number}/comments`, { path, line, side, body: text });
      thread.reload();
      setMsg("");
      return true;
    } catch (e) {
      setMsg(extractErrorMessage(e, "Couldn’t save the comment."));
      return false;
    }
  };
  const remove = async (id: string) => {
    try {
      await api.delete(`/github/reviews/comments/${id}`);
      thread.reload();
    } catch (e) {
      setMsg(extractErrorMessage(e, "Couldn’t delete the comment."));
    }
  };

  if (files.error) return <p className="rap-gh-error">{files.error.message}</p>;
  if (!files.data) return <p className="rap-gh-loading">Loading the changes…</p>;
  const plus = list.reduce((n, f) => n + f.additions, 0);
  const minus = list.reduce((n, f) => n + f.deletions, 0);
  const busy = Object.values(reviews).includes("busy");
  return (
    <div className="rap-gh-files">
      <aside aria-label="Changed files">
        <p>
          {list.length} file{list.length === 1 ? "" : "s"} changed
        </p>
        <ul>
          {list.map((f) => {
            const r = reviews[f.filename];
            return (
              <li key={f.filename}>
                <a href={`#gh-f-${encodeURIComponent(f.filename)}`} title={f.filename}>
                  <Oi n="file" s={14} />
                  <span>{f.filename.split("/").pop()}</span>
                  {r && typeof r === "object" && "score" in r && (
                    <i data-score={r.score >= 75 ? "ok" : "low"}>{r.score}</i>
                  )}
                  {comments.some((c) => c.path === f.filename) && <Oi n="comment" s={12} />}
                </a>
              </li>
            );
          })}
        </ul>
      </aside>
      <div className="rap-gh-changes">
        {user && (
          <ReviewPath
            done={
              1 +
              (comments.some((c) => c.mine) ? 1 : 0) +
              (Object.values(reviews).some((r) => typeof r === "object" && "score" in r) ? 1 : 0)
            }
          />
        )}
        <div className="rap-gh-bar">
          <span>
            Showing <b>{list.length} changed files</b> with <b className="is-add">{plus} additions</b> and{" "}
            <b className="is-del">{minus} deletions</b>
          </span>
          {user && (
            <button type="button" className="rap-gh-btn is-ai" disabled={busy} onClick={() => void reviewAll()}>
              <Oi n="spark" s={14} />
              {busy ? "Reviewing…" : list.length > 1 ? "Review all with AI" : "Review with AI"}
            </button>
          )}
          {htmlUrl && (
            <button
              type="button"
              className="rap-gh-btn is-primary"
              aria-expanded={finish}
              onClick={() => setFinish(!finish)}
            >
              Finish your review
              <Oi n="down" s={14} />
            </button>
          )}
        </div>
        {finish && htmlUrl && (
          <section className="rap-gh-finish" aria-label="Finish your review">
            <h3>Your review</h3>
            <ul>
              <li>
                <Oi n="comment" s={14} />
                {comments.filter((c) => c.mine).length} line comment
                {comments.filter((c) => c.mine).length === 1 ? "" : "s"} from you, saved in Remote AI
              </li>
              <li>
                <Oi n="spark" s={14} />
                {Object.values(reviews).filter((r) => typeof r === "object" && "score" in r).length} of {list.length}{" "}
                files checked by the AI review
              </li>
            </ul>
            <p>
              Approving, requesting changes and posting a review summary happen on GitHub. Remote AI can’t send reviews
              to GitHub, so finish there.
            </p>
            <a className="rap-gh-btn is-primary" href={`${htmlUrl}/files`} target="_blank" rel="noopener noreferrer">
              <Oi n="external" s={13} /> Approve or request changes on GitHub
            </a>
          </section>
        )}
        {!user && <p className="rap-gh-note">Sign in to comment on lines and run the AI review.</p>}
        {msg && (
          <p role="alert" className="rap-gh-error">
            {msg}
          </p>
        )}
        {theirs.error && <p className="rap-gh-note">Comments left on GitHub couldn’t be loaded.</p>}
        {list.length >= 100 && <p className="rap-gh-note">Only the first 100 files are shown.</p>}
        {list.map((f) => {
          const r = reviews[f.filename];
          const closed = shut.has(f.filename);
          return (
            <section key={f.filename} id={`gh-f-${encodeURIComponent(f.filename)}`} className="rap-gh-file">
              <header>
                <button
                  type="button"
                  aria-expanded={!closed}
                  aria-label={`${closed ? "Show" : "Hide"} ${f.filename}`}
                  onClick={() => {
                    const next = new Set(shut);
                    if (closed) next.delete(f.filename);
                    else next.add(f.filename);
                    setShut(next);
                  }}
                >
                  <Oi n="down" s={14} c={cx(closed && "is-shut")} />
                </button>
                <span className="rap-gh-stat">
                  <b className="is-add">+{f.additions}</b> <b className="is-del">−{f.deletions}</b>
                </span>
                <b className="rap-gh-path">
                  {f.previous_filename ? `${f.previous_filename} → ` : ""}
                  {f.filename}
                </b>
                {r && typeof r === "object" && "score" in r && (
                  <span className="rap-gh-score" data-score={r.score >= 75 ? "ok" : "low"}>
                    AI {r.score}/100 · {r.grade}
                  </span>
                )}
                {user && f.patch && f.additions > 0 && (list.length > 1 || r) && (
                  <button type="button" className="rap-gh-btn" disabled={r === "busy"} onClick={() => void review(f)}>
                    <Oi n="spark" s={13} />
                    {r === "busy" ? "Reviewing…" : r ? "Review again" : "Review with AI"}
                  </button>
                )}
              </header>
              {r && typeof r === "object" && "error" in r && <p className="rap-gh-error">{r.error}</p>}
              {r && typeof r === "object" && "summary" in r && (
                <div className="rap-gh-aisum">
                  <Oi n="spark" s={14} />
                  <div>
                    <p>{r.summary}</p>
                    {r.findings.some((x) => x.line === null) && (
                      <ul>
                        {r.findings
                          .filter((x) => x.line === null)
                          .map((x, k) => (
                            <li key={k}>
                              <b>{x.severity}:</b> {x.comment}
                            </li>
                          ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
              {!closed && (
                <Diff
                  file={f}
                  comments={comments.filter((c) => c.path === f.filename)}
                  findings={r && typeof r === "object" && "findings" in r ? r.findings : []}
                  onAdd={user ? (line, side, text) => add(f.filename, line, side, text) : undefined}
                  onDelete={(id) => void remove(id)}
                />
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** The steps of a review, shown as a path so a first-timer knows what happens after opening one. */
export function ReviewPath({ done = 0, steps }: { done?: number; steps?: string[] }) {
  const names = steps ?? ["Open changes", "Comment on lines", "AI review", "Approve on GitHub"];
  return (
    <ol className="rap-cj-path" aria-label="Review steps">
      {names.map((n, i) => (
        <li key={n} data-done={i < done || undefined} aria-current={i === done ? "step" : undefined}>
          <span aria-hidden>{i < done ? "✓" : i + 1}</span>
          {n}
        </li>
      ))}
    </ol>
  );
}
