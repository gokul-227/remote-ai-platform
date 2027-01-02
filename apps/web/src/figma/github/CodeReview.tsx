import { useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { goRoute } from "../live";
import { cx, Ic, TitleBand } from "../rap_kit";
import { ago, parseRepo, useGh } from "./api";
import { Oi } from "./icons";
import { PullFiles } from "./review";

/* Code review: a pull request from GitHub (its changed files, line comments and an AI review of the changes)
 * or a pasted snippet with an AI quality report. #quality/owner/name/number opens a pull request. */

type Pull = {
  number: number;
  title: string;
  body: string | null;
  state: "open" | "closed";
  merged_at: string | null;
  draft?: boolean;
  user: { login: string };
  created_at: string;
  head: { label: string };
  base: { ref: string };
  commits: number;
  changed_files: number;
  additions: number;
  deletions: number;
  html_url: string;
};

const RECENT = "rap-gh-reviews";
const recent = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
};
const remember = (key: string) => {
  try {
    localStorage.setItem(RECENT, JSON.stringify([key, ...recent().filter((r) => r !== key)].slice(0, 8)));
  } catch {
    /* Private mode. */
  }
};

function readPull() {
  const [, owner, repo, n] = window.location.hash.slice(1).split("?")[0].split("/");
  const number = Number(n);
  return owner && repo && number > 0 ? { owner, repo, number } : null;
}

