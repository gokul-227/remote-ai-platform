import { ProgressRing } from "@/components/Motion";
import { Photo, photoFor, type PhotoName } from "@/components/Photo";
import { ReferralCard } from "./ReferralCard";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { useApi, goRoute, timeAgo, displayName, needsName, statusOf } from "./live";
import { Ic, Av, Btn, Card, Lg, cx } from "./rap_kit";
import { catalog } from "./rap_shell";

/**
 * Home after sign-in: what needs attention (jobs for you, messages, network,
 * hiring, projects, files, meetings), a getting-started checklist for new members and
 * a directory of every area so nothing is hidden behind the menu.
 */
type Conn = { id: string; status: string; sender_id: string; receiver_id: string };
type Conv = {
  id: string;
  participant_one_id: string;
  participant_two_id: string;
  unread_count?: number;
  other_participant?: { full_name?: string; avatar_url?: string | null };
  last_message?: { content?: string; created_at?: string } | null;
};
type Rec = { id: string; overall_score?: number; job?: { id: string; title: string; company_name?: string | null } };
type Hiring = { organisation: { id: string; name: string } | null; open_jobs: number; new_applicants: number };
type Named = { id: string; name?: string; title?: string; updated_at?: string; starts_at?: string };

const HIDE_KEY = "rap-hide-checklist";
const SET_KEY = "rap-seen-all-set";
const read = (k: string) => {
  try {
    return localStorage.getItem(k) === "1";
  } catch {
    return false;
  }
};
const remember = (k: string) => {
  try {
    localStorage.setItem(k, "1");
  } catch {}
};

const AREA_PHOTO: Record<string, PhotoName> = {
  Jobs: "prism",
  Freelance: "palette",
  Workplace: "notes",
  People: "handshake",
  Inbox: "pair",
  Account: "watercolour",
};

const STEP_PHOTO: Record<string, PhotoName> = {
  onboarding: "bright",
  jobs: "prism",
  suggestions: "handshake",
  groups: "pair",
  projects: "notes",
  files: "supplies",
  assistant: "swirl",
};

// What the one big "next step" card says and what its button does.
const STEP_NEXT: Record<string, [why: string, action: string]> = {
  onboarding: ["Jobs and people are matched to it.", "Set up my profile"],
  jobs: ["Keep the good ones in one place.", "Look at jobs"],
  suggestions: ["You can message each other afterwards.", "See who is here"],
  groups: ["Meet people who do what you do.", "See communities"],
  projects: ["Tasks, people and dates on one board.", "Open projects"],
  files: ["Documents, sheets and slides, ready to share.", "Open my files"],
  assistant: ["It finds jobs, drafts posts and opens any screen.", "Ask something"],
};

const STEP_ICON: Record<string, string> = {
  onboarding: "user",
  jobs: "bookmark",
  suggestions: "users",
  groups: "globe",
  projects: "board",
  files: "inbox",
  assistant: "spark",
};

const Line = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="rap-hm-line">
    {children}
  </button>
);

/** One area of the member's day: what is in it now and the one thing to do there. */
function Panel({
  title,
  icon,
  wide,
  to,
  action,
  children,
  resource,
}: {
  title: string;
  icon: string;
  wide?: boolean;
  to: string;
  action: string;
  children: ReactNode;
  resource?: { loading: boolean; error?: unknown; reload: () => void };
}) {
  return (
    <section className={cx("rap-hm-panel", wide && "is-wide")} aria-busy={resource?.loading}>
      <div>
        <h2>
          <Ic n={icon} s={20} />
          {title}
        </h2>
      </div>
      <div className="rap-hm-body">
        {resource?.loading ? (
          <p role="status">Loading {title.toLowerCase()}…</p>
        ) : resource?.error ? (
          <>
            <p role="status">Couldn’t load {title.toLowerCase()}.</p>
            <Btn v="gray" sm c="min-h-11" onClick={resource.reload}>
              Retry {title.toLowerCase()}
            </Btn>
          </>
        ) : (
          children
        )}
      </div>
      <button type="button" className="rap-hm-go" onClick={() => goRoute(to)}>
        {action}
        <Ic n="right" s={17} />
      </button>
    </section>
  );
}

