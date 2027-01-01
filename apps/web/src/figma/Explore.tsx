import { useMemo, useState } from "react";
import { useAuth } from "@/lib/auth";
import { goRoute } from "./live";
import { Card, Ic, PageHeader, cx } from "./rap_kit";
import { catalog } from "./rap_shell";
import { navTone } from "./tone";

/**
 * One plain sentence per screen in the navigation catalog: what you can do there.
 * A test fails when a catalog screen has no sentence, so a new screen is always explained here.
 */
export const FEATURE_HELP: Record<string, string> = {
  feed: "Posts and updates from people and groups you follow. Share your own.",
  home: "Your next steps, a setup checklist and a summary of your work.",
  assistant: "Ask about jobs, tasks or meetings in plain words. It asks before it changes anything.",
  explore: "Every part of the product on one page, with what each part is for.",
  jobs: "Search remote jobs by title, skill, place, salary and more.",
  recs: "Jobs that fit your profile, each with the reasons it matches.",
  saved: "Jobs you saved to come back to later.",
  alerts: "Saved searches that tell you about new jobs that match.",
  applications: "Every job you applied to and what happens next.",
  dash: "Your matches, applications and profile strength in one view.",
  codash: "An overview of your open roles, applicants and hiring steps.",
  cojobs: "Create, pause and close the jobs you post.",
  candidates: "People who applied to your jobs, ranked by how well they match.",
  ride: "Professionals whose profiles fit one of your jobs.",
  workspace: "All work tools in one place: boards, files, documents and code.",
  projects: "A task board for a project: plan work and move it to done.",
  backlog: "All planned work for a project, grouped into sprints.",
  timeline: "Project work on a calendar so you can see what is due when.",
  files: "Upload, organise and share files.",
  docs: "Write and share documents with your team.",
  sheets: "Spreadsheets for budgets, time logs and trackers.",
  slides: "Presentations you can build and present full screen.",
  browser: "A simple web browser with tabs and bookmarks inside the app.",
  repos: "Look at GitHub repositories, commits and issues.",
  quality: "Review a pull request line by line or check pasted code.",
  work: "Browse freelance and contract projects you can take on.",
  freelancework: "Freelance projects that fit your skills and rate.",
  taskmarket: "Offers you received, proposals you sent and tasks you were given.",
  contracts: "Agreements with scope, rate and milestones, from offer to signature.",
  submissions: "Work you handed in for review, with feedback.",
  worklog: "Time you logged on tasks, week by week.",
  earnings: "A record of payments clients made to you directly.",
  reviews: "Your rating and feedback from finished work.",
  talent: "Find freelancers by skill, rate and experience.",
  copayments: "A record of payments you made to freelancers.",
  pools: "Lists of people you may want to hire later.",
  network: "The people you are connected with.",
  suggestions: "People you may know, to grow your network.",
  invitations: "Connection requests you received and sent.",
  engineers: "Search professionals by skill, time zone and availability.",
  "feed/social": "The social feed: posts from your network.",
  companies: "Organisation pages: follow them and see their open roles.",
  coprofile: "Set up your organisation's page so you can post jobs and hire.",
  groups: "Communities around a topic. Join one or start your own.",
  events: "Online and in-person events. Host one or say you will go.",
  notifications: "Everything that happened since you last looked.",
  messenger: "Private one-to-one chats.",
  channels: "Team chat rooms with threads, files and calls.",
  meetings: "Schedule video meetings and share a link.",
  calls: "Start or join an audio or video call.",
  profile: "Your public profile: experience, skills and what you are looking for.",
  settings: "Your name, sign-in email and light or dark display.",
  onboarding: "Set up your profile from a resume or by hand, and say what work you want.",
  billing: "Your plan and what it includes. Nothing is charged while we launch.",
  security: "Sign-in safety, verifications and where you are signed in.",
  notifysettings: "Choose what reaches you in the app and by email.",
  privacydata: "Who can see your profile. Download or delete your data.",
  apps: "Outside accounts linked to yours, like GitHub.",
  help: "Answers to common questions.",
  support: "Ask our team for help and follow the replies.",
};

