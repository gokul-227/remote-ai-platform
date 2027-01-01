import { useAuth } from "@/lib/auth";
import { EventsRail, JobsRail, PeopleRail } from "./FeedCards";
import { goRoute, useApi } from "./live";
import { Ic } from "./rap_kit";

/**
 * The right column on section pages (Jobs, Work, Network, Messages, Account), like Home's: real,
 * section-specific cards so a page with little of its own content still reads as a full page.
 * Every card hides itself when it has nothing real to show.
 */
const JOBS = ["recs", "saved", "applications", "dash", "codash", "cojobs", "candidates", "ride", "postjob"];
// Hiring screens: someone reviewing applicants does not need their own profile score or job alerts there.
const HIRING = ["codash", "cojobs", "candidates", "ride", "postjob"];
const WORK = [
  "freelancework",
  "taskmarket",
  "contracts",
  "submissions",
  "worklog",
  "earnings",
  "reviews",
  "copayments",
];
const PEOPLE = [
  "network",
  "suggestions",
  "invitations",
  "companies",
  "groups",
  "events",
  "notifications",
  "calls",
  "meetings",
  "assistant",
  "search",
];
const ACCOUNT = ["settings", "notifysettings", "privacydata", "security", "billing", "apps", "help", "support"];

export const SECTION_RAIL_ROUTES = new Set([...JOBS, ...WORK, ...PEOPLE, ...ACCOUNT]);

export function SectionRail({ route }: { route: string }) {
  if (HIRING.includes(route))
    return (
      <>
        <PeopleRail />
        <JobsRail />
      </>
    );
  if (JOBS.includes(route))
    return (
      <>
        <ProfileStrengthRail />
        {route !== "recs" && <JobsRail />}
        <AlertsRail />
      </>
    );
  if (WORK.includes(route))
    return (
      <>
        <CreditsRail />
        <ProfileStrengthRail />
        <JobsRail />
      </>
    );
  if (ACCOUNT.includes(route))
    return (
      <>
        <AccountRail />
        <ProfileStrengthRail />
        <HelpRail />
      </>
    );
  return (
    <>
      {route !== "suggestions" && <PeopleRail />}
      {route !== "events" && <EventsRail />}
      <JobsRail />
    </>
  );
}

function Meter({ v }: { v: number }) {
  return (
    <span className="rap-rail-meter" aria-hidden="true">
      <span style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
    </span>
  );
}

/** Profile completeness from the member's own profile score. */
function ProfileStrengthRail() {
  const { user } = useAuth();
  const has = user && (user as { has_professional_profile?: boolean }).has_professional_profile !== false;
  const me = useApi<{ profile_score?: number | null; headline?: string | null }>(has ? "/engineers/me" : null);
  const score = me.data?.profile_score;
  if (!has || score == null) return null;
  return (
    <section aria-label="Profile strength" className="rap-rail-card">
      <div className="rap-rail-head">
        <h3>Profile strength</h3>
        <button onClick={() => goRoute("profile")}>Edit profile</button>
      </div>
      <p className="rap-rail-figure">
        <b>{Math.round(score)}%</b> complete
      </p>
      <Meter v={score} />
      {score < 100 && (
        <p className="rap-rail-note">Add skills and experience to help hiring teams understand your background.</p>
      )}
    </section>
  );
}

type SavedSearch = { id: string; name: string; alerts?: boolean };