export function Home() {
  const { user } = useAuth();
  const profile = useApi<{ headline?: string | null }>(user ? "/engineers/me" : null);
  const conns = useApi<Conn[]>(user ? "/connections" : null, { limit: 200 });
  const convs = useApi<Conv[]>(user ? "/conversations" : null);
  const recs = useApi<Rec[]>(profile.data ? "/matching/recommendations" : null, { limit: 3 });
  const projects = useApi<Named[]>(user ? "/projects" : null);
  const files = useApi<Named[]>(user ? "/files" : null, { view: "recent", sort: "updated" });
  const groups = useApi<{ groups: Named[] }>(user ? "/groups/me/joined" : null);
  const meetings = useApi<Named[]>(user ? "/meetings" : null);
  const saved = useApi<unknown[]>(user ? "/saved-jobs" : null, { limit: 100 });
  // Hiring side: always 200; organisation is null for members who cannot hire for one.
  const hiring = useApi<Hiring>(user ? "/companies/me/hiring-summary" : null);
  const openJobs = hiring.data?.open_jobs ?? 0;
  const newApplicants = hiring.data?.new_applicants ?? 0;
  const [hidden, setHidden] = useState(() => read(HIDE_KEY));
  const assistantKey = "rap-assistant-replied:" + user?.id;
  const [triedAssistant, setTried] = useState(() => read(assistantKey));
  useEffect(() => {
    const refresh = () => setTried(read(assistantKey));
    window.addEventListener("rap-assistant-replied", refresh);
    return () => window.removeEventListener("rap-assistant-replied", refresh);
  }, [assistantKey]);

  const all = conns.data ?? [];
  const accepted = all.filter((c) => c.status === "ACCEPTED").length;
  const invites = all.filter((c) => c.status === "PENDING" && c.receiver_id === user?.id).length;
  const unread = (convs.data ?? []).reduce((n, c) => n + (c.unread_count || 0), 0);
  const first = user && !needsName(user) ? (user.full_name || "").split(" ")[0] : "";

  const steps: [done: boolean, label: string, route: string][] = [
    [!!profile.data, "Create your professional profile", "onboarding"],
    [(saved.data ?? []).length > 0, "Save a job you like", "jobs"],
    [accepted > 0, "Connect with someone", "suggestions"],
    [(groups.data?.groups ?? []).length > 0, "Join a community", "groups"],
    [(projects.data ?? []).length > 0, "Start a project board", "projects"],
    [(files.data ?? []).length > 0, "Upload or create a file", "files"],
    [triedAssistant, "Ask the AI assistant", "assistant"],
  ];
  const checklistResources = [profile, conns, saved, groups, projects, files];
  const profileMissing = statusOf(profile.error) === 404;
  const loaded = checklistResources.every(
    (resource) => !resource.loading && (!resource.error || (resource === profile && profileMissing)),
  );
  const done = steps.filter((s) => s[0]).length;
  const showChecklist = loaded && !hidden && done < steps.length;
  // Finishing every first step is worth one small moment; it shows once, then the card goes away.
  const [seenAllSet, setSeenAllSet] = useState(() => read(SET_KEY));
  const showAllSet = loaded && !hidden && !seenAllSet && steps.length > 0 && done === steps.length;
  const upcoming = (meetings.data ?? [])
    .filter((m) => m.starts_at && new Date(m.starts_at) > new Date())
    .sort((a, b) => Date.parse(a.starts_at!) - Date.parse(b.starts_at!));

  const when = (iso: string) =>
    new Date(iso).toLocaleString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  const next = steps.find((s) => !s[0]);
  const jobs = (recs.data ?? []).filter((m) => m.job);
  // Someone is waiting for an answer: these come before anything else on the page.
  const waiting: [icon: string, count: number, text: string, route: string][] = (
    [
      ["users", invites, invites === 1 ? "invitation to answer" : "invitations to answer", "invitations"],
      ["briefcase", newApplicants, newApplicants === 1 ? "applicant to review" : "applicants to review", "candidates"],
      ["chat", unread, unread === 1 ? "unread message" : "unread messages", "messenger"],
    ] as [string, number, string, string][]
  ).filter((w) => w[1] > 0);

  return (
    <div className="v2-page">
      <div className="min-w-0">
        <header className="rap-hm-head">
          <h1>{first ? `Welcome, ${first}` : "Welcome"}</h1>
          <Btn v="gray" icon="edit" onClick={() => goRoute("feed/compose")}>
            Create post
          </Btn>
          <Btn icon="plus" onClick={() => goRoute("projects")}>
            Start a project
          </Btn>
        </header>

        {waiting.length > 0 && (
          <ul className="rap-hm-wait" aria-label="Waiting for you">
            {waiting.map(([icon, count, text, route]) => (
              <li key={route}>
                <button type="button" onClick={() => goRoute(route)}>
                  <Ic n={icon} s={24} />
                  <b>{count}</b> <span>{text}</span>
                  <Ic n="right" s={18} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {showAllSet && (
          <Card c="mb-4">
            <div className="rap-all-set flex flex-wrap items-center gap-3" role="status">
              <span className="rap-celebrate">
                <Ic n="check" s={28} c="text-emerald-700" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[17px] font-bold">You are all set</h2>
              </div>
              <Btn
                v="gray"
                sm
                onClick={() => {
                  remember(SET_KEY);
                  setSeenAllSet(true);
                }}
              >
                Done
              </Btn>
            </div>
          </Card>
        )}
        {showChecklist && (
          <section className="rap-hm-first" aria-labelledby="first-steps">
            <div className="rap-hm-top">
              <ProgressRing
                title="First steps done"
                pct={Math.round((done / steps.length) * 100)}
                size={56}
                stroke={7}
              />
              <h2 id="first-steps">
                Get started
                <small>
                  {done} of {steps.length} done
                </small>
              </h2>
              <progress aria-label="Getting started progress" value={done} max={steps.length} className="sr-only" />
              <button
                type="button"
                onClick={() => {
                  remember(HIDE_KEY);
                  setHidden(true);
                }}
              >
                Hide checklist
              </button>
            </div>
            {next && (
              <div className="rap-hm-next">
                <Photo name={STEP_PHOTO[next[2]] ?? "prism"} sizes="760px" />
                <h3>{next[1]}</h3>
                <p>{STEP_NEXT[next[2]][0]}</p>
                <Btn onClick={() => goRoute(next[2])}>{STEP_NEXT[next[2]][1]}</Btn>
              </div>
            )}
            <ol aria-label="Getting started">
              {[...steps]
                .sort((a, b) => Number(a[0]) - Number(b[0]))
                .map(([ok, label, route]) => (
                  <li key={label}>
                    <button
                      type="button"
                      onClick={() => goRoute(route)}
                      className={cx("rap-hm-step", ok && "is-done line-through")}
                    >
                      <Ic n={ok ? "check" : (STEP_ICON[route] ?? "right")} s={19} />
                      <span>{label}</span>
                      {ok && <span className="sr-only">Completed</span>}
                    </button>
                  </li>
                ))}
            </ol>
          </section>
        )}

        <div className="rap-hm-grid">
          <Panel
            title="Jobs for you"
            icon="briefcase"
            wide

            to={profile.data ? "recs" : "jobs"}
            action={profile.data ? "View job matches" : "Browse jobs"}
            resource={profile.loading || (profile.error && !profileMissing) ? profile : recs}
          >
            {!profile.data ? (
              <p>Create a profile to get roles matched to you.</p>
            ) : jobs.length ? (
              <div className="rap-hm-jobs">
                {jobs.map((m) => (
                  <button key={m.id} type="button" onClick={() => goRoute(`job/${m.job!.id}`)}>
                    <Photo name={photoFor(m.job!.title, m.job!.id)} sizes="340px" />
                    {m.overall_score != null && <em>{Math.round(m.overall_score)}% match</em>}
                    <Lg name={m.job!.company_name || m.job!.title} s={44} r={12} />
                    <strong>{m.job!.title}</strong>
                    {m.job!.company_name && <span>{m.job!.company_name}</span>}
                  </button>
                ))}
              </div>
            ) : (
              <p>Add your skills to see matches.</p>
            )}
          </Panel>
          <Panel
            title="Hiring"
            icon="users"
            resource={hiring}
            to={!openJobs ? "postjob" : newApplicants ? "candidates" : "cojobs"}
            action={!openJobs ? "Post a job" : newApplicants ? "Review applicants" : "Manage jobs"}
          >
            {!openJobs ? (
              <p>
                {hiring.data?.organisation
                  ? `${hiring.data.organisation.name} has no open jobs.`
                  : "Hiring? Post a job in minutes."}
              </p>
            ) : (
              <p>
                <b>{openJobs}</b> open job{openJobs === 1 ? "" : "s"} · <b>{newApplicants}</b> new applicant
                {newApplicants === 1 ? "" : "s"}
              </p>
            )}
          </Panel>
          <Panel
            title="Projects"
            icon="board"
            resource={projects}
            to="projects"
            action={(projects.data ?? []).length ? "Open boards" : "Create a project"}
          >
            {(projects.data ?? []).length ? (
              (projects.data ?? []).slice(0, 3).map((p) => (
                <Line key={p.id} onClick={() => goRoute(`project/${p.id}`)}>
                  <Ic n="board" s={14} />
                  <span className="flex-1 truncate">{p.name || p.title}</span>
                </Line>
              ))
            ) : (
              <p>Plan work with your team.</p>
            )}
          </Panel>
          <Panel
            title="Files"
            icon="folder"
            resource={files}
            to="files"
            action={(files.data ?? []).length ? "Open files" : "Upload a file"}
          >
            {(files.data ?? []).length ? (
              (files.data ?? []).slice(0, 3).map((f) => (
                <Line key={f.id} onClick={() => goRoute("files")}>
                  <Ic n="file" s={14} />
                  <span className="flex-1 truncate">{f.name}</span>
                </Line>
              ))
            ) : (
              <p>Docs, sheets and slides.</p>
            )}
          </Panel>
          <Panel title="Messages" icon="chat" to="messenger" action="Open chats" resource={convs}>
            {(convs.data ?? []).length ? (
              <>
                <p className="mb-1 font-semibold">{unread ? `${unread} unread` : "You're all caught up"}</p>
                {(convs.data ?? []).slice(0, 3).map((c) => (
                  <Line
                    key={c.id}
                    onClick={() => {
                      const other = c.participant_one_id === user?.id ? c.participant_two_id : c.participant_one_id;
                      sessionStorage.setItem("rap-contact-id", other);
                      goRoute("messenger");
                    }}
                  >
                    <Av name={displayName(c.other_participant)} src={c.other_participant?.avatar_url} s={28} />
                    <span className="flex-1 truncate">
                      {displayName(c.other_participant)}
                      {c.last_message?.created_at ? ` · ${timeAgo(c.last_message.created_at)}` : ""}
                    </span>
                  </Line>
                ))}
              </>
            ) : (
              <p>Say hello to someone.</p>
            )}
          </Panel>
          <Panel
            title="Network"
            icon="users"
            resource={conns}
            to={invites ? "invitations" : "suggestions"}
            action={invites ? "Review invitations" : "Find people"}
          >
            <p>
              <b>{accepted}</b> connection{accepted === 1 ? "" : "s"}
              {invites ? (
                <>
                  {" "}
                  · <b>{invites}</b> invitation{invites === 1 ? "" : "s"} waiting
                </>
              ) : null}
            </p>
          </Panel>
          <Panel
            title="Meetings"
            icon="calendar"
            resource={meetings}
            to="meetings"
            action={upcoming.length ? "See meetings" : "Schedule a meeting"}
          >
            {upcoming.length ? (
              upcoming.slice(0, 2).map((m) => (
                <Line key={m.id} onClick={() => goRoute("meetings")}>
                  <Ic n="calendar" s={14} />
                  <span className="flex-1 truncate">
                    {m.title} · {when(m.starts_at!)}
                  </span>
                </Line>
              ))
            ) : (
              <p>Plan a video call.</p>
            )}
          </Panel>
          <Panel title="AI assistant" icon="spark" to="assistant" action="Ask the assistant">
            <p>Find jobs, draft posts, open anything.</p>
          </Panel>
        </div>

        {user && <ReferralCard />}

        <section aria-labelledby="all-features" className="mt-8">
          <h2 id="all-features" className="rap-big-title">
            Everything on Remote AI
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(catalog)
              .filter(([name]) => name !== "Home")
              .map(([name, area]) => (
                <Card key={name} c="rap-area">
                  <div className="rap-area-head">
                    <Photo name={AREA_PHOTO[name] ?? "swirl"} />
                    <Ic n={area.icon} s={26} />
                    <h3>{name}</h3>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {area.groups
                      .flatMap((g) => g.items)
                      .map(([route, label]) => (
                        <button
                          key={route}
                          onClick={() => goRoute(route)}
                          className="min-h-9 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-brand-soft hover:text-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                        >
                          {label}
                        </button>
                      ))}
                  </div>
                </Card>
              ))}
          </div>
        </section>
      </div>
    </div>
  );
}