/** Start-here journeys: the most common things people come to do, as short steps. */
const JOURNEYS: { title: string; icon: string; steps: [route: string, label: string][] }[] = [
  {
    title: "Find a remote job",
    icon: "briefcase",
    steps: [
      ["onboarding", "Set up your profile"],
      ["recs", "See jobs that fit you"],
      ["alerts", "Turn on a job alert"],
      ["applications", "Track your applications"],
    ],
  },
  {
    title: "Hire someone",
    icon: "users",
    steps: [
      ["coprofile", "Set up your organisation page"],
      ["postjob", "Post a job"],
      ["candidates", "Review applicants"],
      ["contracts", "Send an offer"],
    ],
  },
  {
    title: "Work with a team",
    icon: "board",
    steps: [
      ["projects", "Start a project board"],
      ["docs", "Write a shared document"],
      ["channels", "Chat in a channel"],
      ["meetings", "Schedule a meeting"],
    ],
  },
  {
    title: "Grow your network",
    icon: "globe",
    steps: [
      ["suggestions", "Connect with people"],
      ["groups", "Join a group"],
      ["events", "Go to an event"],
      ["feed", "Share a post"],
    ],
  },
];

/** Screens a visitor can open without an account. */
const PUBLIC_ROUTES = new Set(["jobs", "engineers", "companies", "groups", "events", "help", "explore"]);

export function Explore() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const areas = useMemo(() => {
    const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return Object.entries(catalog)
      .map(([name, area]) => ({
        name,
        area,
        items: area.groups
          .flatMap((g) => g.items.map((item) => ({ item, group: g.label })))
          .filter(({ item: [route, label], group }) => {
            const text = [name, group, label, FEATURE_HELP[route] ?? ""].join(" ").toLowerCase();
            return words.every((w) => text.includes(w));
          }),
      }))
      .filter((a) => a.items.length);
  }, [q]);
  const open = (route: string) => goRoute(route);
  return (
    <div className="space-y-4">
      <PageHeader
        art="home"
        title="Explore everything"
        sub="Every part of Remote AI Platform on one page. Pick what you want to do, or search for a feature."
      />
      <Card>
        <h2 className="text-lg font-bold">Start here</h2>
        <p className="text-sm text-slate-600">Four common goals, each as a few short steps.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {JOURNEYS.map((j) => (
            <section key={j.title} className="rounded-xl border border-slate-200 p-3" aria-label={j.title}>
              <h3 className="flex items-center gap-2 font-semibold">
                <span className="rap-nav-icon" data-tone={navTone(j.icon)} aria-hidden="true">
                  <Ic n={j.icon} s={18} />
                </span>
                {j.title}
              </h3>
              <ol className="mt-2 space-y-1">
                {j.steps.map(([route, label], i) => (
                  <li key={route}>
                    <button
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-slate-100"
                      onClick={() => open(route)}
                    >
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-link">
                        {i + 1}
                      </span>
                      <span className="flex-1">{label}</span>
                      <Ic n="right" s={14} />
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </Card>
      <Card>
        <label className="flex items-center gap-2 rounded-full bg-slate-100 px-3">
          <Ic n="search" s={16} />
          <span className="sr-only">Search features</span>
          <input
            type="search"
            className="min-h-11 w-full bg-transparent outline-none"
            placeholder="Search features, for example “contracts” or “calendar”"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        {!areas.length && (
          <p role="status" className="mt-4 text-center text-sm text-slate-600">
            No feature matches “{q}”.{" "}
            <button className="font-semibold text-link" onClick={() => setQ("")}>
              Show everything
            </button>
          </p>
        )}
      </Card>
      {areas.map(({ name, area, items }) => (
        <Card key={name}>
          <section aria-label={name}>
            <h2 className="text-lg font-bold">{name}</h2>
            <p className="text-sm text-slate-600">{area.blurb}</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {items.map(({ item: [route, label, icon], group }) => {
                const locked = !user && !PUBLIC_ROUTES.has(route);
                return (
                  <li key={route}>
                    <button
                      className={cx(
                        "flex h-full min-h-11 w-full items-start gap-3 rounded-xl border border-slate-200 p-3 text-left hover:bg-slate-50",
                      )}
                      onClick={() => open(route)}
                    >
                      <span className="rap-nav-icon shrink-0" data-tone={navTone(icon)} aria-hidden="true">
                        <Ic n={icon} s={20} />
                      </span>
                      <span className="min-w-0">
                        {group && group !== label && (
                          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">{group}</span>
                        )}
                        <span className="block font-semibold">{label}</span>
                        <span className="block text-sm text-slate-600">{FEATURE_HELP[route]}</span>
                        {locked && <span className="mt-1 block text-xs font-semibold text-link">Sign in to use</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </Card>
      ))}
    </div>
  );
}
