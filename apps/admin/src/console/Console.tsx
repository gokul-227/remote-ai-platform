"use client";

import { NewsFeeds } from "./feeds";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { getSession, onSessionChange, sendCode, signOut, verifyCode, type StaffSession } from "@/lib/session";
import { ApiError, api, publicGet } from "@/lib/client";
import { CONSOLE_ENV, envLabel, envMatches } from "@/lib/env";
import { AreasContext, EmptyDestination, State, errText, useCellLabels, useHeadActionSpace, useRailCounts } from "./kit";
import { Ic } from "./icons";
import { BrandLogo } from "./logo";
import { type HeadScene, PageHeadArt, RailShieldArt, SignInArt } from "./illustrations";
import { Incidents } from "./incidents";
import { BillingEntitlements, BillingPrices, BillingPurchases, BillingRevenue, BillingSubscriptions } from "./billing";
import { OperationsInventory } from "./inventory";
import { Background } from "./background";
import { Backups, ServiceCatalogue } from "./catalogue";
import { GrowthScreen } from "./growth";
import { FeatureFlags, StaffRoles } from "./staff";
import { PlatformOperations, ProjectPortfolio } from "./operations";
import { DeployStatus } from "./dashboard";
import {
  Announcements,
  AssistantActivity,
  Audit,
  AiUsage,
  Contracts,
  GoogleSearch,
  Integrations,
  JobSources,
  Jobs,
  Moderation,
  Organisations,
  Overview,
  People,
  Support,
  SystemStatus,
  UsageLimits,
  Verifications,
} from "./modules";

interface Me {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
}
interface Version {
  environment: string;
  git_sha: string;
  version: string;
}