export function CodeReview() {
  const [pull, setPull] = useState(readPull);
  const [mode, setMode] = useState<"pull" | "paste">("pull");
  useEffect(() => {
    const f = () => {
      const next = readPull();
      setPull(next);
      if (next) setMode("pull");
    };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  const modes = (
    <div role="tablist" aria-label="What to review" className="rap-cj-modes">
      {(
        [
          ["pull", "Pull request", "pr"],
          ["paste", "Paste code", "code"],
        ] as const
      ).map(([k, label, icon]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={!pull && mode === k}
          onClick={() => {
            setMode(k);
            if (pull) goRoute("quality");
          }}
        >
          <Oi n={icon} s={18} />
          {label}
        </button>
      ))}
    </div>
  );
  return (
    <div className="rap-cr rap-cj">
      {pull && mode === "pull" ? (
        <PullReview key={`${pull.owner}/${pull.repo}/${pull.number}`} {...pull} />
      ) : (
        <>
          <TitleBand title="Code review" tone="violet" art="tools" action={modes} />
          {mode === "paste" ? <PasteReview /> : <PickPull />}
        </>
      )}
    </div>
  );
}

type Listed = Pull & { user: { login: string; avatar_url?: string } };

function PickPull() {
  const [addr, setAddr] = useState("");
  const [repo, setRepo] = useState("");
  const [msg, setMsg] = useState("");
  const pulls = useGh<Listed[]>(repo ? `repos/${repo}/pulls` : null, { state: "open", per_page: 20 });
  const open = (text: string) => {
    const r = parseRepo(text);
    if (r?.pull) {
      setMsg("");
      goRoute(`quality/${r.owner}/${r.repo}/${r.pull}`);
    } else if (r) {
      setMsg("");
      setRepo(`${r.owner}/${r.repo}`);
    } else setMsg("Paste a pull request link, like github.com/owner/name/pull/12, or type owner/name.");
  };
  const past = recent();
  return (
    <div className="rap-cj-pick">
      <form
        className="rap-cj-find"
        onSubmit={(e) => {
          e.preventDefault();
          open(addr);
        }}
      >
        <label htmlFor="rap-cj-addr">Which pull request?</label>
        <div>
          <Oi n="search" s={20} />
          <input
            id="rap-cj-addr"
            aria-label="Pull request or repository"
            placeholder="Paste a link, or type owner/name"
            value={addr}
            onChange={(e) => setAddr(e.target.value)}
          />
          <button type="submit" disabled={!addr.trim()}>
            Open
          </button>
        </div>
        {msg && (
          <p role="alert" className="rap-cj-err">
            {msg}
          </p>
        )}
      </form>
      {repo && (
        <section className="rap-cj-list" aria-label={`Open pull requests in ${repo}`}>
          <h2>
            Open in <span>{repo}</span>
          </h2>
          {pulls.error && (
            <p role="alert" className="rap-cj-err">
              {pulls.error.message} <button onClick={pulls.reload}>Try again</button>
            </p>
          )}
          {pulls.loading && <p className="rap-gh-loading">Loading…</p>}
          {pulls.data && !pulls.data.length && (
            <p className="rap-cj-none">No open pull requests in {repo}. Try another repository.</p>
          )}
          <ul>
            {(pulls.data ?? []).map((p) => (
              <li key={p.number}>
                <button type="button" onClick={() => goRoute(`quality/${repo}/${p.number}`)}>
                  <PrFace login={p.user.login} src={p.user.avatar_url} />
                  <span>
                    <b>{p.title}</b>
                    <small>
                      #{p.number} · {p.user.login} · {ago(p.created_at)}
                    </small>
                  </span>
                  <em>Review</em>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {past.length > 0 ? (
        <section className="rap-cj-list" aria-label="Recent reviews">
          <h2>Recent reviews</h2>
          <ul>
            {past.map((k) => {
              const [name, n] = k.split("#");
              return (
                <li key={k}>
                  <button type="button" onClick={() => goRoute(`quality/${name}/${n}`)}>
                    <span className="rap-cj-prtile" aria-hidden>
                      <Oi n="pr" s={20} />
                    </span>
                    <span>
                      <b>{name}</b>
                      <small>Pull request #{n}</small>
                    </span>
                    <em>Open</em>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        !repo && (
          <ol className="rap-cj-tiles" aria-label="Review steps">
            {(
              [
                ["code", "Open changes", "Every file side by side."],
                ["chat", "Comment on lines", "Say what you mean, where it is."],
                ["spark", "Let AI read it", "It points at risks. You decide."],
                ["check", "Approve on GitHub", "Your answer goes to the author."],
              ] as const
            ).map(([icon, title, text]) => (
              <li key={title}>
                <span aria-hidden>
                  <Ic n={icon} s={26} />
                </span>
                <b>{title}</b>
                <small>{text}</small>
              </li>
            ))}
          </ol>
        )
      )}
    </div>
  );
}

function PrFace({ login, src }: { login: string; src?: string }) {
  const safe =
    src && /^https:\/\/avatars\.githubusercontent\.com\//.test(src) ? `${src}${src.includes("?") ? "&" : "?"}s=88` : "";
  return safe ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="rap-cj-face" src={safe} alt="" width={44} height={44} referrerPolicy="no-referrer" />
  ) : (
    <span className="rap-cj-face" aria-hidden>
      {login.slice(0, 1).toUpperCase()}
    </span>
  );
}

function PullReview({ owner, repo, number }: { owner: string; repo: string; number: number }) {
  const pr = useGh<Pull>(`repos/${owner}/${repo}/pulls/${number}`);
  useEffect(() => {
    if (pr.data) remember(`${owner}/${repo}#${number}`);
  }, [pr.data, owner, repo, number]);
  if (pr.error)
    return (
      <div className="rap-cr-pull">
        <p className="rap-gh-error">{pr.error.message}</p>
        <button type="button" className="rap-gh-btn" onClick={() => goRoute("quality")}>
          Choose another pull request
        </button>
      </div>
    );
  if (!pr.data) return <p className="rap-gh-loading">Opening the pull request…</p>;
  const p = pr.data;
  const state = p.merged_at ? "merged" : p.draft && p.state === "open" ? "draft" : p.state;
  return (
    <div className="rap-cr-pull">
      <header className="rap-gh-itemhead">
        <nav className="rap-cr-repo" aria-label="Breadcrumb">
          <button type="button" onClick={() => goRoute("quality")}>
            <Oi n="pr" s={15} /> Code review
          </button>
          <span aria-hidden>/</span>
          <button type="button" onClick={() => goRoute(`repos/${owner}/${repo}`)}>
            {owner}/{repo}
          </button>
        </nav>
        <h1>
          {p.title} <span>#{p.number}</span>
        </h1>
        <p>
          <span className="rap-gh-state" data-state={state}>
            <Oi n={p.merged_at ? "merged" : p.state === "closed" ? "closed" : "pr"} s={14} />
            {state === "merged" ? "Merged" : state === "draft" ? "Draft" : state === "open" ? "Open" : "Closed"}
          </span>
          <span>
            <b>{p.user.login}</b> {p.merged_at ? "merged" : "wants to merge"} {p.commits} commit
            {p.commits === 1 ? "" : "s"} into <code>{p.base.ref}</code> from <code>{p.head.label}</code>
          </span>
          <span className="rap-cr-actions">
            <button
              type="button"
              className="rap-gh-btn"
              onClick={() => goRoute(`repos/${owner}/${repo}/pull/${number}`)}
            >
              <Oi n="comment" s={13} /> Conversation
            </button>
            <a className="rap-gh-btn" href={p.html_url} target="_blank" rel="noopener noreferrer">
              <Oi n="external" s={13} /> Open on GitHub
            </a>
          </span>
        </p>
      </header>
      <PullFiles owner={owner} repo={repo} number={number} title={p.title} body={p.body} htmlUrl={p.html_url} />
    </div>
  );
}

const LANGS = ["python", "typescript", "javascript", "go", "rust", "java", "sql"];
const SEV: Record<string, string> = { critical: "high", high: "high", warning: "mid", medium: "mid" };

function PasteReview() {
  const [task, setTask] = useState("");
  const [code, setCode] = useState("");
  const [lang, setLang] = useState("python");
  const [state, setState] = useState<"idle" | "run" | "done">("idle");
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState("");
  const gutter = useRef<HTMLDivElement>(null);
  const report = useRef<HTMLElement>(null);
  const lines = Math.max(1, code.split("\n").length);
  const start = async () => {
    if (!code.trim()) {
      setErr("Paste the code to review first.");
      return;
    }
    setErr("");
    setState("run");
    try {
      const res = await api.post("/quality/review-code", {
        task_description: task.trim(),
        code_snippet: code,
        language: lang,
      });
      setR(res.data);
      setState("done");
      // On phones the report sits below the editor: bring it into view.
      if (window.matchMedia?.("(max-width: 900px)").matches)
        requestAnimationFrame(() => report.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (e) {
      setErr(extractErrorMessage(e, "The AI review is unavailable right now. Please try again shortly."));
      setState(r ? "done" : "idle");
    }
  };
  const exportReport = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: "application/json" }));
    a.download = "code-review.json";
    a.click();
  };
  const findings: any[] = r?.line_comments ?? [];
  return (
    <div className="rap-cr-paste">
      <section className="rap-cr-editor" aria-label="Code">
        <div className="rap-cr-tools">
          <input
            aria-label="What should it do? (optional)"
            placeholder="What should it do? (optional)"
            value={task}
            onChange={(e) => setTask(e.target.value)}
          />
          <select aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value)}>
            {LANGS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <button
            type="button"
            className="rap-gh-btn is-primary"
            disabled={state === "run" || !code.trim()}
            onClick={() => void start()}
          >
            <Oi n="spark" s={14} />
            {state === "run" ? "Reviewing…" : "Run review"}
          </button>
        </div>
        {err && (r || !code.trim()) && (
          <p role="alert" className="rap-gh-error">
            {err}
          </p>
        )}
        <div className="rap-cr-area">
          <div ref={gutter} className="rap-gh-gutter" aria-hidden>
            {Array.from({ length: lines }, (_, i) => (
              <span key={i} className={cx(findings.some((f) => f.line === i + 1) && "is-flag")}>
                {i + 1}
              </span>
            ))}
          </div>
          <textarea
            aria-label="Code to review"
            spellCheck={false}
            placeholder="Paste code here…"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onScroll={(e) => {
              if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
            }}
          />
        </div>
      </section>
      <section ref={report} className="rap-cr-report" aria-label="Report">
        {state === "run" ? (
          <div className="rap-cr-empty">
            <span className="rap-cr-spin" aria-hidden />
            <b>Reviewing your code…</b>
            <p>Checking correctness, security and how easy it is to maintain.</p>
          </div>
        ) : !r && err && code.trim() ? (
          <div className="rap-cr-empty" role="alert">
            <Oi n="spark" s={28} />
            <b>The review didn’t run</b>
            <p>{err} Your code is still here.</p>
            <button type="button" className="rap-gh-btn is-primary" onClick={() => void start()}>
              Try again
            </button>
          </div>
        ) : !r ? (
          <div className="rap-cr-empty">
            <Oi n="spark" s={28} />
            <b>Paste code, then Run review</b>
            <p>You get a score, findings on their lines and suggested fixes.</p>
          </div>
        ) : (
          <>
            <div className="rap-cr-score">
              <div className="rap-cr-ring" style={{ ["--p" as string]: `${r.overall_score}%` }}>
                <b>{r.overall_score}</b>
              </div>
              <div>
                <p>Overall quality</p>
                <b>
                  Grade {r.grade} · {String(r.verdict ?? "").replace(/_/g, " ")}
                </b>
              </div>
              <button type="button" className="rap-gh-btn" onClick={exportReport}>
                Export report
              </button>
            </div>
            <div className="rap-gh-aisum">
              <Oi n="spark" s={14} />
              <div>
                <p>{r.summary}</p>
              </div>
            </div>
            <h3>Findings ({findings.length})</h3>
            {findings.length ? (
              <ul className="rap-cr-findings">
                {findings.map((f, i) => (
                  <li key={i} data-sev={SEV[String(f.severity).toLowerCase()] ?? "low"}>
                    <span>{f.severity}</span>
                    <p>{f.comment}</p>
                    {f.line != null && <code>line {f.line}</code>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rap-gh-note">No line-level findings.</p>
            )}
            {!!r.security_flags?.length && (
              <>
                <h3>Security flags</h3>
                <ul className="rap-cr-list is-risk">
                  {r.security_flags.map((f: string) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </>
            )}
            {!!r.suggestions?.length && (
              <>
                <h3>Suggestions</h3>
                <ul className="rap-cr-list">
                  {r.suggestions.map((s: string) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </>
            )}
            {Object.entries(r.complexity_analysis ?? {}).some(([, v]) => v) && (
              <>
                <h3>Complexity</h3>
                <dl className="rap-cr-dl">
                  {Object.entries(r.complexity_analysis)
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt>{k.replace(/_/g, " ")}</dt>
                        <dd>{String(v)}</dd>
                      </div>
                    ))}
                </dl>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
