import { useEffect, useState, type ReactNode } from "react";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { goRoute, safeHref, useApi } from "../live";
import { cx } from "../rap_kit";
import {
  ago,
  count,
  decodeContent,
  parseRepo,
  recentRepos,
  rememberRepo,
  setRelay,
  size,
  useGh,
  type GhStatus,
} from "./api";
import { CodeView } from "./code";
import { Oi, langColor } from "./icons";
import { Markdown } from "./markdown";
import { Diff, PullFiles, type GhFile } from "./review";

/* GitHub inside Workspace: find a repository, then read its code, README, commits, branches, pull requests
 * and issues. Addresses look like GitHub's: #repos/owner/name/tree/branch/path, /blob/…, /commits/…,
 * /commit/sha, /pulls, /pull/7, /issues, /issue/3. */

type User = { login: string; avatar_url: string };
type Repo = {
  full_name: string;
  name: string;
  owner: User;
  description: string | null;
  private: boolean;
  fork: boolean;
  html_url: string;
  homepage: string | null;
  default_branch: string;
  stargazers_count: number;
  forks_count: number;
  subscribers_count?: number;
  watchers_count: number;
  open_issues_count: number;
  language: string | null;
  topics?: string[];
  license?: { name: string; spdx_id: string } | null;
  pushed_at: string;
  updated_at: string;
  archived?: boolean;
};
type Entry = { name: string; path: string; type: "file" | "dir" | "symlink" | "submodule"; size: number };
type Blob = { name: string; path: string; size: number; content?: string; encoding?: string; html_url: string };
type Commit = {
  sha: string;
  html_url: string;
  commit: { message: string; author: { name: string; date: string } };
  author: User | null;
  stats?: { additions: number; deletions: number };
  files?: GhFile[];
};
type Label = { name: string; color: string };
type Issue = {
  number: number;
  title: string;
  state: "open" | "closed";
  user: User;
  created_at: string;
  closed_at: string | null;
  comments: number;
  labels: Label[];
  body: string | null;
  pull_request?: unknown;
  html_url: string;
};
type Pull = Issue & {
  merged_at: string | null;
  draft?: boolean;
  head: { ref: string; label: string };
  base: { ref: string };
  commits?: number;
  changed_files?: number;
  additions?: number;
  deletions?: number;
};
type Note = { id: number; user: User; body: string; created_at: string };

/** The parts of a #repos address. */
function readPath() {
  const parts = window.location.hash
    .slice(1)
    .split("?")[0]
    .split("/")
    .slice(1)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  const [owner, repo, view = "", ...rest] = parts;
  return { owner, repo, view, rest };
}
const go = (...parts: (string | number)[]) =>
  goRoute(["repos", ...parts.map((p) => encodeURIComponent(String(p)))].join("/"));

