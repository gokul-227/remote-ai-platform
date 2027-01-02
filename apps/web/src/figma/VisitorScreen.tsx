import { Art, type ArtName } from "@/components/Art";
import { FEATURE_HELP } from "./Explore";
import { Ic } from "./icons";
import { goRoute } from "./live";

type Tone = "blue" | "violet" | "emerald" | "amber" | "rose" | "cyan";
type Look = { art: ArtName; tone: Tone; does: [icon: string, label: string][] };

const JOB: Look = {
  art: "jobs",
  tone: "blue",
  does: [
    ["spark", "Jobs that fit you"],
    ["bell", "Alerts for new ones"],
    ["check", "Every step tracked"],
  ],
};
const HIRE: Look = {
  art: "hiring",
  tone: "emerald",
  does: [
    ["briefcase", "Post in minutes"],
    ["users", "See who applied"],
    ["file", "Send the offer"],
  ],
};
const MONEY: Look = {
  art: "payments",
  tone: "emerald",
  does: [
    ["file", "Agree on steps"],
    ["check", "Approve the work"],
    ["wallet", "Keep a record"],
  ],
};
const BOARD: Look = {
  art: "projects",
  tone: "violet",
  does: [
    ["board", "Plan on a board"],
    ["users", "Share out tasks"],
    ["calendar", "See what is due"],
  ],
};
const WRITE: Look = {
  art: "docs",
  tone: "blue",
  does: [
    ["edit", "Write together"],
    ["link", "Share with a link"],
    ["layers", "Start from a template"],
  ],
};
const TALK: Look = {
  art: "inbox",
  tone: "rose",
  does: [
    ["chat", "Message anyone"],
    ["video", "Meet face to face"],
    ["phone", "Call in one tap"],
  ],
};

const LOOKS: Record<string, Look> = {
  alerts: JOB,
  applications: JOB,
  saved: JOB,
  recs: JOB,
  dash: JOB,
  codash: HIRE,
  cojobs: HIRE,
  candidates: HIRE,
  postjob: HIRE,
  ride: HIRE,
  contracts: MONEY,
  earnings: MONEY,
  copayments: MONEY,
  billing: MONEY,
  projects: BOARD,
  backlog: BOARD,
  timeline: BOARD,
  docs: WRITE,
  sheets: {
    ...WRITE,
    tone: "emerald",
    does: [
      ["grid", "Budgets and lists"],
      ["chart", "Formulas and charts"],
      ["users", "Edit together"],
    ],
  },
  slides: {
    ...WRITE,
    tone: "amber",
    does: [
      ["play", "Present full screen"],
      ["layers", "Ready templates"],
      ["users", "Edit together"],
    ],
  },
  files: {
    art: "files",
    tone: "cyan",
    does: [
      ["upload", "Drop files in"],
      ["folder", "Sort in folders"],
      ["link", "Share with a link"],
    ],
  },
  repos: {
    art: "tools",
    tone: "violet",
    does: [
      ["code", "Browse your code"],
      ["history", "See every change"],
      ["bug", "Follow issues"],
    ],
  },
  quality: {
    art: "tools",
    tone: "violet",
    does: [
      ["code", "Paste code or a link"],
      ["bug", "Find problems"],
      ["check", "Fix before you ship"],
    ],
  },
  messenger: TALK,
  channels: TALK,
  meetings: {
    ...TALK,
    does: [
      ["video", "Meet face to face"],
      ["link", "Invite with a link"],
      ["chat", "Chat while you talk"],
    ],
  },
  calls: {
    ...TALK,
    does: [
      ["phone", "Call in one tap"],
      ["video", "Turn on video"],
      ["history", "See past calls"],
    ],
  },
  notifications: {
    art: "alerts",
    tone: "amber",
    does: [
      ["bell", "All news in one list"],
      ["clock", "Nothing missed"],
      ["settings", "You choose what"],
    ],
  },
  profile: {
    art: "people",
    tone: "violet",
    does: [
      ["upload", "Import your CV"],
      ["star", "Show your skills"],
      ["eye", "You decide who sees it"],
    ],
  },
};

/** What a visitor sees in a member's tool: what it is for, and the way in. Signing in comes back to this tool. */
export default function VisitorScreen({
  route,
  title,
  help,
  onGo = goRoute,
}: {
  route: string;
  title: string;
  help?: string;
  onGo?: (route: "login" | "register") => void;
}) {
  const look = LOOKS[route] ?? JOB;
  return (
    <section className="rap-visitor" data-tone={look.tone} aria-labelledby="visitor-title">
      <div>
        <h1 id="visitor-title">{title}</h1>
        <p>{help ?? FEATURE_HELP[route] ?? "Part of your free account."}</p>
        <div className="rap-visitor-go">
          <button type="button" onClick={() => onGo("register")}>
            Create free account
          </button>
          <button type="button" onClick={() => onGo("login")}>
            Log in
          </button>
        </div>
      </div>
      <Art name={look.art} className="rap-visitor-art" />
      <ul>
        {look.does.map(([icon, label]) => (
          <li key={label}>
            <span aria-hidden="true">
              <Ic n={icon} s={24} />
            </span>
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
