import { demoUrl } from "@/lib/demoUrl";
import {
  BookmarkManager,
  BookmarksBar,
  DownloadsPanel,
  HistoryPanel,
  hostOf,
  useBookmarks,
  type Visit,
} from "./BrowserLibrary";
import { useEffect, useState } from "react";
import { Ic, cx } from "./rap_kit";
import api, { extractErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, timeAgo } from "./live";

const READING_LIST = "Reading list";
type BrowserTab = { id: number; stack: string[]; pos: number };
const RECENT_KEY = "rap-browser-recent";
const readRecent = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
};
const VERTICAL_KEY = "rap-browser-vertical";
type BrowserPanel = "history" | "downloads" | null;

/** Brave-style in-app browser: a tab strip (or vertical tabs), toolbar with a
 * pill omnibox and bookmark star, a bookmarks bar and manager, private history,
 * downloads saved into Files, a shields panel that states the protections in
 * force, and a new-tab page with recently visited sites. Pages load in a
 * sandboxed, no-referrer frame. */
export function Browser() {
  const { user } = useAuth();
  const marks = useBookmarks(!!user);
  const [panel, setPanel] = useState<BrowserPanel>(null);
  const [manager, setManager] = useState(false);
  const [visits, setVisits] = useState(0);
  const [vertical, setVertical] = useState(() => {
    try {
      return localStorage.getItem(VERTICAL_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleVertical = () => {
    setVertical(!vertical);
    try {
      localStorage.setItem(VERTICAL_KEY, vertical ? "0" : "1");
    } catch {}
  };
  const [tabs, setTabs] = useState<BrowserTab[]>([{ id: 1, stack: [], pos: -1 }]);
  const [active, setActive] = useState(1);
  const [address, setAddress] = useState("");
  const [err, setErr] = useState("");
  const [shields, setShields] = useState(false);
  const [reloads, setReloads] = useState(0);
  const [recent, setRecent] = useState<string[]>(() => (user ? [] : readRecent()));
  const [saving, setSaving] = useState(false);
  const tab = tabs.find((t) => t.id === active) ?? tabs[0];
  const current = tab.pos >= 0 ? tab.stack[tab.pos] : "";
  const update = (fn: (t: BrowserTab) => BrowserTab) => setTabs((ts) => ts.map((t) => (t.id === tab.id ? fn(t) : t)));
  const load = (raw: string) => {
    setPanel(null);
    setErr("");
    const url = demoUrl(raw);
    if (!url) {
      setErr("Only public websites can be opened. Enter an HTTPS address without credentials.");
      return;
    }
    setAddress(url);
    update((t) => ({ ...t, stack: [...t.stack.slice(0, t.pos + 1), url], pos: t.pos + 1 }));
    if (!user) {
      const next = [url, ...recent.filter((r) => r !== url)].slice(0, 8);
      setRecent(next);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {}
    } else
      api
        .post("/browser/history", { url, title: hostOf(url) })
        .then(() => setVisits((n) => n + 1))
        .catch(() => setErr("Couldn’t save this address to history."));
  };
  const step = (d: number) => {
    const n = tab.pos + d;
    if (n < 0 || n >= tab.stack.length) return;
    setErr("");
    setPanel(null);
    update((t) => ({ ...t, pos: n }));
    setAddress(tab.stack[n]);
  };
  const newTab = () => {
    const id = Math.max(...tabs.map((t) => t.id)) + 1;
    setTabs((ts) => [...ts, { id, stack: [], pos: -1 }]);
    setActive(id);
    setAddress("");
    setErr("");
    setPanel(null);
  };
  const closeTab = (id: number) => {
    if (tabs.length === 1) {
      setTabs([{ id, stack: [], pos: -1 }]);
      setAddress("");
      setErr("");
      setPanel(null);
      return;
    }
    const rest = tabs.filter((t) => t.id !== id);
    setTabs(rest);
    if (id === active) {
      const t = rest[rest.length - 1];
      setActive(t.id);
      setErr("");
      setPanel(null);
      setAddress(t.pos >= 0 ? t.stack[t.pos] : "");
    }
  };
  /** Words that are not an address search the web in a new browser tab: search pages refuse to be framed. */
  const submit = (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    if (!t.includes("://") && (/\s/.test(t) || !t.includes("."))) {
      setErr("");
      window.open(`https://duckduckgo.com/?q=${encodeURIComponent(t)}`, "_blank", "noopener,noreferrer");
      return;
    }
    load(t);
  };
  const marked = current ? marks.find(current) : undefined;
  const reading = marks.list.filter((b) => b.folder === READING_LIST);
  const inList = reading.some((b) => b.url === current);
  const save = async (readLater = false) => {
    setSaving(true);
    setErr("");
    try {
      if (readLater) {
        await api.post("/browser/bookmarks", { url: current, title: hostOf(current), folder: READING_LIST });
        marks.reload();
      } else await marks.toggle(current, hostOf(current));
    } catch (e) {
      setErr(extractErrorMessage(e, "Couldn’t update your bookmarks."));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className={cx("rap-bw", vertical && "is-vertical")}>
      <h1 className="sr-only">Browser</h1>
      <div role="group" aria-label="Browser tabs" className={vertical ? "rap-browser-vtabs" : "rap-browser-tabs"}>
        {tabs.map((t) => {
          const u = t.pos >= 0 ? t.stack[t.pos] : "";
          return (
            <div key={t.id} className={cx("rap-browser-tab", t.id === tab.id && "active")}>
              <button
                aria-pressed={t.id === tab.id}
                className="rap-bw-tabname"
                onClick={() => {
                  setActive(t.id);
                  setAddress(u);
                  setErr("");
                  setPanel(null);
                }}
              >
                <span className="rap-bw-fav" aria-hidden>
                  {u ? hostOf(u).slice(0, 1).toUpperCase() : <Ic n="globe" s={12} />}
                </span>
                <span>{u ? hostOf(u) : "New tab"}</span>
              </button>
              <button aria-label={`Close ${u ? hostOf(u) : "new tab"}`} onClick={() => closeTab(t.id)}>
                <Ic n="x" s={12} />
              </button>
            </div>
          );
        })}
        <button aria-label="New tab" className="rap-browser-new" onClick={newTab}>
          <Ic n="plus" s={16} />
        </button>
      </div>
      <div className="rap-browser-main">
        <form
          className="rap-bw-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            submit(address);
          }}
        >
          <button type="button" aria-label="Back" disabled={tab.pos <= 0} onClick={() => step(-1)}>
            <Ic n="right" s={18} c="rap-bw-flip" />
          </button>
          <button type="button" aria-label="Forward" disabled={tab.pos >= tab.stack.length - 1} onClick={() => step(1)}>
            <Ic n="right" s={18} />
          </button>
          <button type="button" aria-label="Reload" disabled={!current} onClick={() => setReloads((n) => n + 1)}>
            <svg
              aria-hidden
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Home"
            onClick={() => {
              update((t) => ({ ...t, stack: [...t.stack.slice(0, t.pos + 1), ""], pos: t.pos + 1 }));
              setAddress("");
              setErr("");
              setPanel(null);
              setErr("");
            }}
          >
            <Ic n="home" s={17} />
          </button>
          <div className="rap-browser-address">
            <span
              className={cx("rap-bw-site", current && address === current && "is-secure")}
              title={current && address === current ? "HTTPS address" : undefined}
            >
              <Ic n={current && address === current ? "lock" : "search"} s={14} />
            </span>
            <input
              aria-label="Address"
              placeholder="Search the web or enter an address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
            />
            {current && user && (
              <button
                type="button"
                aria-label={marked ? "Remove bookmark" : "Bookmark this page"}
                aria-pressed={!!marked}
                className={cx("rap-browser-icon", marked && "is-on")}
                disabled={saving || marks.loading || !!marks.error}
                onClick={() => save()}
              >
                <Ic n="star" s={16} />
              </button>
            )}
            <button
              type="button"
              aria-label="Shields"
              aria-expanded={shields}
              className={cx("rap-bw-shield", shields && "is-on")}
              onClick={() => setShields(!shields)}
            >
              <Ic n="shieldcheck" s={17} />
            </button>
          </div>
          <button type="submit" className="rap-bw-go" disabled={!address.trim()}>
            Go
          </button>
          {user &&
            (
              [
                ["history", "History", "history"],
                ["downloads", "Downloads", "download"],
              ] as const
            ).map(([k, label, icon]) => (
              <button
                key={k}
                type="button"
                aria-label={label}
                aria-pressed={panel === k}
                className={cx(panel === k && "is-on")}
                onClick={() => setPanel(panel === k ? null : k)}
              >
                <Ic n={icon} s={18} />
              </button>
            ))}
          <button
            type="button"
            aria-label="Vertical tabs"
            aria-pressed={vertical}
            className={cx(vertical && "is-on")}
            onClick={toggleVertical}
          >
            <Ic n="columns" s={18} />
          </button>
          {current && (
            <a className="rap-bw-out" href={current} target="_blank" rel="noopener noreferrer">
              <Ic n="external" s={15} /> Open in new tab
            </a>
          )}
        </form>
        {user && marks.error ? (
          <p role="alert" className="rap-bw-error">
            Couldn’t load bookmarks. <button onClick={marks.reload}>Retry</button>
          </p>
        ) : user && !marks.list.length && marks.loading ? (
          <p role="status" className="rap-bw-hint">
            Loading bookmarks…
          </p>
        ) : (
          user && <BookmarksBar bookmarks={marks.list} open={load} manage={() => setManager(true)} />
        )}
        {shields && (
          <section aria-label="Shields" className="rap-bw-shields">
            <p>
              <Ic n="shieldcheck" s={18} /> Shields are up for {current ? hostOf(current) : "every tab"}
            </p>
            <ul>
              {[
                ["Sandboxed page", "Pages run in a separate frame with limited permissions."],
                ["No referrer", "Sites don’t see which page you came from."],
                ["HTTPS only", "Plain HTTP and addresses with credentials are refused."],
                ["Public sites only", "Only public HTTPS addresses are accepted."],
              ].map(([t, d]) => (
                <li key={t}>
                  <Ic n="check" s={16} />
                  <span>
                    <b>{t}</b>
                    {d}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {err && (
          <p role="alert" className="rap-bw-error">
            {err}
          </p>
        )}
        <div className={cx("rap-browser-content", panel && "has-panel")}>
          <div className="rap-bw-view">
            {current ? (
              <>
                <div className="rap-bw-hint">
                  <span>
                    If the preview is blank or blocked,{" "}
                    <a href={current} target="_blank" rel="noopener noreferrer">
                      open in a new tab
                    </a>
                    .
                  </span>
                  {user && (
                    <button disabled={saving || inList || marks.loading || !!marks.error} onClick={() => save(true)}>
                      <Ic n="bookmark" s={16} />
                      {inList ? "In reading list" : "Read later"}
                    </button>
                  )}
                </div>
                <iframe
                  key={`${tab.id}:${tab.pos}:${reloads}:${current}`}
                  title="Web page"
                  src={current}
                  sandbox="allow-scripts allow-forms allow-popups"
                  referrerPolicy="no-referrer"
                />
              </>
            ) : (
              <NewTabPage
                signedIn={!!user}
                recent={recent}
                marks={marks}
                open={load}
                search={submit}
                manage={() => setManager(true)}
                history={() => setPanel("history")}
                tick={visits}
              />
            )}
          </div>
          {panel === "history" && (
            <HistoryPanel
              onChange={() => setVisits((n) => n + 1)}
              onClose={() => setPanel(null)}
              open={load}
              tick={visits}
            />
          )}
          {panel === "downloads" && <DownloadsPanel onClose={() => setPanel(null)} source={current} />}
        </div>
      </div>
      {manager && (
        <BookmarkManager
          loading={marks.loading}
          failed={!!marks.error}
          bookmarks={marks.list}
          onClose={() => setManager(false)}
          onChange={marks.reload}
          open={load}
        />
      )}
    </div>
  );
}

/** The new tab page: clock, one box to search or go, recent sites, bookmarks and the protections in force. */
function NewTabPage({
  recent,
  marks,
  signedIn,
  manage,
  history,
  tick,
  open,
  search,
}: {
  recent: string[];
  marks: ReturnType<typeof useBookmarks>;
  signedIn: boolean;
  manage: () => void;
  history: () => void;
  tick: number;
  open: (url: string) => void;
  search: (text: string) => void;
}) {
  const [now, setNow] = useState(() => new Date());
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(t);
  }, []);
  const hour = now.getHours();
  const visits = useApi<Visit[]>(signedIn ? "/browser/history" : null, { limit: 32, tick });
  const reading = marks.list.filter((b) => b.folder === READING_LIST);
  const sites = new Map<string, string>();
  for (const url of [...recent, ...(visits.data ?? []).map((v) => v.url), ...marks.list.map((b) => b.url)]) {
    if (demoUrl(url) && !sites.has(hostOf(url))) sites.set(hostOf(url), url);
    if (sites.size === 8) break;
  }
  const tiles = Array.from(sites, ([name, url]) => ({ name, url, key: name }));
  return (
    <div className="rap-bw-ntp">
      <div className="rap-bw-clock">
        <b>{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</b>
        <span>
          {hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"} ·{" "}
          {now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}
        </span>
      </div>
      <form
        className="rap-bw-search"
        onSubmit={(e) => {
          e.preventDefault();
          search(q);
        }}
      >
        <Ic n="search" s={18} />
        <input
          aria-label="Search or enter address"
          placeholder="Search the web or enter an address"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="submit" disabled={!q.trim()}>
          Search
        </button>
      </form>
      <p className="rap-bw-note">Search results open in a new browser tab. Addresses open here.</p>
      <section className="rap-bw-card">
        <h2>Top sites</h2>
        {tiles.length > 0 ? (
          <section aria-label="Recently visited" className="rap-top-sites">
            {tiles.map((t) => (
              <button key={t.key} onClick={() => open(t.url)} className="rap-top-site" title={t.url}>
                <span aria-hidden>
                  {t.name
                    .replace(/^www\./, "")
                    .slice(0, 1)
                    .toUpperCase()}
                </span>
                <small>{t.name.replace(/^www\./, "")}</small>
              </button>
            ))}
          </section>
        ) : (
          <p className="rap-bw-empty">
            {visits.error || marks.error
              ? "Some sites couldn’t be loaded."
              : visits.loading || marks.loading
                ? "Loading sites…"
                : "Your recent sites and bookmarks will appear here."}
          </p>
        )}
      </section>
      {signedIn && (
        <div className="rap-bw-library">
          <section className="rap-bw-card" aria-label="Reading list">
            <header>
              <h2>
                <Ic n="bookmark" s={19} />
                Reading list
              </h2>
              <button onClick={manage}>Manage</button>
            </header>
            {marks.error ? (
              <p role="alert">Couldn’t load the reading list.</p>
            ) : marks.loading ? (
              <p role="status">Loading…</p>
            ) : reading.length ? (
              reading.slice(0, 5).map((b) => (
                <button key={b.id} title={b.url} onClick={() => open(b.url)}>
                  <span className="rap-browser-fav">{hostOf(b.url)[0]?.toUpperCase()}</span>
                  <span className="truncate">{b.title}</span>
                </button>
              ))
            ) : (
              <p>Select Read later on a page to save it in the Reading list folder.</p>
            )}
          </section>
          <section className="rap-bw-card" aria-label="Recent history">
            <header>
              <h2>
                <Ic n="history" s={19} />
                Recent history
              </h2>
              <button onClick={history}>View all</button>
            </header>
            {visits.error ? (
              <p role="alert">
                Couldn’t load history. <button onClick={visits.reload}>Retry</button>
              </p>
            ) : visits.loading ? (
              <p role="status">Loading…</p>
            ) : visits.data?.length ? (
              visits.data.slice(0, 5).map((v) => (
                <button key={v.id} title={v.url} onClick={() => open(v.url)}>
                  <span className="rap-browser-fav">{hostOf(v.url)[0]?.toUpperCase()}</span>
                  <span className="truncate">{v.title || hostOf(v.url)}</span>
                  <small>{timeAgo(v.visited_at)}</small>
                </button>
              ))
            ) : (
              <p>Addresses you open appear here.</p>
            )}
          </section>
        </div>
      )}
      <ul className="rap-bw-guards" aria-label="Protections">
        {[
          ["shieldcheck", "Sandboxed pages"],
          ["lock", "HTTPS only"],
          ["eye", "No referrer sent"],
          ["globe", "Public sites only"],
        ].map(([icon, t]) => (
          <li key={t}>
            <Ic n={icon} s={16} />
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}
