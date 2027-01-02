import { FirstRun } from "./FirstRun";
import { InvitePrompt } from "./ReferralCard";
import { SureHost } from "./sure";
import { Suspense, lazy, useEffect, useState } from "react";
import { AUTH_ROUTES, goRoute, rememberReturnTo } from "./live";
import { SignupAlert } from "@/components/SignupAlert";
import { useAuth } from "@/lib/auth";
import api from "@/lib/api";
import { Company } from "./CompanyPage";
import { Jobs } from "./rap_jobs";
import { Btn, Card } from "./rap_kit";
import { AuthFlow } from "./rap_auth";
import { AppShell, catalog } from "./rap_shell";
import { trackOnce } from "@/lib/analytics";
import { withViewTransition } from "@/components/Motion";

// Screens load when first opened: a visitor on the job list doesn't download
// the admin console, project boards or workspace. Jobs, sign-in and the shell
// stay in the first bundle.
const MyNetwork = lazy(() => import("./People").then((m) => ({ default: m.MyNetwork })));
const Discover = lazy(() => import("./People").then((m) => ({ default: m.Discover })));
const Invitations = lazy(() => import("./People").then((m) => ({ default: m.InvitationsScreen })));
const MemberPage = lazy(() => import("./ProfilePage").then((m) => ({ default: m.MemberScreen })));
const Events = lazy(() => import("./community/Events").then((m) => ({ default: m.Events })));
const Feed = lazy(() => import("./rap_social").then((m) => ({ default: m.Feed })));
const Groups = lazy(() => import("./community/Groups").then((m) => ({ default: m.Groups })));
const Messenger = lazy(() => import("./inbox/Messages").then((m) => ({ default: m.Messages })));
const Notifications = lazy(() => import("./account/Notifications").then((m) => ({ default: m.Notifications })));
const Home = lazy(() => import("./rap_start").then((m) => ({ default: m.Home })));
const Dashboard = lazy(() => import("./home/dashboard").then((m) => ({ default: m.Dashboard })));
const Recs = lazy(() => import("./home/recs").then((m) => ({ default: m.Recs })));
const Applications = lazy(() => import("./home/applications").then((m) => ({ default: m.Applications })));
const Saved = lazy(() => import("./home/saved").then((m) => ({ default: m.Saved })));
const JobAlerts = lazy(() => import("./home/alerts").then((m) => ({ default: m.JobAlerts })));
const Companies = lazy(() => import("./home/companies").then((m) => ({ default: m.Companies })));
const Settings = lazy(() => import("./home/settings").then((m) => ({ default: m.Settings })));
const Onboarding = lazy(() => import("./home/onboarding").then((m) => ({ default: m.Onboarding })));
const CoDash = lazy(() => import("./home/co_dash").then((m) => ({ default: m.CoDash })));
const PostJob = lazy(() => import("./home/post_job").then((m) => ({ default: m.PostJob })));
const Candidates = lazy(() => import("./home/candidates").then((m) => ({ default: m.Candidates })));
const TalentPools = lazy(() => import("./TalentPools").then((m) => ({ default: m.TalentPools })));
const CoJobs = lazy(() => import("./home/co_jobs").then((m) => ({ default: m.CoJobs })));
const PersonPage = lazy(() => import("./ProfilePage").then((m) => ({ default: m.PersonPage })));
const Profile = lazy(() => import("./ProfilePage").then((m) => ({ default: m.Profile })));
const JobDetail = lazy(() => import("./rap_pages").then((m) => ({ default: m.JobDetail })));
const ContractSign = lazy(() => import("./ContractPages").then((m) => ({ default: m.ContractSign })));
const Workspace = lazy(() => import("./workplace/Workplace").then((m) => ({ default: m.Workspace })));
const CodeReview = lazy(() => import("./github/CodeReview").then((m) => ({ default: m.CodeReview })));
const GitHub = lazy(() => import("./github/GitHub").then((m) => ({ default: m.GitHub })));
const Security = lazy(() => import("./account/Security").then((m) => ({ default: m.Security })));
const Search = lazy(() => import("./rap_pages").then((m) => ({ default: m.Search })));
const CoProfile = lazy(() => import("./rap_pages").then((m) => ({ default: m.CoProfile })));
const Terms = lazy(() => import("./rap_pages").then((m) => ({ default: m.Terms })));
const Privacy = lazy(() => import("./rap_pages").then((m) => ({ default: m.Privacy })));
const Impressum = lazy(() => import("./rap_pages").then((m) => ({ default: m.Impressum })));
const NotFound = lazy(() => import("./rap_pages").then((m) => ({ default: m.NotFound })));
const GroupDetail = lazy(() => import("./rap_pages").then((m) => ({ default: m.GroupDetail })));
const Projects = lazy(() => import("./rap_projects").then((m) => ({ default: m.Projects })));
const TalentMatching = lazy(() => import("./rap_talent").then((m) => ({ default: m.TalentMatching })));
const Work = lazy(() => import("./FreelanceFind").then((m) => ({ default: m.Work })));
const Talent = lazy(() => import("./FreelanceHire").then((m) => ({ default: m.Talent })));
const Contracts = lazy(() => import("./ContractPages").then((m) => ({ default: m.Contracts })));
const Earnings = lazy(() => import("./FreelanceMoney").then((m) => ({ default: m.Earnings })));
const CoPayments = lazy(() => import("./FreelanceMoney").then((m) => ({ default: m.CoPayments })));
const Proposals = lazy(() => import("./FreelanceWork").then((m) => ({ default: m.Proposals })));
const Deliveries = lazy(() => import("./FreelanceWork").then((m) => ({ default: m.Deliveries })));
const Reviews = lazy(() => import("./FreelanceWork").then((m) => ({ default: m.Reviews })));
const WorkLedger = lazy(() => import("./FreelanceDiary").then((m) => ({ default: m.WorkLedger })));
const Meetings = lazy(() => import("./meetings/MeetingsPage").then((m) => ({ default: m.Meetings })));
const Support = lazy(() => import("./account/Support").then((m) => ({ default: m.Support })));
const Channels = lazy(() => import("./rap_collab").then((m) => ({ default: m.Channels })));
const Assistant = lazy(() => import("./assistant/Assistant").then((m) => ({ default: m.Assistant })));
const Office = lazy(() => import("./rap_office").then((m) => ({ default: m.Office })));
const Files = lazy(() => import("./rap_files").then((m) => ({ default: m.Files })));
const SharedFile = lazy(() => import("./rap_files").then((m) => ({ default: m.SharedFile })));
const Browser = lazy(() => import("./rap_collab").then((m) => ({ default: m.Browser })));
const GithubConnect = lazy(() => import("./rap_collab").then((m) => ({ default: m.GithubConnect })));
const Explore = lazy(() => import("./Explore").then((m) => ({ default: m.Explore })));
const HelpCenter = lazy(() => import("./account/Help").then((m) => ({ default: m.HelpCenter })));