// Ten sections, each with named groups of screens. The left navigation lists
// every section (each with its own colour); the section in use opens to show its
// screens. Every screen is addressable as #screen.
type Screen = [key: string, label: string, icon: string];
const SECTIONS: {
  name: string;
  tab: string;
  icon: string;
  /** Module colour (sidebar marker, page header); see .accent-* in globals.css. */
  accent: string;
  blurb: string;
  groups: { label: string; items: Screen[] }[];
}[] = [
  {
    name: "Dashboard",
    accent: "blue",
    tab: "Dashboard",
    icon: "home",
    blurb: "Operations at a glance",
    groups: [{ label: "", items: [["overview", "Operations overview", "chart"]] }],
  },
  {
    name: "Growth",
    accent: "teal",
    tab: "Growth",
    icon: "chart",
    blurb: "Sign-ups, activation, retention and sources",
    groups: [{ label: "", items: [["growth", "Growth", "chart"]] }],
  },
  {
    name: "User Management",
    accent: "indigo",
    tab: "Users",
    icon: "users",
    blurb: "Accounts, staff and verification",
    groups: [
      {
        label: "Users",
        items: [
          ["users", "User directory", "users"],
          ["staff", "Staff & roles", "shield"],
        ],
      },
      { label: "Organisations", items: [["companies", "Company directory", "building"]] },
      { label: "Trust", items: [["verifications", "Identity verification", "check"]] },
    ],
  },
  {
    name: "Trust & Safety",
    accent: "red",
    tab: "Safety",
    icon: "shield",
    blurb: "Reports, decisions and restrictions",
    groups: [
      {
        label: "Moderation",
        items: [
          ["reports", "Review queue", "flag"],
          ["decisions", "Moderation history", "clock"],
        ],
      },
      { label: "Enforcement", items: [["restricted", "Restricted accounts", "lock"]] },
    ],
  },
  {
    name: "Marketplace",
    accent: "teal",
    tab: "Marketplace",
    icon: "briefcase",
    blurb: "Jobs, sources and contracts",
    groups: [
      {
        label: "Jobs",
        items: [
          ["jobs", "Job listings", "briefcase"],
          ["sources", "Job sources", "globe"],
          ["feeds", "News feeds", "list"],
          ["background", "Background processing", "layers"],
        ],
      },
      { label: "Freelancing", items: [["contracts", "Contracts", "file"]] },
    ],
  },
  {
    name: "Delivery Operations",
    accent: "violet",
    tab: "Delivery",
    icon: "layers",
    blurb: "Projects, workload and collaboration",
    groups: [
      {
        label: "Delivery",
        items: [
          ["portfolio", "Project portfolio", "briefcase"],
          ["operations", "Platform operations", "chart"],
        ],
      },
    ],
  },
  {
    name: "Billing & Revenue",
    accent: "green",
    tab: "Billing",
    icon: "chart",
    blurb: "Paid features, refunds and prices",
    groups: [
      {
        label: "Billing",
        items: [
          ["revenue", "Revenue", "chart"],
          ["purchases", "Purchases & refunds", "list"],
          ["subscriptions", "Subscriptions", "user"],
          ["entitlements", "Entitlements", "shield"],
          ["prices", "Prices", "layers"],
        ],
      },
    ],
  },
  {
    name: "Customer Support",
    accent: "orange",
    tab: "Support",
    icon: "chat",
    blurb: "Tickets and service levels",
    groups: [
      {
        label: "Tickets",
        items: [
          ["tickets", "Ticket queue", "inbox"],
          ["mytickets", "My assigned tickets", "user"],
          ["resolved", "Resolved tickets", "check"],
        ],
      },
    ],
  },
  {
    name: "AI & Automation",
    accent: "pink",
    tab: "AI",
    icon: "spark",
    blurb: "Usage, allowances and assistant actions",
    groups: [
      {
        label: "Usage",
        items: [
          ["ai", "AI usage & allowances", "chart"],
          ["assistant", "Assistant activity", "spark"],
        ],
      },
    ],
  },
  {
    name: "Platform Configuration",
    accent: "slate",
    tab: "Platform",
    icon: "layers",
    blurb: "Flags, integrations and health",
    groups: [
      {
        label: "Settings",
        items: [
          ["flags", "Feature flags", "flag"],
          ["integrations", "Integrations", "link"],
          ["announcements", "Announcements", "bell"],
        ],
      },
      {
        label: "Health",
        items: [
          ["status", "System status", "zap"],
          ["deploy", "Deploy & containers", "layers"],
          ["incidents", "Incidents", "bell"],
          ["inventory", "Operations inventory", "layers"],
          ["catalogue", "Service catalogue", "layers"],
          ["backups", "Backups", "shield"],
          ["usage", "Usage & limits", "chart"],
          ["google", "Google search", "search"],
        ],
      },
    ],
  },
  {
    name: "Compliance & Audit",
    accent: "amber",
    tab: "Compliance",
    icon: "list",
    blurb: "Who did what, and when",
    groups: [
      {
        label: "Audit",
        items: [
          ["audit", "Audit log", "list"],
          ["security", "Security events", "lock"],
        ],
      },
    ],
  },
];
/** Each area's own page-head drawing. */
export const HEAD_SCENES: Record<string, HeadScene> = {
  Dashboard: "chart",
  Growth: "growth",
  "User Management": "people",
  "Trust & Safety": "shield",
  Marketplace: "briefcase",
  "Delivery Operations": "board",
  "Billing & Revenue": "coins",
  "Customer Support": "chat",
  "AI & Automation": "robot",
  "Platform Configuration": "switches",
  "Compliance & Audit": "scroll",
};
/** One line under each page title: what the screen is for. */
export const DESCRIPTIONS: Record<string, string> = {
  overview: "Key figures, open queues, service health and the live deploy in one place.",
  growth: "Sign-ups, activation, retention cohorts, funnel, feature use, sources and support, from the platform's own data.",
  users: "Find any member account, open its details and change access with a recorded reason.",
  staff: "Who has staff access and which console roles they hold.",
  companies: "Organisations on the platform, who owns each one and what they run.",
  verifications: "Identity checks waiting for a decision, plus past outcomes.",
  reports: "Content and accounts members reported that still need a decision.",
  decisions: "Every moderation decision taken, with who took it and why.",
  restricted: "Accounts that are currently deactivated, and the option to restore them.",
  jobs: "Imported and posted job listings; hide or restore a listing.",
  sources: "Where jobs are imported from and how the latest runs went.",
  feeds: "Outside news and article feeds shown to members, their health and a switch for each.",
  background: "Scheduled jobs, workers and their latest heartbeats.",
  contracts: "Freelance contracts between clients and professionals.",
  portfolio: "Delivery projects across the platform, their status and owners.",
  operations: "Workload and collaboration activity across the platform.",
  revenue: "Recurring and one-off income, by revenue stream.",
  purchases: "One-off purchases; issue a refund with a recorded reason.",
  subscriptions: "Recurring plans and where each subscription stands.",
  entitlements: "Paid features each account can use, with manual grants.",
  prices: "The prices members see for each paid feature.",
  tickets: "Open support requests, oldest service-level deadline first.",
  mytickets: "Support requests assigned to you.",
  resolved: "Support requests that have been resolved.",
  ai: "AI calls and tokens used, against the limits in force.",
  assistant: "Actions the in-app assistant proposed or carried out.",
  flags: "Turn platform features on or off per environment.",
  integrations: "Services the platform depends on, what each one does and its runbook.",
  announcements: "Banners shown to members across the app.",
  status: "Live health checks for every service the API depends on.",
  deploy: "The running version and the health of each container.",
  incidents: "Outages and degradations, their timeline and resolution.",
  inventory: "API domains mounted in this deployment, and the evidence behind backups.",
  catalogue: "Every service, who owns it and how it is monitored.",
  backups: "Database backups and when the last one succeeded.",
  usage: "Free-tier limits and how close the platform is to each one.",
  google: "How the platform shows up in Google search.",
  audit: "Every staff and system action, newest first.",
  security: "Sign-ins, role changes and other security-relevant events.",
};