/** The member's saved searches and whether each one sends job alerts. */
function AlertsRail() {
  const { user } = useAuth();
  const list = useApi<SavedSearch[]>(user ? "/jobs/saved-searches" : null);
  const rows = (Array.isArray(list.data) ? list.data : []).slice(0, 4);
  if (!user || list.loading || list.error) return null;
  return (
    <section aria-label="Your job alerts" className="rap-rail-card">
      <div className="rap-rail-head">
        <h3>Your job alerts</h3>
        <button onClick={() => goRoute(rows.length ? "alerts" : "jobs")}>{rows.length ? "Manage" : "Search jobs"}</button>
      </div>
      {rows.length ? (
        rows.map((s) => (
          <button key={s.id} className="rap-rail-row" onClick={() => goRoute("jobs")}>
            <span className="rap-rail-icon" aria-hidden="true">
              <Ic n={s.alerts ? "bell" : "search"} s={18} />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <b className="block truncate">{s.name}</b>
              <span className="block truncate">{s.alerts ? "Alert on" : "Saved search, alert off"}</span>
            </span>
          </button>
        ))
      ) : (
        <p className="rap-rail-note">Search for jobs and turn on a job alert to hear about new matches first.</p>
      )}
    </section>
  );
}

type Credits = {
  balances?: { proposals?: { available: number; monthly_remaining: number; included_monthly: number } };
};

/** Proposals the member can still send this month. */
function CreditsRail() {
  const { user } = useAuth();
  const me = useApi<Credits>(user ? "/billing/me" : null);
  const p = me.data?.balances?.proposals;
  if (!p) return null;
  const used = Math.max(0, p.included_monthly - p.monthly_remaining);
  return (
    <section aria-label="Proposal credits" className="rap-rail-card">
      <div className="rap-rail-head">
        <h3>Proposal credits</h3>
        <button onClick={() => goRoute("billing")}>Details</button>
      </div>
      <p className="rap-rail-figure">
        <b>{p.available}</b> available
      </p>
      <Meter v={p.included_monthly ? (used / p.included_monthly) * 100 : 0} />
      <p className="rap-rail-note">
        {p.monthly_remaining} of {p.included_monthly} monthly proposals left.
      </p>
    </section>
  );
}

/** A short account checklist from what the app already knows. */
function AccountRail() {
  const { user } = useAuth();
  const mfa = useApi<{ enabled: boolean; available: boolean }>(user ? "/auth/mfa/status" : null);
  if (!user) return null;
  const items: [string, boolean, string][] = [
    ["Add your full name", !!user.full_name?.trim(), "settings"],
    ["Add a profile photo", !!(user as { avatar_url?: string | null }).avatar_url, "profile"],
  ];
  if (mfa.data?.available) items.push(["Turn on two-step sign-in", mfa.data.enabled, "security"]);
  const done = items.filter((i) => i[1]).length;
  return (
    <section aria-label="Account checklist" className="rap-rail-card">
      <div className="rap-rail-head">
        <h3>Your account</h3>
        <span className="rap-rail-count">
          {done} of {items.length} done
        </span>
      </div>
      {items.map(([label, ok, to]) => (
        <button
          key={label}
          className="rap-rail-row"
          onClick={() => goRoute(to)}
        >
          <span className={ok ? "rap-rail-icon done" : "rap-rail-icon"} aria-hidden="true">
            <Ic n={ok ? "check" : "plus"} s={18} />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <b className="block truncate">{label}</b>
            <span className="block truncate">{ok ? "Done" : "Not yet"}</span>
          </span>
        </button>
      ))}
    </section>
  );
}

/** Where to get help. */
function HelpRail() {
  const links: [string, string, string][] = [
    ["Help center", "Guides for every part of Remote AI", "help"],
    ["Support tickets", "Ask the team and follow replies", "support"],
    ["Privacy and data", "Download or delete your data", "privacydata"],
  ];
  return (
    <section aria-label="Help" className="rap-rail-card">
      <div className="rap-rail-head">
        <h3>Help</h3>
      </div>
      {links.map(([label, sub, to]) => (
        <button key={to} className="rap-rail-row" onClick={() => goRoute(to)}>
          <span className="rap-rail-icon" aria-hidden="true">
            <Ic n={to === "help" ? "question" : to === "support" ? "inbox" : "lock"} s={18} />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <b className="block truncate">{label}</b>
            <span className="block truncate">{sub}</span>
          </span>
        </button>
      ))}
    </section>
  );
}