/** Administration now lives in the separate staff console. */
function AdminMoved() {
  const url = "https://admin.remoteaiplatform.com";
  return (
    <div className="v2-page">
      <div className="rounded-xl border border-slate-200 bg-surface p-6">
        <h1 className="text-xl font-bold">Administration has moved</h1>
        <p className="mt-2 text-slate-600">Staff tools now live in the separate staff console.</p>
        <a className="mt-4 inline-block rounded-lg bg-brand px-4 py-2 font-semibold text-white" href={url}>
          Open the staff console
        </a>
      </div>
    </div>
  );
}

/** Screens that only make sense for a signed-in member. */
const ACCOUNT_ROUTES = ["settings", "privacydata", "notifysettings", "security"];
/** Tools that hold a member's own work. */
const WORK_TOOLS: Record<string, string> = {
  projects: "Projects",
  backlog: "Backlog",
  timeline: "Timeline",
  files: "Files",
  docs: "Docs",
  sheets: "Sheets",
  slides: "Slides",
  repos: "GitHub",
  quality: "Code review",
  channels: "Channels",
  meetings: "Meetings",
  calls: "Calls",
};
/** Member-only screens shown inside the shell: a visitor sees what it is and signs in (never a load error). */
export const MEMBER_ROUTES: Record<string, string> = {
  alerts: "Job alerts",
  applications: "Job tracker",
  saved: "Saved jobs",
  recs: "Jobs for you",
  dash: "Career insights",
  codash: "Hiring overview",
  cojobs: "My job postings",
  candidates: "Applicants",
  postjob: "Post a job",
  ride: "Suggested people",
  messenger: "Messages",
  notifications: "Notifications",
  billing: "Billing & plans",
  profile: "Your profile",
  contracts: "Contracts",
  earnings: "Payment records",
  copayments: "Payments to freelancers",
  ...WORK_TOOLS,
};

const VisitorScreen = lazy(() => import("./VisitorScreen"));
/** A link that names or shares one document, board or meeting opens that screen, which has its own way in. */
const ownLink = (route: string, id?: string | null) =>
  route in WORK_TOOLS && ((!!id && id !== "new") || /[?&](link|token|invite|code)=/.test(window.location.hash));

