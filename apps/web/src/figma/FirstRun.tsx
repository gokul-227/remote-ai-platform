import { useState, type FormEvent, type ReactNode } from "react";
import { Art, type ArtName } from "@/components/Art";
import api, { extractErrorMessage } from "@/lib/api";
import { displayName, goRoute, useApi } from "./live";
import { Av, Ic } from "./rap_kit";

type Goal = "look" | "work" | "team" | "meet";
type Step = [label: string, route: string, icon: string];

/** What a new person came for, and the one next step each answer leads to (the feed stays right below). */
const GOALS: Record<
  Goal,
  { label: string; icon: string; art: ArtName; title: string; line: string; next?: Step; more: Step[] }
> = {
  look: {
    label: "Look around",
    icon: "compass",
    art: "search",
    title: "See everything in one map",
    line: "Jobs, people, freelance work and team tools, each one tap away.",
    next: ["Explore everything", "explore", "compass"],
    more: [
      ["Discover people", "suggestions", "users"],
      ["Search jobs", "jobs", "briefcase"],
    ],
  },
  work: {
    label: "Find work",
    icon: "briefcase",
    art: "jobs",
    title: "Get jobs matched to you",
    line: "Add your CV once. Jobs and freelance projects are matched to it.",
    next: ["Upload your resume", "onboarding/resume", "file"],
    more: [
      ["Browse jobs", "jobs", "briefcase"],
      ["Create a job alert", "alerts", "bell"],
      ["Job tracker", "applications", "board"],
    ],
  },
  team: {
    label: "With my team",
    icon: "board",
    art: "projects",
    title: "Make your first board",
    line: "Tasks, people and dates in one place. Add your team after.",
    more: [
      ["Schedule a meeting", "meetings/new", "video"],
      ["Open a channel", "channels", "chat"],
    ],
  },
  meet: {
    label: "Meet people",
    icon: "users",
    art: "people",
    title: "Connect with people in your field",
    line: "Connect, then message each other, post and join groups.",
    next: ["Discover people", "suggestions", "users"],
    more: [
      ["Send a message", "messenger/new", "chat"],
      ["Write a post", "feed/compose", "edit"],
      ["Join a group", "groups", "globe"],
    ],
  },
};
const GOAL_KEY = "rap-first-goal";
const HIDE_KEY = "rap-first-hidden";
const load = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const keep = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* storage unavailable */
  }
};