/** API area behind each screen; a role that cannot read it does not see the screen (the API still decides). */
export const AREAS: Record<string, string> = {
  overview: "dashboard",
  growth: "growth",
  users: "users",
  staff: "me",
  companies: "companies",
  verifications: "trust",
  reports: "moderation",
  decisions: "moderation",
  restricted: "users",
  jobs: "jobs",
  sources: "sync-logs",
  feeds: "feed",
  background: "background",
  contracts: "contracts",
  portfolio: "operations",
  operations: "operations",
  revenue: "billing",
  purchases: "billing",
  subscriptions: "billing",
  entitlements: "billing",
  prices: "billing",
  tickets: "support",
  mytickets: "support",
  resolved: "support",
  ai: "ai-usage",
  assistant: "assistant-actions",
  flags: "feature-flags",
  integrations: "slack",
  announcements: "announcements",
  status: "health",
  deploy: "deploy",
  incidents: "incidents",
  inventory: "operations",
  catalogue: "catalogue",
  backups: "backups",
  usage: "usage",
  google: "search-status",
  audit: "audit-events",
  security: "audit-events",
};

const ALL = SECTIONS.flatMap((s) =>
  s.groups.flatMap((g) =>
    g.items.map(([k, l, icon]) => ({ key: k, label: l, icon, section: s.name, group: g.label, accent: s.accent })),
  ),
);
/** Centred top-bar tabs (desktop) and the phone bottom bar: the busiest areas, one tap away. */
const TOP_TABS: [key: string, label: string, icon: string][] = [
  ["overview", "Dashboard", "home"],
  ["users", "Users", "users"],
  ["reports", "Trust & Safety", "shield"],
  ["jobs", "Marketplace", "briefcase"],
  ["tickets", "Support", "inbox"],
];
const shortcuts = ["users", "mytickets", "reports", "status", "audit"].map((key) =>
  ALL.find((item) => item.key === key)!,
);

