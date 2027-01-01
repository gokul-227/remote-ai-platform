import { ReferralCard } from "./ReferralCard";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { useApi, goRoute, timeAgo, displayName, statusOf } from "./live";
import { Ic, Av, Btn, Card, Tag, cx, PageHeader } from "./rap_kit";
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

const TONES: Record<string, string> = {
  blue: "bg-brand-soft text-link",
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  indigo: "bg-accent-soft text-accent",
  red: "bg-red-50 text-red-700",
};

function Chip({ icon, tone = "blue", s = 36 }: { icon: string; tone?: string; s?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: s, height: s }}
      data-tone={tone}
      className={cx("rap-chip flex flex-none items-center justify-center rounded-full", TONES[tone] ?? TONES.blue)}
    >
      <Ic n={icon} s={Math.round(s * 0.5)} />
    </span>
  );
}

function Tile({
  title,
  icon,
  tone,
  to,
  action,
  children,
  resource,
}: {
  title: string;
  icon: string;
  tone?: string;
  to: string;
  action: string;
  children: ReactNode;
  resource?: { loading: boolean; error?: unknown; reload: () => void };
}) {
  return (
    <Card c="flex min-w-0 flex-col" p="p-0">
      <div className="flex items-center gap-3 px-4 pt-4 pb-2">
        <Chip icon={icon} tone={tone} />
        <h2 className="text-[17px] font-bold">{title}</h2>
      </div>
      <div className="flex-1 px-4 text-sm text-slate-600" aria-busy={resource?.loading}>
        {resource?.loading ? (
          <p role="status" className="py-3">
            Loading {title.toLowerCase()}…
          </p>
        ) : resource?.error ? (
          <div className="py-2">
            <p role="status">Couldn’t load {title.toLowerCase()}. Try again.</p>
            <Btn v="ghost" sm c="mt-2 min-h-11" onClick={resource.reload}>
              Retry {title.toLowerCase()}
            </Btn>
          </div>
        ) : (
          children
        )}
      </div>
      <div className="mt-3 border-t border-slate-100 px-2 py-1.5">
        <button
          type="button"
          onClick={() => goRoute(to)}
          className="flex min-h-10 w-full items-center justify-center gap-1 rounded-md px-3 text-sm font-semibold text-link hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          {action}
        </button>
      </div>
    </Card>
  );
}