/** Team answer: name the board right here, Enter creates it and opens it. */
function FirstBoard() {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const title = name.trim();
    if (!title) return setError("Give the board a name.");
    setBusy(true);
    setError("");
    try {
      const r = await api.post<{ id: string }>("/projects", { title, description: title });
      goRoute(`projects/${r.data.id}`);
    } catch (err) {
      setError(extractErrorMessage(err, "Couldn’t create the board. Try again."));
      setBusy(false);
    }
  };
  return (
    <form className="rap-fr-board" onSubmit={submit}>
      <label htmlFor="rap-fr-board">Board name</label>
      <div>
        <input
          id="rap-fr-board"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="For example: Website launch"
          autoComplete="off"
          aria-describedby={error ? "rap-fr-board-error" : undefined}
        />
        <button type="submit" className="rap-fr-go" disabled={busy}>
          <Ic n="plus" s={20} /> {busy ? "Creating…" : "Create board"}
        </button>
      </div>
      {error && (
        <p id="rap-fr-board-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

type Person = { id: string; full_name?: string | null; headline?: string | null; reasons?: string[] };

/** Meet answer: three real people from the suggestions, each one tap from a connection request. */
function FirstPeople() {
  const list = useApi<Person[]>("/connections/suggestions", { limit: 3 });
  const [sent, setSent] = useState<Record<string, "sending" | "sent" | string>>({});
  const people = (Array.isArray(list.data) ? list.data : []).slice(0, 3);
  if (!people.length) return null;
  const connect = async (id: string) => {
    setSent((m) => ({ ...m, [id]: "sending" }));
    try {
      await api.post("/connections", { receiver_id: id });
      setSent((m) => ({ ...m, [id]: "sent" }));
    } catch (e) {
      setSent((m) => ({ ...m, [id]: extractErrorMessage(e, "Couldn’t send that request.") }));
    }
  };
  return (
    <ul className="rap-fr-people" aria-label="People you may know">
      {people.map((p) => {
        const state = sent[p.id];
        return (
          <li key={p.id}>
            <Av name={displayName(p)} s={44} />
            <span>
              <b>{displayName(p)}</b>
              <small>{state && state !== "sending" && state !== "sent" ? state : p.headline || p.reasons?.[0] || ""}</small>
            </span>
            <button type="button" disabled={state === "sending" || state === "sent"} onClick={() => connect(p.id)}>
              {state === "sent" ? "Request sent" : state === "sending" ? "Sending…" : "Connect"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Team answer: a new document opens straight in the editor. */
function NewDocument() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const make = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await api.post<{ id: string }>("/documents", { kind: "DOC", title: "Untitled document" });
      try {
        sessionStorage.setItem("rap-doc-id", r.data.id);
      } catch {
        /* storage unavailable */
      }
      goRoute(`docs/${encodeURIComponent(r.data.id)}`);
    } catch (e) {
      setError(extractErrorMessage(e, "Couldn’t create the document."));
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" onClick={make} disabled={busy}>
        <Ic n="file" s={17} /> {busy ? "Creating…" : "New document"}
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}

/**
 * New members without any activity: what this place is, what they came for, and one next step for
 * that answer. The screen they asked for (the feed with real posts, people and jobs) follows below.
 */
export function FirstRun({ children }: { children: ReactNode }) {
  const saved = useApi<unknown[]>("/saved-jobs", { limit: 1 });
  const applications = useApi<unknown[]>("/applications/me", { limit: 1 });
  const external = useApi<unknown[]>("/applications/external");
  const connections = useApi<unknown[]>("/connections", { limit: 1 });
  const projects = useApi<unknown[]>("/projects");
  const activity = [saved, applications, external, connections, projects];
  // Someone who already saves, applies, connects and plans is not new any more; one or two first steps still are.
  const active = activity.some((q) => q.error) || activity.filter((q) => q.data?.length).length >= 3;
  const waiting = activity.some((q) => q.loading && !q.data);
  const [goal, setGoal] = useState<Goal | null>(() => {
    const g = load(GOAL_KEY);
    return g && g in GOALS ? (g as Goal) : null;
  });
  const [hidden, setHidden] = useState(() => load(HIDE_KEY) === "1");
  const g = goal ? GOALS[goal] : null;
  // Decided once, when the activity has loaded: the card then stays for this visit, so a first connection or
  // post does not make it vanish under the person's hands.
  const [isNew, setIsNew] = useState<boolean | null>(null);
  if (isNew === null && !waiting) setIsNew(!active);
  const off = hidden || !isNew;
  const choose = (k: Goal) => {
    setGoal(k);
    keep(GOAL_KEY, k);
  };
  // The children keep their place in the tree, so the screen is not reset when the card comes or goes.
  return (
    <>
      {off ? null : (
        <section className="rap-fr" aria-label="Welcome" data-goal={goal ?? undefined}>
          <button
            type="button"
            className="rap-fr-hide"
            aria-label="Hide welcome"
            onClick={() => {
              keep(HIDE_KEY, "1");
              setHidden(true);
            }}
          >
            <Ic n="x" s={20} />
          </button>
          <div className="rap-fr-text">
            <p className="rap-fr-kicker">Welcome to Remote AI Platform</p>
            <h2 id="rap-fr-title">{g ? g.title : "Remote work, all in one place"}</h2>
            <p className="rap-fr-line">
              {g ? g.line : "Find remote jobs, meet professionals and run your team’s work. What brings you here?"}
            </p>
            <div className="rap-fr-goals" role="group" aria-label="What brings you here?">
              {(Object.keys(GOALS) as Goal[]).map((k) => (
                <button key={k} type="button" aria-pressed={goal === k} onClick={() => choose(k)}>
                  <Ic n={GOALS[k].icon} s={20} />
                  {GOALS[k].label}
                </button>
              ))}
            </div>
            {g && (
              <div className="rap-fr-next">
                {goal === "team" ? (
                  <FirstBoard />
                ) : (
                  g.next && (
                    <a className="rap-fr-go" href={`#${g.next[1]}`}>
                      <Ic n={g.next[2]} s={20} /> {g.next[0]}
                      <Ic n="right" s={18} />
                    </a>
                  )
                )}
                {goal === "meet" && <FirstPeople />}
                <ul className="rap-fr-more" aria-label="Also here">
                  {goal === "team" && (
                    <li>
                      <NewDocument />
                    </li>
                  )}
                  {g.more.map(([label, route, icon]) => (
                    <li key={label}>
                      <a href={`#${route}`}>
                        <Ic n={icon} s={17} /> {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <Art name={g ? g.art : "home"} className="rap-fr-art" />
        </section>
      )}
      {children}
    </>
  );
}