export const REG: Record<string, any> = {
  submissions: Deliveries,
  reviews: Reviews,
  worklog: WorkLedger,
  help: HelpCenter,
  explore: Explore,
  meetings: Meetings,
  support: Support,
  assistant: Assistant,
  channels: Channels,
  files: Files,
  sharedfile: () => <SharedFile token={readRoute().id} />,
  freelancework: () => <Work matched />,
  docs: () => <Office initial="DOC" />,
  sheets: () => <Office initial="SHEET" />,
  slides: () => <Office initial="SLIDES" />,
  invitations: Invitations,
  suggestions: Discover,
  member: () => <MemberPage id={readRoute().id} />,
  calls: () => <Meetings calls />,
  backlog: () => <Projects initial="backlog" />,
  timeline: () => <Projects initial="timeline" />,
  repos: GitHub,
  home: Home,
  notifysettings: () => <Settings initial="Notifications" />,
  privacydata: () => <Settings initial="Privacy" />,
  billing: () => <Settings initial="Billing" />,
  apps: () => <Settings initial="Connected accounts" />,
  browser: Browser,
  engineer: () => <PersonPage />,
  jobdetail: JobDetail,
  contractsign: ContractSign,
  workspace: Workspace,
  project: () => <Projects initial="workspace" />,
  quality: CodeReview,
  security: Security,
  search: Search,
  coprofile: CoProfile,
  copayments: CoPayments,
  taskmarket: Proposals,
  terms: Terms,
  privacy: Privacy,
  impressum: Impressum,
  group: GroupDetail,
  dash: Dashboard,
  recs: Recs,
  applications: Applications,
  saved: Saved,
  alerts: JobAlerts,
  engineers: Discover,
  companies: Companies,
  settings: Settings,
  onboarding: () => <Onboarding resume={window.location.hash === "#onboarding/resume"} />,
  codash: CoDash,
  postjob: PostJob,
  candidates: Candidates,
  pools: TalentPools,
  cojobs: CoJobs,
  admin: AdminMoved,
  projects: () => <Projects initial="board" />,
  ride: TalentMatching,
  jobs: Jobs,
  profile: Profile,
  network: MyNetwork,
  company: Company,
  work: Work,
  talent: Talent,
  contracts: Contracts,
  earnings: Earnings,
  feed: Feed,
  groups: Groups,
  events: () => <Events id={readRoute().id} />,
  messenger: Messenger,
  notifications: Notifications,
};

/**
 * Detail screens read the selected resource from browser storage. Putting its
 * id in the URL (#engineer/<id>) makes links shareable, refresh-safe and
 * bookmarkable: an id in the URL is written to that storage key before the
 * screen renders, and a bare #engineer is rewritten to include the stored id.
 */
export const ID_ROUTES: Record<string, { key: string; store: "local" | "session" }> = {
  engineer: { key: "rap-person-id", store: "session" },
  member: { key: "rap-member-id", store: "session" },
  jobdetail: { key: "rap-selected-job", store: "local" },
  company: { key: "rap-company-id", store: "session" },
  contractsign: { key: "rap-contract-id", store: "session" },
  group: { key: "rap-group-id", store: "session" },
  sharedfile: { key: "rap-shared-file", store: "session" },
};
const storeOf = (s: "local" | "session") => (s === "local" ? localStorage : sessionStorage);

// A malformed percent-escape ("#job/%E0%A4") makes decodeURIComponent throw,
// which would crash the whole app while reading its initial route. Keep the
// raw text instead so the link still reaches its page (UX-01).
const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** The names shown in the menu, as people would type them, for screens whose address differs. */
export const PLAIN_NAMES: Record<string, string> = {
  messages: "messenger",
  inbox: "messenger",
  chat: "messenger",
  people: "suggestions",
  connections: "network",
  freelance: "work",
  freelancers: "talent",
  workplace: "workspace",
  communities: "groups",
  dashboard: "dash",
  insights: "dash",
  boards: "projects",
  tasks: "projects",
  github: "repos",
  plans: "billing",
  plan: "billing",
  account: "settings",
  proposals: "taskmarket",
  offers: "taskmarket",
  applicants: "candidates",
  deliveries: "submissions",
  diary: "worklog",
  board: "projects",
  tools: "workspace",
  discover: "suggestions",
  tracker: "applications",
  payments: "earnings",
  time: "worklog",
};