function Avatar({ u, s = 20 }: { u?: User | null; s?: number }) {
  const src = u ? safeHref(`${u.avatar_url}${u.avatar_url.includes("?") ? "&" : "?"}s=${s * 2}`) : null;
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="rap-gh-av" src={src} alt="" width={s} height={s} referrerPolicy="no-referrer" />
  ) : (
    <span className="rap-gh-av" style={{ width: s, height: s }} aria-hidden />
  );
}
function Loading({ text = "Loading…" }: { text?: string }) {
  return <p className="rap-gh-loading">{text}</p>;
}
function Failed({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div className="rap-gh-error" role="alert">
      <p>{error.message}</p>
      {retry && (
        <button type="button" className="rap-gh-btn" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
function StateBadge({ item }: { item: Issue | Pull }) {
  const pull = "head" in item || !!item.pull_request;
  const merged = "merged_at" in item && !!item.merged_at;
  const state = merged ? "merged" : item.state === "open" && "draft" in item && item.draft ? "draft" : item.state;
  return (
    <span className="rap-gh-state" data-state={state}>
      <Oi n={merged ? "merged" : pull ? "pr" : state === "closed" ? "closed" : "issue"} s={14} />
      {state === "merged" ? "Merged" : state === "draft" ? "Draft" : state === "open" ? "Open" : "Closed"}
    </span>
  );
}
function Labels({ labels }: { labels: Label[] }) {
  return (
    <>
      {labels.map((l) => (
        <span key={l.name} className="rap-gh-label" style={{ ["--c" as string]: `#${l.color}` }}>
          {l.name}
        </span>
      ))}
    </>
  );
}

export function GitHub() {
  const { user } = useAuth();
  const status = useApi<GhStatus>(user ? "/github/status" : null);
  const connected = !!status.data?.connected;
  const ready = !user || !!status.data || !!status.error;
  setRelay(connected);
  const [where, setWhere] = useState(readPath);
  useEffect(() => {
    const f = () => setWhere(readPath());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  if (!ready) return <Loading />;
  return (
    <div className="rap-gh">
      {where.owner && where.repo ? (
        <RepoPage key={`${where.owner}/${where.repo}`} {...where} />
      ) : (
        <Home status={status.data} failed={!!status.error && !status.data} reloadStatus={status.reload} />
      )}
    </div>
  );
}

/* ---------- Home ---------- */

function Home({ status, failed, reloadStatus }: { status?: GhStatus; failed: boolean; reloadStatus: () => void }) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState("");
  const [msg, setMsg] = useState("");
  const [filter, setFilter] = useState("");
  const mine = useGh<Repo[]>(status?.connected ? "user/repos" : null, { per_page: 50, sort: "pushed" });
  const found = useGh<{ total_count: number; items: Repo[] }>(search ? "search/repositories" : null, {
    q: search,
    per_page: 20,
  });
  const top = useGh<{ items: Repo[] }>(search ? null : "search/repositories", {
    q: "stars:>20000 pushed:>2026-01-01",
    sort: "stars",
    per_page: 12,
  });
  const recent = recentRepos();
  const openRepo = (text: string) => {
    const r = parseRepo(text);
    if (!r) return setMsg("Enter a repository as owner/name, or paste its github.com address.");
    setMsg("");
    if (r.pull) goRoute(`quality/${r.owner}/${r.repo}/${r.pull}`);
    else go(r.owner, r.repo);
  };
  const side = status?.connected ? (mine.data ?? []) : [];
  return (
    <div className="rap-gh-home">
      <aside className="rap-gh-left" aria-label="Your repositories">
        <div className="rap-gh-who">
          <span className="rap-gh-mark" aria-hidden>
            <Oi n="code" s={18} />
          </span>
          <b>{status?.connected ? `@${status.login}` : "GitHub"}</b>
        </div>
        <h2>{status?.connected ? "Your repositories" : "Recently viewed"}</h2>
        <input
          aria-label="Find a repository"
          placeholder="Find a repository…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {mine.error && <Failed error={mine.error} retry={mine.reload} />}
        <ul>
          {(status?.connected ? side.map((r) => r.full_name) : recent)
            .filter((n) => n.toLowerCase().includes(filter.toLowerCase()))
            .map((n) => (
              <li key={n}>
                <button type="button" onClick={() => openRepo(n)}>
                  <Oi n="repo" s={14} />
                  <span>{n}</span>
                  {side.find((r) => r.full_name === n)?.private && <i>Private</i>}
                </button>
              </li>
            ))}
        </ul>
        {!status?.connected && !recent.length && <p className="rap-gh-hint">Repositories you open appear here.</p>}
      </aside>

      <main className="rap-gh-feed">
        <h1>GitHub</h1>
        <form
          className="rap-gh-search"
          onSubmit={(e) => {
            e.preventDefault();
            const t = q.trim();
            if (!t) return;
            if (parseRepo(t) && (t.includes("/") || t.includes("github.com"))) openRepo(t);
            else setSearch(t);
          }}
        >
          <Oi n="search" s={16} />
          <input
            aria-label="Search or open a repository"
            placeholder="Search GitHub, or type owner/name"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="rap-gh-btn"
              onClick={() => {
                setSearch("");
                setQ("");
              }}
            >
              Clear
            </button>
          )}
          <button type="submit" className="rap-gh-btn is-primary">
            Search
          </button>
        </form>
        {msg && <p className="rap-gh-error">{msg}</p>}
        <section aria-label={search ? "Search results" : "Popular repositories"}>
          <h2>
            {search
              ? found.data
                ? `${found.data.total_count.toLocaleString()} repositories for “${search}”`
                : `Searching for “${search}”…`
              : "Most starred repositories updated this year"}
          </h2>
          {(search ? found.error : top.error) && (
            <Failed error={(search ? found.error : top.error)!} retry={search ? found.reload : top.reload} />
          )}
          {(search ? found.loading : top.loading) && <Loading />}
          <ul className="rap-gh-cards">
            {((search ? found.data?.items : top.data?.items) ?? []).map((r) => (
              <RepoCard key={r.full_name} r={r} />
            ))}
          </ul>
        </section>
      </main>

      <aside className="rap-gh-right" aria-label="GitHub account">
        <section className="rap-gh-box">
          <h2>Your GitHub account</h2>
          {failed ? (
            <>
              <p>Couldn’t check your GitHub connection. Public repositories still open.</p>
              <button type="button" className="rap-gh-btn" onClick={reloadStatus}>
                Try again
              </button>
            </>
          ) : status?.connected ? (
            <>
              <p>
                Connected as <b>@{status.login}</b>.{" "}
                {status.private_access ? "Private repositories are included." : "Public repositories only."}
              </p>
              <Disconnect onDone={reloadStatus} />
            </>
          ) : status?.configured ? (
            <>
              <p>Connect GitHub to see your own repositories, including private ones, and read more often.</p>
              <Connect />
            </>
          ) : (
            <p>
              Public repositories open without signing in. Signing in with GitHub isn’t set up on this server yet, so
              private repositories can’t be opened.
            </p>
          )}
        </section>
        <section className="rap-gh-box">
          <h2>Review a pull request</h2>
          <p>Paste a pull request address to read its changes, comment on lines and run the AI review.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              openRepo(open);
            }}
          >
            <input
              aria-label="Pull request address"
              placeholder="https://github.com/owner/name/pull/1"
              value={open}
              onChange={(e) => setOpen(e.target.value)}
            />
            <button type="submit" className="rap-gh-btn">
              Open
            </button>
          </form>
        </section>
        <section className="rap-gh-box">
          <h2>How reading works</h2>
          <p>
            Your browser reads public repositories straight from GitHub. GitHub allows 60 reads an hour without signing
            in{status?.connected ? "; with your connection the limit is much higher" : ""}.
          </p>
        </section>
      </aside>
    </div>
  );
}

function Connect() {
  const [err, setErr] = useState("");
  const start = async (access: "public" | "private") => {
    try {
      const r = await api.post<{ authorize_url: string }>(`/github/connect?access=${access}`);
      const href = safeHref(r.data.authorize_url);
      if (href && new URL(href).hostname === "github.com") window.location.assign(href);
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t start the GitHub connection."));
    }
  };
  return (
    <div className="rap-gh-row">
      <button type="button" className="rap-gh-btn is-primary" onClick={() => void start("public")}>
        Connect GitHub
      </button>
      <button type="button" className="rap-gh-btn" onClick={() => void start("private")}>
        Include private repos
      </button>
      {err && <p className="rap-gh-error">{err}</p>}
    </div>
  );
}
function Disconnect({ onDone }: { onDone: () => void }) {
  const [err, setErr] = useState("");
  return (
    <>
      <button
        type="button"
        className="rap-gh-btn"
        onClick={async () => {
          try {
            await api.delete("/github/connection");
            onDone();
          } catch (e) {
            setErr(extractErrorMessage(e, "Couldn’t disconnect GitHub. Try again."));
          }
        }}
      >
        Disconnect
      </button>
      {err && (
        <p role="alert" className="rap-gh-error">
          {err}
        </p>
      )}
    </>
  );
}

function RepoCard({ r }: { r: Repo }) {
  return (
    <li className="rap-gh-card">
      <button type="button" onClick={() => go(r.owner.login, r.name)}>
        <span className="rap-gh-card-head">
          <Avatar u={r.owner} s={20} />
          <b>{r.full_name}</b>
          {r.private && <i>Private</i>}
        </span>
        {r.description && <span className="rap-gh-desc">{r.description}</span>}
        <span className="rap-gh-facts">
          {r.language && (
            <span>
              <i className="rap-gh-dot" style={{ background: langColor(r.language) }} />
              {r.language}
            </span>
          )}
          <span>
            <Oi n="star" s={13} />
            {count(r.stargazers_count)}
          </span>
          <span>
            <Oi n="fork" s={13} />
            {count(r.forks_count)}
          </span>
          <span>Updated {ago(r.pushed_at)}</span>
        </span>
      </button>
    </li>
  );
}

/* ---------- One repository ---------- */

const TABS: [string, string, string][] = [
  ["", "Code", "code"],
  ["issues", "Issues", "issue"],
  ["pulls", "Pull requests", "pr"],
  ["commits", "Commits", "history"],
];

function RepoPage({ owner, repo, view, rest }: { owner: string; repo: string; view: string; rest: string[] }) {
  const info = useGh<Repo>(`repos/${owner}/${repo}`);
  const r = info.data;
  useEffect(() => {
    if (r) rememberRepo(r.full_name);
  }, [r]);
  if (info.error)
    return (
      <div className="rap-gh-page">
        <button type="button" className="rap-gh-back" onClick={() => go()}>
          ← GitHub
        </button>
        <Failed error={info.error} retry={info.reload} />
      </div>
    );
  if (!r) return <Loading text="Opening the repository…" />;
  const tab = view === "issue" ? "issues" : view === "pull" ? "pulls" : view === "commit" ? "commits" : view;
  const active = ["issues", "pulls", "commits"].includes(tab) ? tab : "";
  return (
    <div className="rap-gh-repo">
      <header className="rap-gh-repohead">
        <div className="rap-gh-title">
          <Oi n="repo" s={18} />
          <button type="button" onClick={() => go()}>
            GitHub
          </button>
          <span>/</span>
          <b>{r.owner.login}</b>
          <span>/</span>
          <button type="button" className="is-name" onClick={() => go(owner, repo)}>
            {r.name}
          </button>
          <i>{r.private ? "Private" : r.archived ? "Public archive" : "Public"}</i>
          <div className="rap-gh-counts">
            <span title="Watchers">
              <Oi n="eye" s={14} /> Watch <b>{count(r.subscribers_count ?? r.watchers_count)}</b>
            </span>
            <span title="Forks">
              <Oi n="fork" s={14} /> Fork <b>{count(r.forks_count)}</b>
            </span>
            <span title="Stars">
              <Oi n="star" s={14} /> Star <b>{count(r.stargazers_count)}</b>
            </span>
            <a className="rap-gh-btn" href={r.html_url} target="_blank" rel="noopener noreferrer">
              <Oi n="external" s={13} /> Open on GitHub
            </a>
          </div>
        </div>
        <nav aria-label="Repository" className="rap-gh-tabs">
          {TABS.map(([k, label, icon]) => (
            <button
              key={k}
              type="button"
              aria-current={active === k ? "page" : undefined}
              onClick={() => go(owner, repo, ...(k ? [k] : []))}
            >
              <Oi n={icon} s={15} />
              {label}
            </button>
          ))}
        </nav>
      </header>
      <div className="rap-gh-page">
        {view === "pulls" ? (
          <ItemList kind="pulls" r={r} />
        ) : view === "issues" ? (
          <ItemList kind="issues" r={r} />
        ) : view === "pull" ? (
          <PullPage r={r} number={Number(rest[0])} tab={rest[1] === "files" ? "files" : "talk"} />
        ) : view === "issue" ? (
          <IssuePage r={r} number={Number(rest[0])} />
        ) : view === "commits" ? (
          <Commits r={r} branch={rest[0] || r.default_branch} />
        ) : view === "commit" ? (
          <CommitPage r={r} sha={rest[0]} />
        ) : view === "blob" ? (
          <BlobPage r={r} ref_={rest[0] || r.default_branch} path={rest.slice(1).join("/")} />
        ) : (
          <CodeTab
            r={r}
            ref_={view === "tree" ? rest[0] || r.default_branch : r.default_branch}
            path={view === "tree" ? rest.slice(1).join("/") : ""}
          />
        )}
      </div>
    </div>
  );
}

function Branches({ r, value, onPick }: { r: Repo; value: string; onPick: (b: string) => void }) {
  const list = useGh<{ name: string }[]>(`repos/${r.full_name}/branches`, { per_page: 100 });
  const names = list.data?.map((b) => b.name) ?? [value];
  return (
    <label className="rap-gh-branch">
      <Oi n="branch" s={14} />
      <span className="sr-only">Branch</span>
      <select value={value} onChange={(e) => onPick(e.target.value)}>
        {(names.includes(value) ? names : [value, ...names]).map((b) => (
          <option key={b}>{b}</option>
        ))}
      </select>
    </label>
  );
}

function Crumbs({ r, ref_, path }: { r: Repo; ref_: string; path: string }) {
  const parts = path ? path.split("/") : [];
  return (
    <nav aria-label="Folder" className="rap-gh-crumbs">
      <button type="button" onClick={() => go(r.owner.login, r.name, "tree", ref_)}>
        {r.name}
      </button>
      {parts.map((p, i) => (
        <span key={i}>
          /
          {i === parts.length - 1 ? (
            <b>{p}</b>
          ) : (
            <button type="button" onClick={() => go(r.owner.login, r.name, "tree", ref_, ...parts.slice(0, i + 1))}>
              {p}
            </button>
          )}
        </span>
      ))}
    </nav>
  );
}

function LastCommit({ r, ref_, path }: { r: Repo; ref_: string; path: string }) {
  const last = useGh<Commit[]>(`repos/${r.full_name}/commits`, { sha: ref_, per_page: 1, ...(path ? { path } : {}) });
  const c = last.data?.[0];
  if (!c) return <div className="rap-gh-last">{last.error ? "" : "…"}</div>;
  return (
    <div className="rap-gh-last">
      <Avatar u={c.author} s={22} />
      <b>{c.author?.login ?? c.commit.author.name}</b>
      <button type="button" className="rap-gh-msg" onClick={() => go(r.owner.login, r.name, "commit", c.sha)}>
        {c.commit.message.split("\n")[0]}
      </button>
      <code>{c.sha.slice(0, 7)}</code>
      <span>{ago(c.commit.author.date)}</span>
      <button type="button" className="rap-gh-btn" onClick={() => go(r.owner.login, r.name, "commits", ref_)}>
        <Oi n="history" s={14} /> History
      </button>
    </div>
  );
}

function CodeTab({ r, ref_, path }: { r: Repo; ref_: string; path: string }) {
  const list = useGh<Entry[] | Blob>(`repos/${r.full_name}/contents/${path}`, { ref: ref_ });
  const entries = Array.isArray(list.data)
    ? [...list.data].sort(
        (a, b) => (a.type === "dir" ? 0 : 1) - (b.type === "dir" ? 0 : 1) || a.name.localeCompare(b.name),
      )
    : [];
  const readme = entries.find((e) => /^readme(\.(md|markdown|txt|rst))?$/i.test(e.name));
  return (
    <div className={cx("rap-gh-code-tab", path && "is-deep")}>
      <div className="rap-gh-main">
        <div className="rap-gh-toolbar">
          <Branches
            r={r}
            value={ref_}
            onPick={(b) => go(r.owner.login, r.name, "tree", b, ...(path ? path.split("/") : []))}
          />
          {path && <Crumbs r={r} ref_={ref_} path={path} />}
        </div>
        <div className="rap-gh-box is-flush">
          <LastCommit r={r} ref_={ref_} path={path} />
          {list.error ? (
            <Failed error={list.error} retry={list.reload} />
          ) : !list.data ? (
            <Loading />
          ) : (
            <table className="rap-gh-tree">
              <tbody>
                {path && (
                  <tr>
                    <td colSpan={2}>
                      <button
                        type="button"
                        onClick={() => go(r.owner.login, r.name, "tree", ref_, ...path.split("/").slice(0, -1))}
                      >
                        <Oi n="dir" s={16} /> ..
                      </button>
                    </td>
                  </tr>
                )}
                {entries.map((e) => (
                  <tr key={e.path}>
                    <td>
                      <button
                        type="button"
                        onClick={() =>
                          go(r.owner.login, r.name, e.type === "dir" ? "tree" : "blob", ref_, ...e.path.split("/"))
                        }
                      >
                        <Oi n={e.type === "dir" ? "dir" : "file"} s={16} c={e.type === "dir" ? "is-dir" : undefined} />
                        {e.name}
                      </button>
                    </td>
                    <td>{e.type === "file" ? size(e.size) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {readme && <Readme r={r} ref_={ref_} entry={readme} />}
      </div>
      {!path && <About r={r} />}
    </div>
  );
}

function Readme({ r, ref_, entry }: { r: Repo; ref_: string; entry: Entry }) {
  const file = useGh<Blob>(`repos/${r.full_name}/contents/${entry.path}`, { ref: ref_ });
  const text = file.data?.content ? decodeContent(file.data.content) : null;
  const dir = entry.path.split("/").slice(0, -1).join("/");
  return (
    <section className="rap-gh-box rap-gh-readme" aria-label="README">
      <header>
        <Oi n="book" s={16} /> {entry.name}
      </header>
      {file.error ? (
        <Failed error={file.error} />
      ) : text === null ? (
        <Loading />
      ) : /\.(md|markdown)$/i.test(entry.name) ? (
        <Markdown text={text} base={{ owner: r.owner.login, repo: r.name, ref: ref_, dir }} />
      ) : (
        <pre>{text}</pre>
      )}
    </section>
  );
}

function About({ r }: { r: Repo }) {
  const langs = useGh<Record<string, number>>(`repos/${r.full_name}/languages`);
  const total = Object.values(langs.data ?? {}).reduce((a, b) => a + b, 0);
  const home = r.homepage ? safeHref(r.homepage) : null;
  return (
    <aside className="rap-gh-about" aria-label="About">
      <h2>About</h2>
      <p>{r.description || "No description."}</p>
      {home && (
        <a href={home} target="_blank" rel="noopener noreferrer" className="rap-gh-home-link">
          <Oi n="link" s={14} /> {home.replace(/^https?:\/\//, "").replace(/\/$/, "")}
        </a>
      )}
      {!!r.topics?.length && (
        <div className="rap-gh-topics">
          {r.topics.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
      )}
      <ul>
        {r.license && (
          <li>
            <Oi n="law" s={14} />{" "}
            {r.license.spdx_id && r.license.spdx_id !== "NOASSERTION" ? r.license.spdx_id : r.license.name}
          </li>
        )}
        <li>
          <Oi n="star" s={14} /> <b>{count(r.stargazers_count)}</b> stars
        </li>
        <li>
          <Oi n="eye" s={14} /> <b>{count(r.subscribers_count ?? r.watchers_count)}</b> watching
        </li>
        <li>
          <Oi n="fork" s={14} /> <b>{count(r.forks_count)}</b> forks
        </li>
        <li>
          <Oi n="history" s={14} /> Updated {ago(r.pushed_at)}
        </li>
      </ul>
      {total > 0 && (
        <>
          <h2>Languages</h2>
          <div className="rap-gh-langbar" aria-hidden>
            {Object.entries(langs.data!).map(([l, n]) => (
              <i key={l} style={{ width: `${(n / total) * 100}%`, background: langColor(l) }} />
            ))}
          </div>
          <ul className="rap-gh-langs">
            {Object.entries(langs.data!)
              .slice(0, 8)
              .map(([l, n]) => (
                <li key={l}>
                  <i className="rap-gh-dot" style={{ background: langColor(l) }} />
                  <b>{l}</b> {((n / total) * 100).toFixed(1)}%
                </li>
              ))}
          </ul>
        </>
      )}
    </aside>
  );
}

function BlobPage({ r, ref_, path }: { r: Repo; ref_: string; path: string }) {
  const file = useGh<Blob>(`repos/${r.full_name}/contents/${path}`, { ref: ref_ });
  const [raw, setRaw] = useState(false);
  const text = file.data?.content ? decodeContent(file.data.content) : undefined;
  const md = /\.(md|markdown)$/i.test(path);
  const lines = text ? text.replace(/\n$/, "").split("\n").length : 0;
  return (
    <div className="rap-gh-main">
      <div className="rap-gh-toolbar">
        <Branches r={r} value={ref_} onPick={(b) => go(r.owner.login, r.name, "blob", b, ...path.split("/"))} />
        <Crumbs r={r} ref_={ref_} path={path} />
      </div>
      <div className="rap-gh-box is-flush">
        <LastCommit r={r} ref_={ref_} path={path} />
        <div className="rap-gh-filebar">
          {md && (
            <div role="group" aria-label="Show">
              <button type="button" aria-pressed={!raw} onClick={() => setRaw(false)}>
                Preview
              </button>
              <button type="button" aria-pressed={raw} onClick={() => setRaw(true)}>
                Code
              </button>
            </div>
          )}
          <span>
            {text !== undefined && text !== null ? `${lines} lines · ` : ""}
            {size(file.data?.size)}
          </span>
          {file.data && (
            <a className="rap-gh-btn" href={file.data.html_url} target="_blank" rel="noopener noreferrer">
              <Oi n="external" s={13} /> Open on GitHub
            </a>
          )}
        </div>
        {file.error ? (
          <Failed error={file.error} retry={file.reload} />
        ) : !file.data ? (
          <Loading />
        ) : text === null ? (
          <p className="rap-gh-note">This is a binary file, so it isn’t shown here.</p>
        ) : text === undefined ? (
          <p className="rap-gh-note">This file is too large to show here. Open it on GitHub.</p>
        ) : md && !raw ? (
          <div className="rap-gh-readme">
            <Markdown
              text={text}
              base={{ owner: r.owner.login, repo: r.name, ref: ref_, dir: path.split("/").slice(0, -1).join("/") }}
            />
          </div>
        ) : (
          <CodeView text={text} path={path} />
        )}
      </div>
    </div>
  );
}

function Commits({ r, branch }: { r: Repo; branch: string }) {
  const [page, setPage] = useState(1);
  const list = useGh<Commit[]>(`repos/${r.full_name}/commits`, { sha: branch, per_page: 30, page });
  const days: [string, Commit[]][] = [];
  for (const c of list.data ?? []) {
    const d = new Date(c.commit.author.date).toLocaleDateString(undefined, { dateStyle: "long" });
    if (days.at(-1)?.[0] === d) days.at(-1)![1].push(c);
    else days.push([d, [c]]);
  }
  return (
    <div className="rap-gh-main">
      <div className="rap-gh-toolbar">
        <Branches r={r} value={branch} onPick={(b) => go(r.owner.login, r.name, "commits", b)} />
      </div>
      {list.error && <Failed error={list.error} retry={list.reload} />}
      {list.loading && <Loading />}
      {days.map(([day, cs]) => (
        <section key={day} className="rap-gh-day">
          <h2>
            <Oi n="commit" s={16} /> Commits on {day}
          </h2>
          <ul className="rap-gh-box is-flush rap-gh-rows">
            {cs.map((c) => (
              <li key={c.sha}>
                <div>
                  <button
                    type="button"
                    className="rap-gh-msg"
                    onClick={() => go(r.owner.login, r.name, "commit", c.sha)}
                  >
                    {c.commit.message.split("\n")[0]}
                  </button>
                  <small>
                    <Avatar u={c.author} s={16} /> <b>{c.author?.login ?? c.commit.author.name}</b> committed{" "}
                    {ago(c.commit.author.date)}
                  </small>
                </div>
                <code>{c.sha.slice(0, 7)}</code>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="rap-gh-pager">
        <button type="button" className="rap-gh-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>
          Newer
        </button>
        <button
          type="button"
          className="rap-gh-btn"
          disabled={(list.data?.length ?? 0) < 30}
          onClick={() => setPage(page + 1)}
        >
          Older
        </button>
      </div>
    </div>
  );
}

function FileDiffs({ files }: { files: GhFile[] }) {
  return (
    <div className="rap-gh-changes">
      {files.map((f) => (
        <section key={f.filename} className="rap-gh-file">
          <header>
            <span className="rap-gh-stat">
              <b className="is-add">+{f.additions}</b> <b className="is-del">−{f.deletions}</b>
            </span>
            <b className="rap-gh-path">{f.filename}</b>
          </header>
          <Diff file={f} />
        </section>
      ))}
    </div>
  );
}

function CommitPage({ r, sha }: { r: Repo; sha: string }) {
  const c = useGh<Commit>(`repos/${r.full_name}/commits/${sha}`);
  if (c.error) return <Failed error={c.error} retry={c.reload} />;
  if (!c.data) return <Loading />;
  const [first, ...more] = c.data.commit.message.split("\n");
  return (
    <div className="rap-gh-main">
      <div className="rap-gh-box rap-gh-commit">
        <h1>{first}</h1>
        {more.join("\n").trim() && <pre>{more.join("\n").trim()}</pre>}
        <p>
          <Avatar u={c.data.author} s={20} /> <b>{c.data.author?.login ?? c.data.commit.author.name}</b> committed{" "}
          {ago(c.data.commit.author.date)} · <code>{c.data.sha.slice(0, 7)}</code>
          {c.data.stats && (
            <>
              {" "}
              · <b className="is-add">+{c.data.stats.additions}</b> <b className="is-del">−{c.data.stats.deletions}</b>
            </>
          )}
        </p>
      </div>
      <FileDiffs files={c.data.files ?? []} />
    </div>
  );
}

function ItemList({ kind, r }: { kind: "pulls" | "issues"; r: Repo }) {
  const [state, setState] = useState<"open" | "closed">("open");
  const [page, setPage] = useState(1);
  const list = useGh<(Issue | Pull)[]>(`repos/${r.full_name}/${kind}`, { state, per_page: 30, page });
  // The issues list also returns pull requests; they have their own tab.
  const rows = (list.data ?? []).filter((x) => kind === "pulls" || !("pull_request" in x && x.pull_request));
  const pull = kind === "pulls";
  return (
    <div className="rap-gh-main">
      <div className="rap-gh-box is-flush">
        <div className="rap-gh-listhead" role="group" aria-label="State">
          {(["open", "closed"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={state === s}
              onClick={() => {
                setState(s);
                setPage(1);
              }}
            >
              <Oi n={s === "open" ? (pull ? "pr" : "issue") : "closed"} s={15} />
              {s === "open" ? "Open" : "Closed"}
            </button>
          ))}
        </div>
        {list.error && <Failed error={list.error} retry={list.reload} />}
        {list.loading && <Loading />}
        {list.data && !rows.length && (
          <p className="rap-gh-note">
            No {state} {pull ? "pull requests" : "issues"}.
          </p>
        )}
        <ul className="rap-gh-rows">
          {rows.map((x) => (
            <li key={x.number}>
              <StateIcon item={x} />
              <div>
                <button
                  type="button"
                  className="rap-gh-msg"
                  onClick={() => go(r.owner.login, r.name, pull ? "pull" : "issue", x.number)}
                >
                  {x.title}
                </button>
                <Labels labels={x.labels} />
                <small>
                  #{x.number} {x.state === "open" ? `opened ${ago(x.created_at)}` : `closed ${ago(x.closed_at)}`} by{" "}
                  {x.user.login}
                  {"draft" in x && x.draft ? " · Draft" : ""}
                </small>
              </div>
              {x.comments > 0 && (
                <span className="rap-gh-ccount">
                  <Oi n="comment" s={14} /> {x.comments}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="rap-gh-pager">
        <button type="button" className="rap-gh-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        <button
          type="button"
          className="rap-gh-btn"
          disabled={(list.data?.length ?? 0) < 30}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
function StateIcon({ item }: { item: Issue | Pull }) {
  const pull = "head" in item;
  const merged = pull && !!(item as Pull).merged_at;
  const state = merged ? "merged" : item.state;
  return (
    <span className="rap-gh-sicon" data-state={state} aria-label={state}>
      <Oi n={merged ? "merged" : pull ? "pr" : state === "closed" ? "closed" : "issue"} s={16} />
    </span>
  );
}

function Thread({ r, item, notes }: { r: Repo; item: Issue; notes: Note[] }) {
  const base = { owner: r.owner.login, repo: r.name, ref: r.default_branch, dir: "" };
  const all: Note[] = [{ id: 0, user: item.user, body: item.body ?? "", created_at: item.created_at }, ...notes];
  return (
    <ol className="rap-gh-thread">
      {all.map((n) => (
        <li key={n.id}>
          <Avatar u={n.user} s={36} />
          <div className="rap-gh-box is-flush">
            <header>
              <b>{n.user.login}</b> commented {ago(n.created_at)}
            </header>
            <div className="rap-gh-body">
              {n.body.trim() ? (
                <Markdown text={n.body} base={base} />
              ) : (
                <p className="rap-gh-note">No description provided.</p>
              )}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

function ItemHead({ item, sub }: { item: Issue | Pull; sub: ReactNode }) {
  return (
    <header className="rap-gh-itemhead">
      <h1>
        {item.title} <span>#{item.number}</span>
      </h1>
      <p>
        <StateBadge item={item} />
        {sub}
      </p>
    </header>
  );
}

function IssuePage({ r, number }: { r: Repo; number: number }) {
  const item = useGh<Issue>(`repos/${r.full_name}/issues/${number}`);
  const notes = useGh<Note[]>(item.data?.comments ? `repos/${r.full_name}/issues/${number}/comments` : null, {
    per_page: 50,
  });
  if (item.error) return <Failed error={item.error} retry={item.reload} />;
  if (!item.data) return <Loading />;
  return (
    <div className="rap-gh-main is-wide">
      <ItemHead
        item={item.data}
        sub={
          <span>
            <b>{item.data.user.login}</b> opened this issue {ago(item.data.created_at)} · {item.data.comments} comments
          </span>
        }
      />
      <div className="rap-gh-split">
        <Thread r={r} item={item.data} notes={notes.data ?? []} />
        <aside className="rap-gh-meta-side">
          <h2>Labels</h2>
          {item.data.labels.length ? <Labels labels={item.data.labels} /> : <p>None yet</p>}
          <a className="rap-gh-btn" href={item.data.html_url} target="_blank" rel="noopener noreferrer">
            <Oi n="external" s={13} /> Reply on GitHub
          </a>
        </aside>
      </div>
    </div>
  );
}

function PullPage({ r, number, tab }: { r: Repo; number: number; tab: "talk" | "files" }) {
  const pr = useGh<Pull>(`repos/${r.full_name}/pulls/${number}`);
  const notes = useGh<Note[]>(pr.data?.comments ? `repos/${r.full_name}/issues/${number}/comments` : null, {
    per_page: 50,
  });
  if (pr.error) return <Failed error={pr.error} retry={pr.reload} />;
  if (!pr.data) return <Loading />;
  const p = pr.data;
  return (
    <div className="rap-gh-main is-wide">
      <ItemHead
        item={p}
        sub={
          <span>
            <b>{p.user.login}</b> {p.merged_at ? "merged" : "wants to merge"} {p.commits} commit
            {p.commits === 1 ? "" : "s"} into <code>{p.base.ref}</code> from <code>{p.head.label}</code>
          </span>
        }
      />
      <nav aria-label="Pull request" className="rap-gh-tabs is-sub">
        <button
          type="button"
          aria-current={tab === "talk" ? "page" : undefined}
          onClick={() => go(r.owner.login, r.name, "pull", number)}
        >
          <Oi n="comment" s={15} /> Conversation <b>{p.comments}</b>
        </button>
        <button
          type="button"
          aria-current={tab === "files" ? "page" : undefined}
          onClick={() => go(r.owner.login, r.name, "pull", number, "files")}
        >
          <Oi n="file" s={15} /> Files changed <b>{p.changed_files}</b>
        </button>
        <span className="rap-gh-stat">
          <b className="is-add">+{p.additions}</b> <b className="is-del">−{p.deletions}</b>
        </span>
        <button
          type="button"
          className="rap-gh-btn is-primary"
          onClick={() => goRoute(`quality/${r.owner.login}/${r.name}/${number}`)}
        >
          <Oi n="spark" s={14} /> Open in Code review
        </button>
      </nav>
      {tab === "files" ? (
        <PullFiles owner={r.owner.login} repo={r.name} number={number} title={p.title} body={p.body} />
      ) : (
        <div className="rap-gh-split">
          <Thread r={r} item={p} notes={notes.data ?? []} />
          <aside className="rap-gh-meta-side">
            <h2>Labels</h2>
            {p.labels.length ? <Labels labels={p.labels} /> : <p>None yet</p>}
            <a className="rap-gh-btn" href={p.html_url} target="_blank" rel="noopener noreferrer">
              <Oi n="external" s={13} /> Reply on GitHub
            </a>
          </aside>
        </div>
      )}
    </div>
  );
}