/** One headline number: what it counts, the number, and where it leads. */
function Stat({
  label,
  value,
  icon,
  tone,
  to,
  loading,
}: {
  label: string;
  value: number;
  icon: string;
  tone: string;
  to: string;
  loading: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => goRoute(to)}
      className="rap-card flex min-w-0 items-center gap-3 rounded-lg bg-surface p-4 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
    >
      <Chip icon={icon} tone={tone} s={44} />
      <span className="min-w-0">
        <span className="block text-2xl leading-7 font-bold tabular-nums">
          {loading ? "–" : value.toLocaleString()}
        </span>
        <span className="block text-[13px] leading-tight text-slate-500">{label}</span>
      </span>
    </button>
  );
}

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
  <button
    onClick={onClick}
    type="button"
    className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 py-2 text-left hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
  >
    {children}
  </button>
);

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
  const first = (user?.full_name || "").split(" ")[0];

  const steps: [done: boolean, label: string, route: string, extra?: () => void][] = [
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

  const greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  })();
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="v2-page">
      <div className="min-w-0">
        <PageHeader
          art="home"
        title={first ? `Welcome, ${first}` : "Welcome"}
          sub={`${greeting}. Here is what is waiting for you.`}
          actions={
            <>
              <Btn v="gray" icon="edit" onClick={() => goRoute("feed/compose")}>
                Create post
              </Btn>
              <Btn icon="plus" onClick={() => goRoute("projects")}>
                Start a project
              </Btn>
            </>
          }
        />

        <nav className="rap-go" aria-label="Main areas">
          {(
            [
              ["jobs", "Jobs", "briefcase", "Find and apply"],
              ["network", "Network", "users", accepted ? `${accepted} ${accepted === 1 ? "connection" : "connections"}` : "Meet people"],
              ["projects", "Projects", "board", "Plan the work"],
              ["files", "Files", "folder", "Docs and sheets"],
              ["meetings", "Meetings", "video", upcoming.length ? `${upcoming.length} coming up` : "Plan a call"],
              ["assistant", "Assistant", "spark", "Ask anything"],
            ] as const
          ).map(([route, label, icon, hint]) => (
            <button key={route} type="button" onClick={() => goRoute(route)}>
              <Ic n={icon} s={28} />
              <span>
                {label}
                <small>{hint}</small>
              </span>
            </button>
          ))}
        </nav>

        {showAllSet && (
          <Card c="mb-4">
            <div className="rap-all-set flex flex-wrap items-center gap-3" role="status">
              <span className="rap-celebrate">
                <Chip icon="check" tone="green" s={40} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[17px] font-bold">You are all set</h2>
                <p className="text-sm text-slate-500">Every first step is done. Come back here any time for your jobs, messages and work.</p>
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
          <Card c="mb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <Chip icon="check" tone="green" s={40} />
                <div>
                  <h2 className="text-[17px] font-bold">Get started</h2>
                  <p className="text-sm text-slate-500">
                    {done} of {steps.length} done · Choose any task or come back later.
                  </p>
                </div>
              </div>
              <Btn
                v="ghost"
                sm
                c="px-2 py-1"
                onClick={() => {
                  remember(HIDE_KEY);
                  setHidden(true);
                }}
              >
                Hide checklist
              </Btn>
            </div>
            <progress
              aria-label="Getting started progress"
              value={done}
              max={steps.length}
              className="rap-start-progress mt-3 w-full"
            />
            <ol aria-label="Getting started" className="mt-3 grid gap-2 sm:grid-cols-2 min-[1660px]:grid-cols-3">
              {steps.map(([ok, label, route, extra]) => (
                <li key={label} className={cx(ok && "max-sm:hidden")}>
                  <button
                    onClick={() => {
                      extra?.();
                      goRoute(route);
                    }}
                    className={cx(
                      "flex min-h-12 w-full items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-medium hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600",
                      ok && "text-slate-600 line-through",
                    )}
                  >
                    <Chip icon={ok ? "check" : (STEP_ICON[route] ?? "right")} tone={ok ? "green" : "blue"} s={28} />
                    <span className="min-w-0 flex-1">{label}</span>
                    {!ok && <Ic n="right" s={16} c="text-slate-400" />}
                    {ok && <span className="sr-only">Completed</span>}
                  </button>
                </li>
              ))}
            </ol>
          </Card>
        )}

        <div className="mb-4 grid grid-cols-2 gap-3 min-[1660px]:grid-cols-4" aria-label="At a glance" role="group">
          <Stat label="Connections" value={accepted} icon="users" tone="blue" to="network" loading={conns.loading} />
          <Stat
            label="Unread messages"
            value={unread}
            icon="chat"
            tone="indigo"
            to="messenger"
            loading={convs.loading}
          />
          <Stat
            label="Saved jobs"
            value={saved.total ?? (saved.data ?? []).length}
            icon="bookmark"
            tone="green"
            to="saved"
            loading={saved.loading}
          />
          <Stat
            label="Upcoming meetings"
            value={upcoming.length}
            icon="calendar"
            tone="amber"
            to="meetings"
            loading={meetings.loading}
          />
        </div>

        {user && <ReferralCard />}

        <div className="grid gap-4 min-[1660px]:grid-cols-3">
          <div className="grid content-start gap-4 sm:grid-cols-2 min-[1660px]:grid-cols-2 min-[1660px]:col-span-2">
            <Tile
              title="Jobs for you"
              icon="briefcase"
              tone="blue"
              to={profile.data ? "recs" : "jobs"}
              action={profile.data ? "View job matches" : "Browse jobs"}
              resource={profile.loading || (profile.error && !profileMissing) ? profile : recs}
            >
              {!profile.data ? (
                <p>Create a profile to get roles matched to your skills, or browse every remote job now.</p>
              ) : (recs.data ?? []).filter((m) => m.job).length ? (
                (recs.data ?? [])
                  .filter((m) => m.job)
                  .map((m) => (
                    <Line
                      key={m.id}
                      onClick={() => {
                        localStorage.setItem("rap-selected-job", m.job!.id);
                        goRoute("jobs");
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-slate-900">{m.job!.title}</span>
                        {m.job!.company_name && (
                          <span className="block truncate text-[13px] text-slate-500">{m.job!.company_name}</span>
                        )}
                      </span>
                      {m.overall_score != null && <Tag t="blue">{Math.round(m.overall_score)}%</Tag>}
                    </Line>
                  ))
              ) : (
                <p>No matches yet. Add skills and preferences, and matches appear as jobs arrive.</p>
              )}
            </Tile>
            <Tile
              title="Hiring"
              resource={hiring}
              icon="building"
              tone="indigo"
              to={!openJobs ? "postjob" : newApplicants ? "candidates" : "cojobs"}
              action={!openJobs ? "Post a job" : newApplicants ? "Review applicants" : "Manage jobs"}
            >
              {!openJobs ? (
                <p>
                  {hiring.data?.organisation
                    ? `${hiring.data.organisation.name} has no open jobs. Post a job or a freelance project.`
                    : "Hiring? Post a job or a freelance project, and reach remote professionals in every field."}
                </p>
              ) : (
                <p>
                  <b>{openJobs}</b> open job{openJobs === 1 ? "" : "s"} · <b>{newApplicants}</b> new applicant
                  {newApplicants === 1 ? "" : "s"}
                </p>
              )}
            </Tile>
            <Tile
              title="Projects"
              resource={projects}
              icon="board"
              tone="green"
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
                <p>Plan tasks, sprints and milestones on a board with your team.</p>
              )}
            </Tile>
            <Tile
              title="Files"
              resource={files}
              icon="inbox"
              tone="amber"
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
                <p>
                  Store, share and preview documents, spreadsheets and presentations. Write in Docs, Sheets and Slides.
                </p>
              )}
            </Tile>
          </div>

          <div className="grid content-start gap-4">
            <Tile title="Messages" icon="chat" tone="indigo" to="messenger" action="Open chats" resource={convs}>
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
                <p>No conversations yet. Message someone from your network, or talk in a channel.</p>
              )}
            </Tile>
            <Tile
              title="Network"
              resource={conns}
              icon="users"
              tone="blue"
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
              <p className="mt-1">
                {accepted
                  ? "See people you may know and grow your network."
                  : "Connect with people you work with to see their updates."}
              </p>
            </Tile>
            <Tile
              title="Meetings"
              resource={meetings}
              icon="calendar"
              tone="amber"
              to="meetings"
              action={upcoming.length ? "See meetings" : "Schedule a meeting"}
            >
              {upcoming.length ? (
                upcoming.slice(0, 2).map((m) => (
                  <Line key={m.id} onClick={() => goRoute("meetings")}>
                    <Ic n="calendar" s={14} />
                    <span className="flex-1 truncate">
                      {m.title} ·{" "}
                      {new Date(m.starts_at!).toLocaleString(undefined, {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                  </Line>
                ))
              ) : (
                <p>No upcoming meetings. Schedule a video call with a waiting room, or start a call now.</p>
              )}
            </Tile>
            <Card>
              <div className="flex items-center gap-3">
                <Chip icon="spark" tone="blue" s={40} />
                <h2 className="text-[17px] font-bold">AI assistant</h2>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Ask it to find jobs, draft a post or open any screen. It asks before changing anything.
              </p>
              <Btn
                full
                c="mt-3"
                onClick={() => {
                  goRoute("assistant");
                }}
              >
                Ask the assistant
              </Btn>
            </Card>
          </div>
        </div>

        <section aria-labelledby="all-features" className="mt-8">
          <h2 id="all-features" className="mb-1 text-xl font-bold">
            Everything on Remote AI
          </h2>
          <p className="mb-3 text-sm text-slate-500">Every area of the platform, one click away.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(catalog)
              .filter(([name]) => name !== "Home")
              .map(([name, area]) => (
                <Card key={name}>
                  <div className="mb-1 flex items-center gap-3">
                    <Chip icon={area.icon} tone="blue" s={32} />
                    <h3 className="font-bold">{name}</h3>
                  </div>
                  <p className="mb-3 text-[13px] text-slate-500">{area.blurb}</p>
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