export function readRoute(): { route: string; id: string | null } {
  const raw = (window.location.hash || "#feed").slice(1) || "feed";
  // "#settings?github=connected": the query is for the screen, not part of the route.
  const [head, ...rest] = raw.split("?")[0].split("/");
  const typed = head.toLowerCase() || "feed";
  const route = PLAIN_NAMES[typed] ?? typed;
  if (route !== typed)
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}#${route}${raw.slice(head.length)}`,
    );
  let id = rest.length ? safeDecode(rest.join("/")) : null;
  const spec = ID_ROUTES[route];
  if (spec) {
    try {
      if (id) storeOf(spec.store).setItem(spec.key, id);
      else {
        id = storeOf(spec.store).getItem(spec.key);
        if (id)
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}${window.location.search}#${route}/${encodeURIComponent(id)}`,
          );
      }
    } catch {
      // Storage unavailable (private mode): the URL id still identifies the page.
    }
  }
  return {
    route,
    id:
      spec || ["docs", "sheets", "slides", "events", "meetings", "feed", "coprofile", "taskmarket"].includes(route)
        ? id
        : null,
  };
}

const CATALOG_ROUTES = new Set(
  Object.values(catalog).flatMap((area) => area.groups.flatMap((g) => g.items.map(([route]) => route))),
);

function App() {
  const { user, updateUser, loading } = useAuth();
  const [loc, setLoc] = useState(readRoute);
  // The signed-in user is cached until sign-out: refresh it once per load so a name,
  // photo or professional profile changed on another device shows here too.
  useEffect(() => {
    if (!user?.id) return;
    let live = true;
    api
      .get("/auth/me")
      .then((r) => {
        if (!live || r.data?.id !== user.id) return;
        updateUser({
          full_name: r.data.full_name,
          avatar_url: r.data.avatar_url ?? undefined,
          has_professional_profile: r.data.has_professional_profile ?? undefined,
        });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Going to sign in remembers where you were, so signing in brings you back.
  const moveTo = (next: ReturnType<typeof readRoute>, from: ReturnType<typeof readRoute>) => {
    if (next.route === "login" && !AUTH_ROUTES.includes(from.route))
      rememberReturnTo(from.id ? `${from.route}/${encodeURIComponent(from.id)}` : from.route);
    return next;
  };
  useEffect(() => {
    if (!user && !loading && (ACCOUNT_ROUTES.includes(loc.route) || loc.route in MEMBER_ROUTES))
      rememberReturnTo(loc.id ? `${loc.route}/${encodeURIComponent(loc.id)}` : loc.route);
  }, [user, loading, loc.route, loc.id]);
  useEffect(() => {
    const f = () => withViewTransition(() => setLoc((from) => moveTo(readRoute(), from)));
    window.addEventListener("hashchange", f);
    // A click between the first render and this listener would otherwise change the address but not the screen.
    queueMicrotask(() =>
      setLoc((from) => {
        const now = readRoute();
        return now.route === from.route && now.id === from.id ? from : moveTo(now, from);
      }),
    );
    return () => window.removeEventListener("hashchange", f);
  }, []);
  const go = (x: string) => {
    goRoute(x);
    withViewTransition(() => setLoc((from) => moveTo(readRoute(), from)));
    window.scrollTo(0, 0);
  };
  // Visitors land on public job discovery rather than a members-only home feed.
  const r = !user && (loc.route === "feed" || loc.route === "home") ? "jobs" : loc.route;
  // Feature adoption: the first visit to each catalog screen in a tab session (no content, just the screen).
  useEffect(() => {
    if (!user?.id) return;
    if (r === "onboarding")
      trackOnce("onboarding", "onboarding_started", { step: loc.id === "resume" ? "resume" : "profile" });
    else if (CATALOG_ROUTES.has(r)) trackOnce(`f:${r}`, "feature_used", { feature: r });
  }, [r, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Account settings belong to a signed-in member: a visitor signs in first and comes back here.
  const accountOnly = !user && !loading && ACCOUNT_ROUTES.includes(r);
  if (accountOnly) return <AuthFlow key="login" route="login" go={go} />;
  if (AUTH_ROUTES.includes(r)) return <AuthFlow key={r} route={r} go={go} />;
  const Page = REG[r] || NotFound;
  const firstRun = user?.has_professional_profile === false && !loc.id && (r === "feed" || r === "home");
  const screen =
    !user && !loading && r in MEMBER_ROUTES && !ownLink(r, loc.id) ? (
      <VisitorScreen key={r} route={r} title={MEMBER_ROUTES[r]} />
    ) : (
      <Page key={`${r}/${r === "network" ? window.location.hash : (loc.id ?? "")}`} go={go} />
    );
  return (
    <AppShell r={r} go={go}>
      {user && <SignupAlert key={`signup-${user.id}`} created={user.created_at} />}
      <SureHost />
      {user && <InvitePrompt key={`invite-${user.id}`} />}
      {/* Remount when the resource changes so a screen never shows the previous one. */}
      <Suspense fallback={<p className="p-8 text-slate-500">Loading…</p>}>
        {firstRun ? <FirstRun>{screen}</FirstRun> : screen}
      </Suspense>
    </AppShell>
  );
}

export default App;
