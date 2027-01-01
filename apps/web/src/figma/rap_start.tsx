import { ProgressRing } from "@/components/Motion";
import { Photo, type PhotoName } from "@/components/Photo";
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

/** One area of the product as a picture: its number, what is live in it and one button. */
function Tile({
  title,
  photo,
  tone,
  count,
  big,
  wide,
  to,
  action,
  children,
  resource,
}: {
  title: string;
  photo: PhotoName;
  tone: "blue" | "violet" | "green" | "amber" | "pink" | "navy";
  count?: number;
  big?: boolean;
  wide?: boolean;
  to: string;
  action: string;
  children: ReactNode;
  resource?: { loading: boolean; error?: unknown; reload: () => void };
}) {
  return (
    <Card c={cx("rap-pic", big && "is-big", wide && "is-wide")} p="p-0">
      <div className="rap-pic-head" data-pic={tone}>
        <h2>{title}</h2>
        {!resource?.loading && !resource?.error && !!count && (
          <span key={count} className="rap-pic-count">
            {count.toLocaleString()}
          </span>
        )}
      </div>
      <Photo name={photo} />
      <div className="rap-pic-body" aria-busy={resource?.loading}>
        {resource?.loading ? (
          <p role="status">Loading {title.toLowerCase()}…</p>
        ) : resource?.error ? (
          <>
            <p role="status">Couldn’t load {title.toLowerCase()}. Try again.</p>
            <Btn v="gray" sm c="min-h-11" onClick={resource.reload}>
              Retry {title.toLowerCase()}
            </Btn>
          </>
        ) : (
          children
        )}
      </div>
      <button type="button" className="rap-pic-go" onClick={() => goRoute(to)}>
        {action}
        <Ic n="right" s={18} />
      </button>
    </Card>
  );
}

const AREA_PHOTO: Record<string, PhotoName> = { Jobs: "prism", Work: "palette", People: "handshake", Inbox: "pair", Account: "watercolour" };

const STEP_PHOTO: Record<string, PhotoName> = {
  onboarding: "bright",
  jobs: "prism",
  suggestions: "handshake",
  groups: "pair",
  projects: "notes",
  files: "supplies",
  assistant: "swirl",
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
  <button type="button" onClick={onClick} className="rap-pic-line">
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

  return (
    <div className="v2-page">
      <div className="min-w-0">
        <PageHeader
          art="home"
        title={first ? `Welcome, ${first}` : "Welcome"}
          sub={`${greeting}.`}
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

        {showAllSet && (
          <Card c="mb-4">
            <div className="rap-all-set flex flex-wrap items-center gap-3" role="status">
              <span className="rap-celebrate">
                <Chip icon="check" tone="green" s={40} />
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
          <section className="rap-steps" aria-labelledby="first-steps">
            <div className="rap-steps-head">
              <ProgressRing title="First steps done" pct={Math.round((done / steps.length) * 100)} size={64} stroke={7} />
              <h2 id="first-steps">
                Get started
                <small>
                  {done} of {steps.length} done
                </small>
              </h2>
              <progress aria-label="Getting started progress" value={done} max={steps.length} className="sr-only" />
              <Btn
                v="ghost"
                sm
                onClick={() => {
                  remember(HIDE_KEY);
                  setHidden(true);
                }}
              >
                Hide checklist
              </Btn>
            </div>
            <ol aria-label="Getting started">
              {[...steps]
                .sort((a, b) => Number(a[0]) - Number(b[0]))
                .map(([ok, label, route, extra]) => (
                  <li key={label}>
                    <button
                      type="button"
                      onClick={() => {
                        extra?.();
                        goRoute(route);
                      }}
                      className={cx("rap-step", ok && "is-done line-through")}
                    >
                      <Photo name={STEP_PHOTO[route] ?? "prism"} />
                      <span className="rap-step-icon">
                        <Ic n={ok ? "check" : (STEP_ICON[route] ?? "right")} s={22} />
                      </span>
                      <span className="rap-step-name">{label}</span>
                      {ok && <span className="sr-only">Completed</span>}
                    </button>
                  </li>
                ))}
            </ol>
          </section>
        )}

        <div className="rap-bento">
            <Tile
              title="Jobs for you"
              big
              photo="prism"
              tone="blue"
              
              to={profile.data ? "recs" : "jobs"}
              action={profile.data ? "View job matches" : "Browse jobs"}
              resource={profile.loading || (profile.error && !profileMissing) ? profile : recs}
            >
              {!profile.data ? (
                <p>Create a profile to get roles matched to you.</p>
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
                <p>Add your skills to see matches.</p>
              )}
            </Tile>
            <Tile
              title="Hiring"
              resource={hiring}
              photo="glass"
              tone="violet"
              count={newApplicants}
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
            </Tile>
            <Tile
              title="Projects"
              resource={projects}
              photo="notes"
              tone="green"
              count={(projects.data ?? []).length}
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
            </Tile>
            <Tile
              title="Files"
              resource={files}
              photo="supplies"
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
                  Docs, sheets and slides.
                </p>
              )}
            </Tile>
            <Tile title="Messages" photo="pair" tone="pink" count={unread} to="messenger" action="Open chats" resource={convs}>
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
            </Tile>
            <Tile
              title="Network"
              resource={conns}
              photo="handshake"
              tone="violet"
              count={accepted}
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
            </Tile>
            <Tile
              title="Meetings"
              resource={meetings}
              photo="boardroom"
              tone="green"
              count={upcoming.length}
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
                <p>Plan a video call.</p>
              )}
            </Tile>
            <Tile title="AI assistant" wide photo="swirl" tone="navy" to="assistant" action="Ask the assistant">
              <p>Find jobs, draft posts, open anything.</p>
            </Tile>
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
