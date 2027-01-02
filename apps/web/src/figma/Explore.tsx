import { useState } from "react";
import { Photo, type PhotoName } from "@/components/Photo";
import { useAuth } from "@/lib/auth";
import { CommunityHead } from "./community/parts";
import { EmptyState } from "./States";
import { goRoute } from "./live";
import { Btn, Ic } from "./rap_kit";
import { catalog } from "./rap_shell";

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
  postjob: "Write a job or a freelance project and publish it.",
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
  submissions: "Hand in your work, and check work others did for you.",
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
const JOURNEYS: { title: string; photo: PhotoName; steps: [route: string, label: string][] }[] = [
  {
    title: "Find a remote job",
    photo: "typing",
    steps: [
      ["onboarding", "Set up your profile"],
      ["recs", "See jobs that fit you"],
      ["alerts", "Turn on a job alert"],
      ["applications", "Track your applications"],
    ],
  },
  {
    title: "Hire someone",
    photo: "handshake",
    steps: [
      ["coprofile", "Set up your organisation page"],
      ["postjob", "Post a job"],
      ["candidates", "Review applicants"],
      ["contracts", "Send an offer"],
    ],
  },
  {
    title: "Work with a team",
    photo: "notes",
    steps: [
      ["projects", "Start a project board"],
      ["docs", "Write a shared document"],
      ["channels", "Chat in a channel"],
      ["meetings", "Schedule a meeting"],
    ],
  },
  {
    title: "Grow your network",
    photo: "pair",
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
  const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const areas = Object.entries(catalog)
    .map(([name, area]) => ({
      name,
      items: area.groups
        .flatMap((g) => g.items.map((item) => ({ item, group: g.label })))
        .filter(({ item: [route, label], group }) => {
          const text = [name, group, label, FEATURE_HELP[route] ?? ""].join(" ").toLowerCase();
          return words.every((w) => text.includes(w));
        }),
    }))
    .filter((a) => a.items.length);
  return (
    <div className="rap-gig rap-ac rap-cm rap-ex">
      <CommunityHead
        tone="blue"
        title="What do you want to do?"
        sub="Everything in one place."
        art="home"
        search={{ label: "Search features", value: q, onChange: setQ }}
        action={user && <Btn onClick={() => goRoute("assistant")}>Ask the assistant</Btn>}
      />
      {!words.length && (
        <div className="rap-ex-goals">
          {JOURNEYS.map((j, k) => (
            <section key={j.title} data-tone={k} aria-label={j.title}>
              <Photo name={j.photo} />
              <h2>{j.title}</h2>
              <ol>
                {j.steps.map(([route, label]) => (
                  <li key={route}>
                    <button type="button" onClick={() => goRoute(route)}>
                      {label}
                      <Ic n="right" s={18} />
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
      {!areas.length && (
        <EmptyState
          icon="search"
          title={`No feature matches “${q}”`}
          text="Try another word, like “calendar”."
          action={<Btn onClick={() => setQ("")}>Show everything</Btn>}
        />
      )}
      {areas.map(({ name, items }, k) => (
        <section key={name} aria-label={name} className="rap-ex-area">
          <h2>{name}</h2>
          <ul data-wide={words.length ? "" : undefined}>
            {items.map(({ item: [route, label, icon] }) => (
              <li key={route}>
                <button type="button" title={FEATURE_HELP[route]} onClick={() => goRoute(route)}>
                  <span data-tone={k % 6} aria-hidden="true">
                    <Ic n={icon} s={26} />
                  </span>
                  <span>
                    <b>{label}</b>
                    {!!words.length && <small>{FEATURE_HELP[route]}</small>}
                  </span>
                  {!user && !PUBLIC_ROUTES.has(route) && (
                    <em>
                      <Ic n="lock" s={15} />
                      <span className="sr-only">Sign in to use</span>
                    </em>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