const screenFromHash = () => {
  const k = typeof window === "undefined" ? "" : window.location.hash.replace(/^#/, "");
  return ALL.some((x) => x.key === k) ? k : "overview";
};

export default function Console() {
  const [session, setSession] = useState<StaffSession | null | undefined>(undefined);
  const [me, setMe] = useState<Me | null>(null);
  const [meErr, setMeErr] = useState("");
  const [version, setVersion] = useState<Version | null>(null);
  const [screen, setScreen] = useState("overview");
  const [menu, setMenu] = useState(false);
  // Phones: the section's screen list folds behind a toggle above the page.
  const [sideOpen, setSideOpen] = useState(false);
  const [explore, setExplore] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  useEffect(() => {
    try {
      setShowGuide(localStorage.getItem("rap-admin-guide") !== "dismissed");
    } catch {}
  }, []);
  const [collapsed, setCollapsed] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  useCellLabels(mainRef);
  useHeadActionSpace(mainRef);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== "k" ||
        !search.current ||
        document.querySelector('[aria-modal="true"]')
      )
        return;
      event.preventDefault();
      setMenu(false);
      search.current.focus();
      search.current.select();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);
  const [menuQ, setMenuQ] = useState("");
  const [hitIndex, setHitIndex] = useState(0);
  const [theme, setTheme] = useState(() => {
    try {
      return (
        localStorage.getItem("rap-theme") ||
        "light"
      );
    } catch {
      return "light";
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light";
    try {
      localStorage.setItem("rap-theme", theme);
    } catch {}
  }, [theme]);
  useEffect(() => {
    const sync = () => {
      setScreen(screenFromHash());
      setCollapsed(false);
      setMenuQ("");
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => {
    if (!menu && !sideOpen) return;
    const close = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenu(false);
      setSideOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menu, sideOpen]);
  const open = (k: string) => {
    setExplore(false);
    setCollapsed(false);
    setMenuQ("");
    window.location.hash = k;
    setScreen(k);
    setMenu(false);
  };

  useEffect(() => {
    getSession().then(setSession);
    const unsubscribe = onSessionChange(setSession);
    publicGet<Version>("/health/version")
      .then(setVersion)
      .catch(() => setVersion(null));
    return unsubscribe;
  }, []);

  // An expired or revoked session goes back to the sign-in screen, which says why.
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    const end = () => {
      setEnded(true);
      void signOut();
    };
    window.addEventListener("rap-session-ended", end);
    return () => window.removeEventListener("rap-session-ended", end);
  }, []);

  useEffect(() => {
    if (session) setEnded(false);
    if (!session) {
      setMe(null);
      return;
    }
    let live = true;
    setMe(null);
    setMeErr("");
    api<Me>("/auth/me")
      .then((r) => {
        if (live) setMe(r.data);
      })
      .catch((e) => {
        if (!live) return;
        // 401 is handled by the session-ended event above.
        if (!(e instanceof ApiError && e.status === 401)) setMeErr(errText(e));
      });
    return () => {
      live = false;
    };
  }, [session]);

  // Optional two-step sign-in: a staff session that still needs its code sees only the code screen.
  const [mfaNeeded, setMfaNeeded] = useState<boolean | null>(null);
  useEffect(() => {
    if (!me || me.role !== "ADMIN") return;
    let live = true;
    api<{ enabled: boolean; session_verified: boolean }>("/auth/mfa/status")
      .then((r) => {
        if (live) setMfaNeeded(Boolean(r.data.enabled && !r.data.session_verified));
      })
      .catch(() => { if (live) setMfaNeeded(false); });
    return () => {
      live = false;
      setMfaNeeded(null);
    };
  }, [me]);
  // What this member's staff roles cover. Until it is known (or if the API cannot say) nothing is hidden.
  const [areas, setAreas] = useState<string[] | null>(null);
  const [permsReady, setPermsReady] = useState(false);
  // Auditors are read-only everywhere: show actions as disabled instead of letting the API refuse them.
  const [readOnlyRole, setReadOnlyRole] = useState(false);
  useEffect(() => {
    setAreas(null);
    setReadOnlyRole(false);
    setPermsReady(false);
    if (!me || me.role !== "ADMIN" || mfaNeeded !== false) return;
    let live = true;
    api<{ read_areas?: string[]; roles?: string[] }>("/admin/me/permissions")
      .then((r) => {
        if (!live) return;
        setAreas(r.data.read_areas?.length ? r.data.read_areas : null);
        const roles = r.data.roles ?? [];
        setReadOnlyRole(roles.length > 0 && roles.every((x) => x === "auditor"));
      })
      .catch(() => {})
      .finally(() => live && setPermsReady(true));
    return () => {
      live = false;
    };
  }, [me, mfaNeeded]);
  const counts = useRailCounts(me?.role === "ADMIN" && mfaNeeded === false && permsReady, screen, areas);
  useEffect(() => {
    const label = ALL.find((x) => x.key === screen)?.label;
    if (me?.role === "ADMIN" && label) document.title = `${label} · Operations console`;
  }, [screen, me]);

  const writable = envMatches(version?.environment) && !readOnlyRole;
  const envClass = version && !envMatches(version?.environment) ? "mismatch" : envLabel(CONSOLE_ENV)?.toLowerCase();

  if (session === undefined) return <Pending text="Loading…" />;
  if (!session) return <SignIn ended={ended} />;
  if (meErr) return <Blocked text={meErr} />;
  if (!me) return <Pending text="Checking access…" />;
  // Display gate only; every admin endpoint enforces the ADMIN role itself.
  if (me.role !== "ADMIN") return <Blocked text="This account does not have staff access." />;
  if (mfaNeeded === null) return <Pending text="Checking access…" />;
  if (mfaNeeded) return <TwoStepGate onDone={() => setMfaNeeded(false)} />;

  const here = ALL.find((x) => x.key === screen) ?? ALL[0];
  const can = (key: string) => !areas || areas.includes(AREAS[key]);
  const sections = SECTIONS.map((s) => ({
    ...s,
    groups: s.groups
      .map((g) => ({ ...g, items: g.items.filter(([k]) => can(k)) }))
      .filter((g) => g.items.length),
  })).filter((s) => s.groups.length);
  const section = SECTIONS.find((x) => x.name === here.section) ?? SECTIONS[0];
  const view: Record<string, ReactNode> = {
    overview: <Overview />,
    growth: <GrowthScreen />,
    users: <People writable={writable} meId={me.id} />,
    staff: <StaffRoles writable={writable} meId={me.id} />,
    companies: <Organisations />,
    verifications: <Verifications writable={writable} />,
    reports: <Moderation writable={writable} />,
    decisions: <Moderation writable={writable} history />,
    restricted: <People writable={writable} meId={me.id} preset="&is_active=false" title="Restricted accounts" />,
    jobs: <Jobs writable={writable} />,
    sources: <JobSources />,
    feeds: <NewsFeeds writable={writable} />,
    background: <Background writable={writable} />,
    incidents: <Incidents writable={writable} />,
    revenue: <BillingRevenue />,
    purchases: <BillingPurchases writable={writable} />,
    subscriptions: <BillingSubscriptions />,
    entitlements: <BillingEntitlements writable={writable} />,
    prices: <BillingPrices writable={writable} />,
    inventory: <OperationsInventory />,
    catalogue: <ServiceCatalogue />,
    backups: <Backups />,
    contracts: <Contracts />,
    operations: <PlatformOperations />,
    portfolio: <ProjectPortfolio writable={writable} />,
    tickets: <Support writable={writable} meId={me.id} />,
    mytickets: <Support writable={writable} meId={me.id} initial="assignee=me" title="My assigned tickets" />,
    resolved: <Support writable={writable} meId={me.id} initial="status=RESOLVED" title="Resolved tickets" />,
    ai: <AiUsage />,
    assistant: <AssistantActivity />,
    flags: <FeatureFlags writable={writable} />,
    integrations: <Integrations />,
    announcements: <Announcements writable={writable} />,
    status: <SystemStatus />,
    deploy: <DeployStatus />,
    usage: <UsageLimits />,
    google: <GoogleSearch />,
    audit: <Audit />,
    security: <Audit prefix="auth.,admin.user.,admin.bootstrap" title="Security events" />,
  };

  const query = menuQ.trim().toLowerCase();
  const hits = query
    ? ALL.filter((x) => {
        if (!can(x.key)) return false;
        const text = [x.label, x.group, x.section, DESCRIPTIONS[x.key], x.key].join(" ").toLowerCase();
        return query.split(/\s+/).every((part) => text.includes(part));
      }).sort(
        (a, b) => Number(b.label.toLowerCase().startsWith(query)) - Number(a.label.toLowerCase().startsWith(query)),
      )
    : [];
  const active = Math.min(hitIndex, Math.max(hits.length - 1, 0));
  const selectHit = (key: string) => {
    setSideOpen(false);
    open(key);
    document.getElementById("console-main")?.focus();
  };
  const first = (sec: Pick<(typeof SECTIONS)[number], "groups">) => sec.groups[0].items[0][0];
  // A closed section shows what waits inside it; "My assigned tickets" is already part of the queue.
  const sectionCount = (sec: Pick<(typeof SECTIONS)[number], "groups">) =>
    sec.groups
      .flatMap((g) => g.items)
      .filter(([k]) => k !== "mytickets")
      .reduce((n, [k]) => n + (counts[k] ?? 0), 0);
  const initial = (me.full_name || me.email).trim().charAt(0).toUpperCase();
  return (
    <AreasContext.Provider value={areas}>
    <div className="app">
      <a
        className="skip-link"
        href="#console-main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("console-main")?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="top">
        <div className="top-left">
          <button
            className="side-toggle"
            aria-label={sideOpen ? "Hide screens" : "Show screens"}
            aria-expanded={sideOpen}
            aria-controls="console-side-nav"
            onClick={() => setSideOpen(!sideOpen)}
          >
            <Ic n={sideOpen ? "x" : "menu"} s={20} />
          </button>
          <button className="logo" aria-label="Operations console home" onClick={() => open("overview")}>
            <BrandLogo s={40} />
          </button>
          <div
            className="top-search"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setMenuQ("");
            }}
          >
            <Ic n="search" s={18} />
            <input
              ref={search}
              aria-keyshortcuts="Control+k Meta+k"
              role="combobox"
              aria-label="Find a console screen"
              aria-expanded={!!menuQ.trim()}
              aria-controls="console-search-results"
              aria-autocomplete="list"
              aria-activedescendant={hits.length ? `console-hit-${hits[active].key}` : undefined}
              placeholder="Search"
              value={menuQ}
              onChange={(e) => {
                setMenuQ(e.target.value);
                setHitIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setMenuQ("");
                } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && hits.length) {
                  e.preventDefault();
                  const next = (active + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length;
                  setHitIndex(next);
                  document.getElementById(`console-hit-${hits[next].key}`)?.scrollIntoView?.({ block: "nearest" });
                } else if (e.key === "Enter" && hits.length) {
                  selectHit(hits[active].key);
                }
              }}
            />
            {!menuQ && <kbd aria-hidden="true">⌘ / Ctrl K</kbd>}
            {menuQ.trim() && (
              <div className="search-results" id="console-search-results" role="listbox" aria-label="Matching screens">
                {hits.length ? (
                  hits.map((x, i) => (
                    <button
                      key={x.key}
                      id={`console-hit-${x.key}`}
                      role="option"
                      tabIndex={-1}
                      aria-selected={i === active}
                      onMouseEnter={() => setHitIndex(i)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectHit(x.key)}
                    >
                      <span className={`nav-icon small accent-${x.accent}`} aria-hidden>
                        <Ic n={x.icon} s={15} />
                      </span>
                      <b>{x.label}</b>
                      <span>{x.group ? `${x.section} · ${x.group}` : x.section}</span>
                    </button>
                  ))
                ) : (
                  <p className="search-empty" role="status">
                    No screen matches &ldquo;{menuQ.trim()}&rdquo;
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
        <nav className="top-tabs" aria-label="Main areas">
          {TOP_TABS.filter(([k]) => can(k)).map(([k, label, icon]) => {
            const on = ALL.find((x) => x.key === k)?.section === here.section;
            return (
              <button
                key={k}
                type="button"
                className="top-tab"
                aria-label={label}
                title={label}
                aria-current={on ? "true" : undefined}
                onClick={() => open(k)}
              >
                <Ic n={icon} s={24} />
                {!!counts[k] && <span className="top-tab-count">{counts[k]! > 99 ? "99+" : counts[k]}</span>}
              </button>
            );
          })}
        </nav>
        <div className="top-right">
          <span className={`env ${envClass}`}>
            {version && !writable ? "READ-ONLY" : (envLabel(CONSOLE_ENV) ?? "").toUpperCase()}
          </span>
          {can("audit") && (
            <button className="round" aria-label="Open audit log" title="Audit log" onClick={() => open("audit")}>
              <Ic n="list" s={20} />
            </button>
          )}
          <button
            className="round"
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            <Ic n={theme === "dark" ? "sun" : "moon"} s={20} />
          </button>
          <button className="avatar" aria-label="Your account" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            {initial}
          </button>
          {menu && (
            <div className="account-menu" role="dialog" aria-label="Your account">
              <div className="account-head">
                <span className="avatar big">{initial}</span>
                <div>
                  <b>{me.full_name || "Staff member"}</b>
                  <p>{me.email}</p>
                </div>
              </div>
              <button className="menu-item" onClick={() => void signOut()}>
                <Ic n="lock" s={18} />
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>
      <div className="shell">
        <aside className={sideOpen ? "side open" : "side"}>
          <h2 className="side-title">Operations</h2>
          <nav id="console-side-nav" aria-label="Main navigation">
            <button type="button" className="nav-head" aria-expanded={explore}
              onClick={() => setExplore(!explore)}>
              <span className="nav-icon"><Ic n="search" s={18} /></span>
              <span className="nav-label">{explore ? "Show current section" : "Explore everything"}</span>
            </button>
            {sections.map((sec) => {
              const current = sec.name === section.name;
              const expanded = explore || (current && !collapsed);
              const multi = SECTIONS.find((s) => s.name === sec.name)!.groups.flatMap((g) => g.items).length > 1;
              return (
                <div key={sec.name} className={`nav-section accent-${sec.accent}${current ? " current" : ""}`}>
                  <button
                    className="nav-head"
                    aria-current={current && screen === first(sec) ? "page" : undefined}
                    aria-expanded={multi ? expanded : undefined}
                    title={sec.blurb}
                    onClick={() => {
                      if (current && multi) {
                        setExplore(false);
                        setCollapsed(expanded);
                      }
                      else {
                        if (!multi) setSideOpen(false);
                        open(first(sec));
                      }
                    }}
                  >
                    <span className="nav-icon">
                      <Ic n={sec.icon} s={18} />
                    </span>
                    <span className="nav-label">{sec.name}</span>
                    {!expanded && sectionCount(sec) > 0 && (
                      <span className="nav-count" aria-label={`${sectionCount(sec)} waiting`}>
                        {sectionCount(sec).toLocaleString()}
                      </span>
                    )}
                    {multi && <Ic n="chevronRight" s={15} />}
                  </button>
                  {expanded && multi &&
                    sec.groups.map((g) => (
                      <div key={g.label || sec.name} className="nav-group">
                        {g.label && <h2>{g.label}</h2>}
                        {g.items.map(([k, label, icon]) => (
                          <button
                            key={k}
                            className="nav-item"
                            aria-current={screen === k ? "page" : undefined}
                            onClick={() => {
                              setSideOpen(false);
                              open(k);
                            }}
                          >
                            <span className="nav-icon small" aria-hidden>
                              <Ic n={icon} s={16} />
                            </span>
                            <span className="nav-label">{label}</span>
                            {!!counts[k] && (
                              <span className="nav-count" aria-label={`${counts[k]} waiting`}>
                                {counts[k]!.toLocaleString()}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    ))}
                </div>
              );
            })}
          </nav>
          <nav className="staff-shortcuts" aria-label="Staff shortcuts">
            <h2>Your shortcuts</h2>
            {shortcuts.filter((item) => can(item.key)).map((item) => (
              <button
                type="button"
                className={`nav-item accent-${item.accent}`}
                key={item.key}
                title={DESCRIPTIONS[item.key]}
                onClick={() => selectHit(item.key)}
              >
                <span className="nav-icon">
                  <Ic n={item.icon} s={18} />
                </span>
                <span className="nav-label">{item.label}</span>
                {!!counts[item.key] && <span className="nav-count">{counts[item.key]!.toLocaleString()}</span>}
              </button>
            ))}
          </nav>
        </aside>
        <main className="main" id="console-main" tabIndex={-1} ref={mainRef}>
          {version && !envMatches(version?.environment) && (
            <div className="envbar mismatch">
              Environment mismatch: this {envLabel(CONSOLE_ENV)} console is pointed at a {version.environment} API.
              Changes are disabled.
            </div>
          )}
          {readOnlyRole && (
            <div className="envbar" role="status">
              You have the Auditor role: everything is read-only. Ask a super administrator under Staff &amp; roles if you
              need to make changes.
            </div>
          )}
          <div className={`page-head accent-${section.accent}`}>
            <span className="page-head-icon" aria-hidden>
              <Ic n={here.icon} s={24} />
            </span>
            <div className="page-head-copy">
              <p className="page-crumb">
                {section.groups.flatMap((g) => g.items).length > 1
                  ? `${here.section}${here.group && here.group !== here.section ? ` · ${here.group}` : ""}`
                  : section.blurb}
              </p>
              <h1 className="page-title">
                {section.groups.flatMap((g) => g.items).length > 1 ? here.label : here.section}
              </h1>
              <p className="page-desc">{DESCRIPTIONS[here.key]}</p>
            </div>
            <PageHeadArt scene={HEAD_SCENES[section.name] ?? "chart"}>
              <Ic n={here.icon} s={22} />
            </PageHeadArt>
          </div>
          <div className="page" key={screen} data-screen={screen}>
            <EmptyDestination.Provider value={ALL.find((item) => item.key !== screen && can(item.key)) ?? null}>
              {!permsReady ? (
                <State loading />
              ) : can(screen) ? (
                view[screen]
              ) : (
                <State
                  empty
                  emptyIcon="shield"
                  emptyTitle="Your staff role does not cover this screen"
                  emptyHint="Ask a super administrator to change your roles under Staff & roles if you need it."
                />
              )}
            </EmptyDestination.Provider>
          </div>
          {/* Tips come after the work: the next decision leads the dashboard. */}
          {showGuide && screen === "overview" && can(screen) && permsReady && (
            <section className="card first-steps" aria-label="First steps">
              <strong>First steps</strong>
              <ol className="first-steps-row">
                <li className="step-tile cat-amber">
                  <span className="step-icon" aria-hidden><Ic n="inbox" s={18} /></span>
                  <span>Open a waiting queue</span>
                </li>
                <li className="step-tile cat-violet">
                  <span className="step-icon" aria-hidden><Ic n="check" s={18} /></span>
                  <span>Review and decide, with a reason</span>
                </li>
                <li className="step-tile cat-cyan">
                  <span className="step-icon" aria-hidden><Ic n="grid" s={18} /></span>
                  <button type="button" className="link-btn" onClick={() => { setExplore(true); setSideOpen(true); }}>
                    See every screen
                  </button>
                </li>
              </ol>
              <button type="button" className="btn" onClick={() => {
                setShowGuide(false);
                try { localStorage.setItem("rap-admin-guide", "dismissed"); } catch {}
              }}>Dismiss tips</button>
            </section>
          )}
          <footer className="foot">
            <span>Remote AI Platform · Operations</span>
            <nav aria-label="Footer links">
              {(
                [
                  ["overview", "Dashboard"],
                  ["tickets", "Support"],
                  ["status", "System status"],
                  ["audit", "Audit log"],
                ] as const
              )
                .filter(([k]) => can(k))
                .map(([k, label]) => (
                  <a key={k} href={`#${k}`}>
                    {label}
                  </a>
                ))}
            </nav>
            <span>{envLabel(CONSOLE_ENV)} · API {version?.version ?? "?"} ({version?.git_sha?.slice(0, 7) ?? "unknown"})</span>
          </footer>
        </main>
        <aside className="context-rail" aria-label="Operations shortcuts">
          <section className="card context-card rail-queues">
            <h2>Live queues</h2>
            <p className="muted">Items waiting for review</p>
            {(
              [
                ["tickets", "Ticket queue", "inbox", "orange"],
                ["reports", "Review queue", "flag", "red"],
                ["verifications", "Verifications", "check", "indigo"],
              ] as const
            ).filter(([key]) => can(key)).map(([key, label, icon, accent]) => (
              <a className={`context-link accent-${accent}`} href={`#${key}`} key={key}>
                <span className="nav-icon"><Ic n={icon} s={16} /></span>
                <span>{label}</span>
                {counts[key] != null ? (
                  <span className={counts[key]! > 0 ? "rail-badge hot" : "rail-badge"}>
                    {counts[key]!.toLocaleString()}
                  </span>
                ) : (
                  <span className="rail-badge muted">—</span>
                )}
              </a>
            ))}
          </section>
          <section className="card context-card">
            <h2>Quick access</h2>
            <p className="muted">Common operations screens</p>
            {shortcuts.filter((item) => can(item.key)).map((item) => (
              <a className={`context-link accent-${item.accent}`} href={`#${item.key}`} key={item.key}>
                <span className="nav-icon"><Ic n={item.icon} s={16} /></span>
                <span>{item.label}</span>
                <Ic n="chevronRight" s={15} />
              </a>
            ))}
          </section>
          <section className="card context-card rail-promo">
            <div className="rail-promo-top">
              <div>
                <span className="rail-eyebrow">SECURITY</span>
                <h2>Protected console</h2>
              </div>
              <RailShieldArt />
            </div>
            <p>Staff access is verified by the API on every protected request. Changes are recorded in the audit log.</p>
            <div className="rail-meta">
              <span className="rail-pill">
                <Ic n="shield" s={13} /> {version && !writable ? "Read-only" : envLabel(CONSOLE_ENV)}
              </span>
              <span className="rail-pill">
                API {version?.version ?? "?"}
              </span>
            </div>
          </section>
        </aside>
      </div>
      <nav className="bottom-tabs" aria-label="Quick tabs">
        {TOP_TABS.filter(([k]) => k !== "jobs" && can(k)).map(([k, label, icon]) => (
          <button
            key={k}
            type="button"
            aria-current={ALL.find((x) => x.key === k)?.section === here.section ? "true" : undefined}
            onClick={() => {
              setSideOpen(false);
              open(k);
            }}
          >
            <span className="bottom-icon">
              <Ic n={icon} s={22} />
              {!!counts[k] && <span className="top-tab-count">{counts[k]! > 99 ? "99+" : counts[k]}</span>}
            </span>
            {label === "Trust & Safety" ? "Safety" : label}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={sideOpen}
          aria-controls="console-side-nav"
          onClick={() => setSideOpen(!sideOpen)}
        >
          <span className="bottom-icon">
            <Ic n="grid" s={22} />
          </span>
          All screens
        </button>
      </nav>
    </div>
    </AreasContext.Provider>
  );
}

function Pending({ text }: { text: string }) {
  return (
    <div className="boot" role="status" aria-busy="true">
      <span className="spinner" aria-hidden />
      {text}
    </div>
  );
}

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <div className="auth-hero">
        <div className="auth-hero-inner">
          <p className="auth-product">Remote AI Platform</p>
          <h1>Operations Console</h1>
          <p>Manage users, moderation queues, marketplace imports, billing, support, and live platform health.</p>
          <SignInArt />
          <div className="auth-badges">
            <span><Ic n="shield" s={15} /> Staff accounts only</span>
            <span><Ic n="lock" s={15} /> API-verified access</span>
            <span><Ic n="list" s={15} /> Every action audited</span>
          </div>
        </div>
      </div>
      <div className="auth-panel">{children}</div>
    </div>
  );
}

function Blocked({ text }: { text: string }) {
  return (
    <AuthShell>
      <div className="card signin-card" role="alert">
        <h2>Access denied</h2>
        <p>{text}</p>
        <button className="btn" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </AuthShell>
  );
}

function SignIn({ ended }: { ended: boolean }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [pending, setPending] = useState<"send" | "verify" | null>(null);
  const busy = pending !== null;
  const codeInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (notice && !busy) codeInput.current?.focus();
  }, [notice, busy]);
  const send = async () => {
    setNotice("");
    setErr("");
    // Existing accounts only: the staff console never creates users.
    const error = await sendCode(email);
    if (error) setErr(error);
    else {
      setCode("");
      setSent(true);
      setNotice("Check your inbox and spam folder for the latest code.");
    }
  };
  const verify = async () => {
    setNotice("");
    setErr("");
    const error = await verifyCode(email, code);
    if (error) setErr(error);
  };
  return (
    <AuthShell>
      <form
        className="card signin-card"
        aria-busy={busy}
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          try {
            const resend = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("name") === "resend";
            const checking = sent && !resend;
            setPending(checking ? "verify" : "send");
            await (checking ? verify() : send());
          } catch {
            setErr("Sign-in failed. Please try again.");
          } finally {
            setPending(null);
          }
        }}
      >
        <span className="signin-logo">
          <BrandLogo s={40} alt="Remote AI Platform" />
          <span>Remote AI Platform</span>
        </span>
        <h2>Staff sign in</h2>
        <p className="muted">{envLabel(CONSOLE_ENV)} console. Staff accounts only.</p>
        {notice && <p role="status">{notice}</p>}
        {ended && !sent && !err && (
          <p className="notice-inline" role="status">
            Your session ended. Sign in again to continue.
          </p>
        )}
        <label>
          Work email
          <input
            className="input"
            type="email"
            autoComplete="email"
            required
            disabled={sent || busy}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {sent && (
          <label>
            Code from the email
            <input
              ref={codeInput}
              className="input"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              disabled={busy}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        )}
        {err && (
          <p className="error" role="alert">
            {err}
          </p>
        )}
        <div>
          {sent ? (
            <button className="btn primary" type="submit" disabled={busy || !code.trim()}>
              {pending === "verify" ? "Verifying…" : "Verify"}
            </button>
          ) : (
            <button className="btn primary" type="submit" disabled={busy || !email.trim()}>
              {busy ? "Sending…" : "Send code"}
            </button>
          )}
          {sent && (
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={() => {
                setNotice("");
                setSent(false);
                setCode("");
                setErr("");
              }}
            >
              Change email
            </button>
          )}
          {sent && (
            <button type="submit" name="resend" formNoValidate className="btn" disabled={busy}>
              {pending === "send" ? "Sending…" : "Resend code"}
            </button>
          )}
        </div>
      </form>
    </AuthShell>
  );
}

/** Code screen for staff who turned on two-step sign-in (the API enforces it on every call). */
function TwoStepGate({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setErr("");
    try {
      await api("/auth/mfa/verify", { method: "POST", json: { code } });
      onDone();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "That code didn't match.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell>
      <div className="card signin-card">
        <h2>Two-step sign-in</h2>
        <p className="muted">Enter the 6-digit code from your authenticator app, or a backup code.</p>
        <input
          aria-label="Code"
          autoFocus
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => setCode(e.target.value.trim())}
          onKeyDown={(e) => {
            if (e.key === "Enter" && code.length >= 6 && !busy) void submit();
          }}
          className="input"
        />
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <button className="btn primary" type="button" onClick={() => void submit()} disabled={busy || code.length < 6}>
          Continue
        </button>
        <button className="btn" type="button" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </AuthShell>
  );
}
