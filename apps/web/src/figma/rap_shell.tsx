import { useState, useEffect, useRef, type ReactNode } from "react";
import { AssistantDock } from "./rap_collab";
import { TwoStepPrompt } from "./TwoStep";
import { NavIc } from "./icons";
import { Ic, Av, Brand, Logo, cx, useDialogFocus } from "./rap_kit";
import { useAuth } from "@/lib/auth";
import api from "@/lib/api";
import { displayName, needsName, useApi } from "./live";
import { applyTheme, markMember, useTheme } from "./theme";
import { EventsRail, JobsRail, PeopleRail } from "./FeedCards";
import { PremiumEntry, UpgradeSheet } from "./rap_upgrade";
// Enterprise navigation: seven sections, each with named groups of screens.
// The menu (top-left) lists every section; the sidebar shows only the section
// in use. Notifications, messages and the assistant live in the top bar and the
// floating dock, not in the menu. Staff tools live in the separate console.
type NavItem = [route: string, label: string, icon: string];
// Notifications is a top-bar tab, not a catalog section: its rail lists its own screens instead of
// the previous section's (the live audit found Home's links under Notifications).
const NOTIFICATION_RAIL: { label: string; items: NavItem[] }[] = [
  {
    label: "",
    items: [
      ["notifications", "All notifications", "bell"],
      ["notifysettings", "Notification settings", "settings"],
    ],
  },
];
type Area = { icon: string; blurb: string; groups: { label: string; items: NavItem[] }[] };
export const catalog: Record<string, Area> = {
  Home: {
    icon: "home",
    blurb: "Your day at a glance and updates from your network",
    groups: [
      {
        label: "",
        items: [
          ["home", "Overview", "home"],
          ["feed", "Feed", "list"],
          ["assistant", "AI assistant", "spark"],
        ],
      },
    ],
  },
  Network: {
    icon: "users",
    blurb: "People, connections, communities, events and companies",
    groups: [
      {
        label: "My network",
        items: [
          ["network", "My network", "users"],
          ["profile", "My profile", "user"],
          ["invitations", "Invitations", "inbox"],
          ["suggestions", "People you may know", "user"],
        ],
      },
      {
        label: "Discover",
        items: [
          ["engineers", "People", "search"],
          ["companies", "Company pages", "building"],
          ["coprofile", "My company page", "briefcase"],
        ],
      },
      {
        label: "Groups & events",
        items: [
          ["groups", "Communities", "globe"],
          ["events", "Events", "calendar"],
        ],
      },
    ],
  },
  Messages: {
    icon: "chat",
    blurb: "Chats, channels, meetings and calls",
    groups: [
      {
        label: "Communicate",
        items: [
          ["messenger", "Chats", "chat"],
          ["channels", "Channels", "inbox"],
        ],
      },
      {
        label: "Meet",
        items: [
          ["meetings", "Meetings", "calendar"],
          ["calls", "Calls", "video"],
        ],
      },
    ],
  },
  Jobs: {
    icon: "briefcase",
    blurb: "Find roles and hire talent",
    groups: [
      {
        label: "Find jobs",
        items: [
          ["jobs", "Job search", "briefcase"],
          ["saved", "Saved jobs", "bookmark"],
        ],
      },
      {
        label: "My job search",
        items: [
          ["applications", "Job tracker", "file"],
          ["dash", "Career insights", "chart"],
        ],
      },
      {
        label: "Hiring",
        items: [
          ["codash", "Hiring dashboard", "chart"],
          ["cojobs", "Manage postings", "layers"],
          ["candidates", "Applicants", "users"],
          ["ride", "Talent matching", "zap"],
        ],
      },
    ],
  },
  Work: {
    icon: "zap",
    blurb: "Freelance projects: find work, deliver and get paid",
    groups: [
      {
        label: "Find work",
        items: [["work", "Browse projects", "search"]],
      },
      {
        label: "Engagements",
        items: [
          ["taskmarket", "Proposals & offers", "inbox"],
          ["contracts", "Contracts", "file"],
          ["submissions", "Deliverables", "check"],
          ["worklog", "Time & activity", "clock"],
        ],
      },
      {
        label: "Earnings",
        items: [
          ["earnings", "Payment records", "wallet"],
          ["reviews", "Reviews & ratings", "star"],
        ],
      },
    ],
  },
  Workspace: {
    icon: "board",
    blurb: "Boards, documents, files and tools",
    groups: [
      { label: "Overview", items: [["workspace", "Workspace", "layers"]] },
      {
        label: "Plan & track",
        items: [
          ["projects", "Boards", "board"],
          ["backlog", "Backlog & sprints", "list"],
          ["timeline", "Timeline", "calendar"],
        ],
      },
      {
        label: "Documents",
        items: [
          ["docs", "Documents", "file"],
          ["sheets", "Spreadsheets", "grid"],
          ["slides", "Presentations", "layers"],
          ["files", "Files", "inbox"],
        ],
      },
      {
        label: "Development",
        items: [
          ["repos", "Repositories", "code"],
          ["quality", "Code review", "check"],
        ],
      },
      { label: "Tools", items: [["browser", "Web browser", "globe"]] },
    ],
  },
  Account: {
    icon: "settings",
    blurb: "Settings, security and support",
    groups: [
      {
        label: "Settings",
        items: [
          ["settings", "Account settings", "settings"],
          ["onboarding", "Profile setup & job preferences", "edit"],
          ["billing", "Billing & plans", "wallet"],
          ["security", "Security & verification", "shield"],
          ["notifysettings", "Notification settings", "bell"],
          ["privacydata", "Privacy & data", "lock"],
          ["apps", "Connected apps", "link"],
        ],
      },
      {
        label: "Support",
        items: [
          ["help", "Help center", "question"],
          ["support", "Support tickets", "chat"],
        ],
      },
    ],
  },
};
// Routes also available from contextual controls, outside the section rails.
const extraTools: Record<string, NavItem[]> = {
  Home: [
    ["search", "Search everything", "search"],
    ["notifications", "All notifications", "bell"],
  ],
  Jobs: [
    ["postjob", "Post a job", "plus"],
    ["talent", "Find freelancers", "users"],
    ["recs", "AI-matched jobs", "spark"],
  ],
  Work: [
    ["freelancework", "AI-matched work", "spark"],
    ["copayments", "Company payments", "wallet"],
  ],
};
const aliases: Record<string, string> = {
  applications: "applications applied status interview",
  engineer: "profile",
  engineers: "directory professionals people",
  groups: "groups community",
  messenger: "messages chat direct",
  notifysettings: "alerts preferences",
  onboarding: "upload import resume cv profile setup",
  repos: "github repository",
  privacydata: "export download delete account",
  taskmarket: "bids proposals",
  sheets: "sheets spreadsheet",
  docs: "docs editor",
  slides: "slides presentation",
  quality: "pull requests",
  worklog: "hours time tracking",
  talent: "freelancer talent",
  codash: "recruiting employer",
  support: "contact help",
};
export function findTools(query: string) {
  const tokens = query.toLowerCase().trim().split(/\s+/);
  return Object.entries(catalog)
    .map(([name, area]) => ({
      name,
      area,
      items: [...area.groups.flatMap((group) => group.items), ...(extraTools[name] ?? [])].filter(([route, label]) => {
        const words = [name, label, route, aliases[route] ?? ""].join(" ").toLowerCase();
        return tokens.every((token) => words.includes(token));
      }),
    }))
    .filter((group) => group.items.length);
}

const sections: Record<string, string[][]> = Object.fromEntries(
  Object.entries(catalog).map(([name, a]) => [name, a.groups.flatMap((g) => g.items)]),
);
// Facebook-style primary action at the top of a section rail (Groups: "Create new group").
const RAIL_ACTION: Record<string, [route: string, label: string]> = {
  Jobs: ["postjob", "Post a job"],
  Network: ["groups", "Find a community"],
  Messages: ["meetings", "Schedule meeting"],
  Workspace: ["projects", "New board"],
};
// Screens reached from inside another screen belong to that screen's section.
const HOME_OF: Record<string, string> = {
  recs: "Jobs",
  freelancework: "Work",
  jobdetail: "Jobs",
  postjob: "Jobs",
  talent: "Jobs",
  engineer: "Network",
  company: "Network",
  group: "Network",
  contractsign: "Work",
  copayments: "Work",
  search: "Home",
  project: "Workspace",
  sharedfile: "Workspace",
};
// Search screens and their AI-matched view share one page with a toggle.
const JOBS_TOGGLE: NavItem[] = [
  ["jobs", "All jobs", "briefcase"],
  ["recs", "AI-matched for you", "spark"],
];
const WORK_TOGGLE: NavItem[] = [
  ["work", "All projects", "briefcase"],
  ["freelancework", "AI-matched for you", "spark"],
];
const MATCH_TOGGLE: Record<string, NavItem[]> = {
  jobs: JOBS_TOGGLE,
  recs: JOBS_TOGGLE,
  work: WORK_TOGGLE,
  freelancework: WORK_TOGGLE,
};
const MENU_TITLES: Record<string, string> = {
  account: "Your account",
  create: "Create",
  all: "All features",
};
// Home rail shortcuts to the most used screens in other sections.
const SHORTCUTS: NavItem[] = [
  ["recs", "AI-matched jobs", "spark"],
  ["freelancework", "AI-matched work", "spark"],
  ["channels", "Channels", "inbox"],
  ["groups", "Communities", "globe"],
  ["meetings", "Meetings", "calendar"],
  ["projects", "Project boards", "board"],
  ["files", "Files", "inbox"],
  ["docs", "Documents", "file"],
];
// Quick "create" actions in the top bar, so the main features are one click away.
const CREATE: NavItem[] = [
  ["feed", "Post an update", "edit"],
  ["postjob", "Post a job", "briefcase"],
  ["projects", "Project board", "board"],
  ["docs", "Document", "file"],
  ["meetings", "Meeting", "calendar"],
  ["assistant", "Ask the assistant", "spark"],
];
type ShellPerson = { id: string; full_name?: string };
type ShellConnection = { sender_id: string; sender?: ShellPerson; receiver?: ShellPerson };

export { navTone } from "./tone";
import { navTone } from "./tone";

export function AppShell({ r, go, children }: { r: string; go: (route: string) => void; children: ReactNode }) {
  const { user, logout } = useAuth();
  const unreadN = useApi<{ count: number }>(user ? "/notifications/unread-count" : null);
  const unreadM = useApi<{ count: number }>(user ? "/conversations/unread-count" : null);
  const notices = useApi<{ id: string; title: string; body: string; severity: string }[]>(
    user ? "/announcements/active" : null,
  );
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("rap-hidden-notices") || "[]");
    } catch {
      return [];
    }
  });
  const hide = (id: string) => {
    const next = [...hidden, id];
    setHidden(next);
    try {
      localStorage.setItem("rap-hidden-notices", JSON.stringify(next.slice(-20)));
    } catch {}
  };
  const conns = useApi<ShellConnection[]>(user && r === "feed" ? "/connections" : null, { status: "ACCEPTED" });
  const lastRoute = useRef(r);
  useEffect(() => {
    if (r === lastRoute.current) return;
    lastRoute.current = r;
    unreadN.reload();
    unreadM.reload();
  }, [r]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!user) return;
    const refresh = () => {
      if (document.hidden) return;
      unreadN.reload();
      unreadM.reload();
    };
    const t = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const badges: Record<string, number> = {
    messages: unreadM.data?.count || 0,
    notifications: unreadN.data?.count || 0,
  };
  const contacts = (conns.data ?? [])
    .map((c) => (c.sender_id === user?.id ? c.receiver : c.sender))
    .filter((p, i, list): p is ShellPerson => Boolean(p) && list.findIndex((q) => q?.id === p?.id) === i);
  const me = user ? displayName(user) : "Guest";
  const signOut = async () => {
    try {
      await api.post("/auth/logout");
    } catch {}
    await logout();
    setMenu("");
    go("login");
  };
  const [menu, setMenu] = useState("");
  const [toolSearch, setToolSearch] = useState("");
  const toolGroups = findTools(toolSearch);
  const closeTools = () => {
    setMenu("");
    setToolSearch("");
  };
  const menuBox = useRef<HTMLDivElement>(null);
  useDialogFocus(menuBox, !!menu, () => setMenu(""));
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  // Live suggestions: the query settles for 250 ms before the API is asked.
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSettled(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const live = useApi<Record<string, any>>(searchOpen && settled.length > 1 ? "/search" : null, {
    q: settled,
    limit: 3,
  });
  const liveHits = topHits(live.data);
  // Appearance: light, dark or follow the device (default).
  const [theme, setTheme] = useTheme();
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const apply = () => applyTheme(theme, !!user);
    apply();
    markMember(!!user);
    media?.addEventListener?.("change", apply);
    return () => media?.removeEventListener?.("change", apply);
  }, [theme, user]);
  // The section picked in the menu; the sidebar shows only this section.
  const [chosen, setChosen] = useState(() => {
    try {
      return sessionStorage.getItem("rap-section") || "";
    } catch {
      return "";
    }
  });
  const choose = (name: string) => {
    setChosen(name);
    try {
      sessionStorage.setItem("rap-section", name);
    } catch {}
  };
  // Phones and small tablets hide the sidebar; "Menu" opens it as a drawer.
  // It is tied to the route it was opened on, so navigating closes it.
  const [drawerAt, setDrawerAt] = useState<string | null>(null);
  const drawer = drawerAt === r;
  const setDrawer = (open: boolean) => setDrawerAt(open ? r : null);
  const drawerBox = useRef<HTMLElement>(null);
  useDialogFocus(drawerBox, drawer, () => setDrawer(false));
  useEffect(() => {
    setMenu("");
  }, [r]);
  // Navigation follows the signed-in role; visitors only see public discovery.
  // One member account: professionals and organisations see the same areas.
  const role = !user ? "GUEST" : user.role === "ADMIN" ? "ADMIN" : "MEMBER";
  const visible: Record<string, string[][]> =
    role === "GUEST"
      ? {
          Explore: [
            ["jobs", "Discover jobs", "briefcase"],
            ["engineers", "Discover professionals", "search"],
            ["companies", "Explore companies", "building"],
            ["help", "Help center", "question"],
          ],
        }
      : sections;
  const owner = (route: string) =>
    HOME_OF[route] && visible[HOME_OF[route]]
      ? HOME_OF[route]
      : Object.keys(visible).find((name) => visible[name].some((x) => x[0] === route));
  const section = chosen && visible[chosen]?.some((x) => x[0] === r) ? chosen : owner(r) || Object.keys(visible)[0];
  const nav = (rows: string[][], before?: () => void) =>
    rows.map(([path, label, icon]) => (
      <button
        key={path}
        onClick={() => {
          before?.();
          closeTools();
          setDrawer(false);
          go(path);
        }}
        className={cx("rap-nav", r === path && "selected")}
        aria-current={r === path ? "page" : undefined}
      >
        <span className="rap-nav-icon" data-tone={navTone(icon)}>
          <Ic n={icon} s={20} />
        </span>
        <span>{label}</span>
      </button>
    ));
  // Top-bar section tabs (Facebook/LinkedIn style); each opens its section's first screen.
  const tabs: [route: string, label: string, icon: string, area: string][] =
    role === "GUEST"
      ? [
          ["jobs", "Jobs", "briefcase", "Explore"],
          ["engineers", "People", "users", "Explore"],
          ["companies", "Companies", "building", "Explore"],
        ]
      : [
          ["feed", "Home", "home", "Home"],
          ["network", "Network", "users", "Network"],
          ["jobs", "Jobs", "briefcase", "Jobs"],
          ["work", "Work", "zap", "Work"],
          ["messenger", "Messages", "chat", "Messages"],
          ["notifications", "Notifications", "bell", "Notifications"],
          ["workspace", "Workspace", "board", "Workspace"],
        ];
  // Facebook layout: sections in the centre, messages and notifications as round buttons on the right.
  const isTool = (area: string) => area === "Messages" || area === "Notifications";
  const tabBadge = (area: string) =>
    area === "Messages" ? badges.messages : area === "Notifications" ? badges.notifications : 0;
  const badge = (n: number) =>
    n > 0 ? (
      <span className="rap-badge" aria-hidden="true">
        {n > 99 ? "99+" : n}
      </span>
    ) : null;
  const activeTab = r === "notifications" ? "Notifications" : section;
  const home = !!user && section === "Home" && r !== "notifications";
  // Guests' tabs share one area, so the route decides which one is current.
  const toolHits =
    user && q.trim().length > 1
      ? findTools(q)
          .flatMap((group) => group.items)
          .slice(0, 3)
      : [];
  const runSearch = (tab: string) => {
    try {
      sessionStorage.setItem("rap-search", q.trim());
      sessionStorage.setItem("rap-search-tab", tab);
    } catch {
      /* Storage is optional for navigation. */
    }
    setSearchOpen(false);
    window.dispatchEvent(new Event("rap-search"));
    go("search");
  };
  const isActive = (route: string, area: string) => (role === "GUEST" ? r === route : activeTab === area);
  return (
    <div className={cx("rap-app", r === "feed" && "rap-app-feed")}>
      <header className="rap-top">
        <div className="rap-brand-search">
          <button aria-label="Remote AI home" onClick={() => go(user ? "home" : "jobs")}>
            <Brand s={42} />
          </button>
          <button className="rap-phone-search" aria-label="Open search" onClick={() => go("search")}>
            <Ic n="search" s={19} />
            <span>Search</span>
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch("All");
            }}
            onFocus={() => setSearchOpen(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSearchOpen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setSearchOpen(false);
            }}
          >
            <Ic n="search" s={19} />
            <input
              aria-label="Search Remote AI"
              placeholder="Search Remote AI"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {searchOpen && q.trim().length > 1 && (
              <div className="rap-search-drop" aria-label="Search suggestions">
                {toolHits.map(([path, label, icon]) => (
                  <button
                    type="button"
                    className="rap-search-hit"
                    key={path}
                    onClick={() => {
                      setSearchOpen(false);
                      setQ("");
                      go(path);
                    }}
                  >
                    <Ic n={icon} s={18} />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    <span className="rap-search-hit-kind">Tool</span>
                  </button>
                ))}
                {liveHits.map((h) => (
                  <button
                    key={`${h.kind}:${h.key}`}
                    type="button"
                    className="rap-search-hit"
                    onClick={() => {
                      setSearchOpen(false);
                      if (h.route.startsWith("/")) window.location.assign(h.route);
                      else go(h.route.replace(/^#/, ""));
                    }}
                  >
                    <Ic n={h.icon} s={18} />
                    <span className="min-w-0 flex-1 truncate">{h.title}</span>
                    <span className="rap-search-hit-kind">{h.kind}</span>
                  </button>
                ))}
                {(
                  [
                    ["All", "search", `See all results for “${q.trim()}”`],
                    ["People", "users", `${q.trim()} in People`],
                    ["Jobs", "briefcase", `${q.trim()} in Jobs`],
                    ["Companies", "building", `${q.trim()} in Companies`],
                  ] as const
                ).map(([tab, icon, label]) => (
                  <button key={tab} type="button" onClick={() => runSearch(tab)}>
                    <Ic n={icon} s={18} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
          </form>
        </div>
        <nav className="rap-primary" aria-label="Main navigation">
          {tabs
            .filter((t) => !isTool(t[3]))
            .map(([p, l, i, area]) => (
            <button
              key={p}
              title={l}
              aria-current={isActive(p, area) ? "page" : undefined}
              className={isActive(p, area) ? "active" : ""}
              onClick={() => {
                if (area !== "Notifications") choose(area);
                go(p);
              }}
            >
              <span className="rap-tab-icon">
                <NavIc n={i} s={26} on={isActive(p, area)} />
                {badge(tabBadge(area))}
              </span>
              <span>{l}</span>
            </button>
          ))}
        </nav>
        <div className="rap-tools">
          {!user && (
            <>
              <button className="rap-auth-link" onClick={() => go("login")}>
                Sign in
              </button>
              <button className="rap-auth-join" onClick={() => go("register")}>
                Join
              </button>
            </>
          )}
          {user && (
            <>
              <button
                aria-label="Create"
                title="Create"
                aria-expanded={menu === "create"}
                onClick={() => setMenu(menu === "create" ? "" : "create")}
              >
                <Ic n="plus" s={21} />
              </button>
              <button
                aria-label="All features"
                title="All features"
                aria-expanded={menu === "all"}
                onClick={() => {
                  setToolSearch("");
                  setMenu(menu === "all" ? "" : "all");
                }}
              >
                <Ic n="waffle" s={21} />
              </button>
              {tabs
                .filter((t) => isTool(t[3]))
                .map(([p, l, i, area]) => (
                  <button
                    key={p}
                    title={l}
                    aria-label={tabBadge(area) ? `${l}, ${tabBadge(area)} unread` : l}
                    aria-current={isActive(p, area) ? "page" : undefined}
                    className="rap-tool-tab"
                    onClick={() => {
                      if (area !== "Notifications") choose(area);
                      go(p);
                    }}
                  >
                    <NavIc n={i} s={21} on />
                    {badge(tabBadge(area))}
                  </button>
                ))}
            </>
          )}
          {user && (
            <button aria-label="Your account" onClick={() => setMenu(menu ? "" : "account")}>
              <Av name={me} s={40} src={user?.avatar_url} />
            </button>
          )}
        </div>
      </header>
      {drawer && <div className="rap-drawer-scrim" onClick={() => setDrawer(false)} />}
      <aside
        id="rap-sidebar"
        ref={drawerBox}
        tabIndex={drawer ? -1 : undefined}
        role={drawer ? "dialog" : undefined}
        aria-modal={drawer ? true : undefined}
        aria-label={drawer ? "Menu" : undefined}
        className={cx("rap-sidebar", drawer && "open", home && "rap-sidebar-home")}
      >
        {drawer && (
          <nav className="rap-drawer-sections" aria-label="Sections">
            {tabs.map(([p, l, i, area]) => (
              <button
                key={p}
                aria-current={isActive(p, area) ? "page" : undefined}
                className={isActive(p, area) ? "active" : ""}
                onClick={() => {
                  if (area !== "Notifications") choose(area);
                  go(p);
                }}
              >
                <Ic n={i} s={20} />
                <span>{l}</span>
                {badge(tabBadge(area))}
              </button>
            ))}
          </nav>
        )}
        {/* One rail everywhere (spec L1): Home adds the identity card and shortcuts above the same nav. */}
        {home && !drawer && <IdentityRow go={go} name={me} src={user?.avatar_url} />}
        {
          <>
            {/* Messages: the Chats/Channels pane carries its own title, so the rail title stays for screen readers only. */}
            <div
              className={cx(
                "rap-section-head",
                ((home && !drawer) || (section === "Messages" && !drawer)) && "sr-only",
              )}
            >
              <span className="rap-area-icon">
                <Ic n={r === "notifications" ? "bell" : (catalog[section]?.icon ?? "layers")} s={20} />
              </span>
              <div>
                {/* The page's own header is its one h1; the rail names the section (h2). */}
                <h2>{r === "notifications" ? "Notifications" : section}</h2>
                {r !== "notifications" && catalog[section] && <p>{catalog[section].blurb}</p>}
              </div>
            </div>
            {user && !home && !drawer && RAIL_ACTION[section] && (
              <button className="rap-rail-action" onClick={() => go(RAIL_ACTION[section][0])}>
                <Ic n="plus" s={18} />
                {RAIL_ACTION[section][1]}
              </button>
            )}
            <nav
              aria-label={`${r === "notifications" ? "Notifications" : section} navigation`}
              className="rap-section-nav"
            >
              {(r === "notifications"
                ? NOTIFICATION_RAIL
                : [
                    ...(catalog[section]?.groups ?? [{ label: "", items: (visible[section] ?? []) as NavItem[] }]),
                    ...(home ? [{ label: "Shortcuts", items: SHORTCUTS }] : []),
                  ]
              ).map((g) => (
                <div key={g.label || section} className="rap-tree-group">
                  {g.label && <h4>{g.label}</h4>}
                  {nav(g.items)}
                </div>
              ))}
            </nav>
          </>
        }
        {!user && (
          <div className="rap-guest-cta">
            <p>Join to apply, message and hire.</p>
            <button onClick={() => go("register")}>Create a free account</button>
            <button onClick={() => go("login")}>Sign in</button>
          </div>
        )}
        {user && (
          <button
            className="rap-explore-tools"
            onClick={() => {
              setDrawer(false);
              setToolSearch("");
              setMenu("all");
            }}
          >
            <Ic n="waffle" s={19} /> Browse all tools
          </button>
        )}
        <footer>
          <button onClick={() => go("privacy")}>Privacy</button> · <button onClick={() => go("terms")}>Terms</button> ·{" "}
          <button onClick={() => go("help")}>Help</button>
          <Logo h={24} />
        </footer>
      </aside>
      {user && r !== "assistant" && <AssistantDock go={go} />}
      {user && <TwoStepPrompt />}
      <main
        className={cx("rap-main", r === "feed" && "rap-main-feed")}
        data-screen={r}
        data-section={r === "notifications" ? "Notifications" : section}
      >
        <div className="rap-content" key={r}>
          {user && needsName(user) && r !== "settings" && (
            <div role="status" className="rap-announcement">
              <div>
                <b>Add your name</b>
                <p>People see your name on posts, messages and applications.</p>
              </div>
              <button className="rap-button" onClick={() => go("settings")}>
                Add name
              </button>
            </div>
          )}
          {(notices.data ?? [])
            .filter((n) => !hidden.includes(n.id))
            .map((n) => (
              <div key={n.id} role="status" className={cx("rap-announcement", n.severity.toLowerCase())}>
                <div>
                  <b>{n.title}</b>
                  <p>{n.body}</p>
                </div>
                <button aria-label="Dismiss announcement" onClick={() => hide(n.id)}>
                  <Ic n="x" s={16} />
                </button>
              </div>
            ))}
          {MATCH_TOGGLE[r] && (
            <div className="rap-match-toggle" role="tablist" aria-label="Show">
              {MATCH_TOGGLE[r].map(([route, label, icon]) => (
                <button
                  key={route}
                  role="tab"
                  aria-selected={r === route}
                  className={r === route ? "active" : ""}
                  onClick={() => go(route)}
                >
                  <Ic n={icon} s={16} />
                  {label}
                </button>
              ))}
            </div>
          )}
          {children}
        </div>
      </main>
      {r === "feed" && (
        <aside className="rap-right">
          {user && <PeopleRail />}
          {user && <JobsRail />}
          <EventsRail />
          {!!contacts.length && (
            <>
              <div className="flex items-center justify-between">
                <h3>Contacts</h3>
                <button aria-label="Find people" onClick={() => go("network")}>
                  <Ic n="search" s={18} />
                </button>
              </div>
              {contacts.length
                ? contacts.map((p) => (
                    <button
                      className="rap-contact"
                      key={p.id}
                      onClick={() => {
                        sessionStorage.setItem("rap-contact-id", p.id);
                        go("messenger");
                      }}
                    >
                      <Av name={displayName(p)} s={37} />
                      <span>{displayName(p)}</span>
                    </button>
                  ))
                : null}
            </>
          )}
        </aside>
      )}
      <nav className="rap-mobile" aria-label="Mobile navigation">
        {(user
          ? tabs.filter((t) => ["Home", "Network", "Jobs", "Messages", "Notifications"].includes(t[3]))
          : tabs
        ).map(([p, l, i, area]) => (
          <button
            key={p}
            aria-current={isActive(p, area) ? "page" : undefined}
            onClick={() => {
              if (area !== "Notifications") choose(area);
              go(p);
            }}
          >
            <span className="rap-tab-icon">
              <NavIc n={i} s={24} on={isActive(p, area)} />
              {badge(tabBadge(area))}
            </span>
            <span>{l}</span>
          </button>
        ))}
        <button aria-label="Menu" aria-controls="rap-sidebar" aria-expanded={drawer} onClick={() => setDrawer(!drawer)}>
          <Ic n={drawer ? "x" : "menu"} s={24} />
          <span>Menu</span>
        </button>
      </nav>
      {menu && (
        <div className="rap-overlay" onClick={() => setMenu("")}>
          <div
            ref={menuBox}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={MENU_TITLES[menu]}
            className={cx("rap-menu", menu === "all" && "wide")}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rap-menu-head">
              <h2>{MENU_TITLES[menu]}</h2>
              <button aria-label="Close menu" onClick={closeTools}>
                <Ic n="x" />
              </button>
            </div>
            {menu === "create" ? (
              <div className="rap-create-grid">
                {CREATE.map(([path, label, icon]) => (
                  <button key={path} className="rap-create-tile" onClick={() => go(path)}>
                    <span className="rap-app-tile-icon">
                      <Ic n={icon} s={22} />
                    </span>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            ) : menu === "all" ? (
              <>
                <input
                  aria-label="Find a tool"
                  type="search"
                  onKeyDown={(event) => {
                    const matches = toolGroups.flatMap((group) => group.items);
                    if (event.key === "Enter" && matches.length === 1) {
                      // Focus returns to the launcher. Avoid activating it a second time.
                      event.preventDefault();
                      closeTools();
                      go(matches[0][0]);
                    }
                  }}
                  placeholder="Find a tool"
                  value={toolSearch}
                  onChange={(event) => setToolSearch(event.target.value)}
                  className="mb-4 w-full rounded-full bg-slate-100 px-4 py-3 text-sm"
                />
                {!toolSearch.trim() && (
                  <ul className="rap-app-tiles" aria-label="Apps">
                    {Object.entries(catalog)
                      .map(([name, area]) => [name, area, area.groups[0]?.items[0]] as const)
                      .filter(([, , first]) => first)
                      .map(([name, area, first]) => (
                        <li key={name}>
                          <button className="rap-app-tile" onClick={() => go(first![0])}>
                            <span className="rap-app-tile-icon">
                              <Ic n={area.icon} s={24} />
                            </span>
                            <span>{name}</span>
                          </button>
                        </li>
                      ))}
                  </ul>
                )}
                <div className="rap-menu-grid">
                  {toolGroups.map(({ name, area, items }) => (
                    <section key={name} className="rap-area">
                      <div className="rap-area-head">
                        <span className="rap-area-icon">
                          <Ic n={area.icon} s={18} />
                        </span>
                        <div>
                          <h3>{name}</h3>
                          <p>{area.blurb}</p>
                        </div>
                      </div>
                      {nav(items)}
                    </section>
                  ))}
                </div>
                {!toolGroups.length && (
                  <p role="status" className="p-4 text-sm text-slate-500">
                    No tools match your search.{" "}
                    <button className="font-semibold text-link" onClick={() => setToolSearch("")}>
                      Show all tools
                    </button>
                  </p>
                )}
              </>
            ) : (
              <>
                <button className="rap-person" onClick={() => go("profile")}>
                  <Av name={me} s={48} src={user?.avatar_url} />
                  <b>{me}</b>
                </button>
                {user && <AccountFigures go={go} />}
                <div className="rap-divider" />
                {nav([
                  ["profile", "My profile", "user"],
                  ["settings", "Account settings", "settings"],
                  ["help", "Help center", "question"],
                ])}
                <div className="rap-divider" />
                <p className="rap-side-label">Appearance</p>
                <div className="rap-theme" role="radiogroup" aria-label="Appearance">
                  {(
                    [
                      ["light", "Light"],
                      ["dark", "Dark"],
                      ["system", "Device"],
                    ] as const
                  ).map(([k, l]) => (
                    <button key={k} role="radio" aria-checked={theme === k} onClick={() => setTheme(k)}>
                      {l}
                    </button>
                  ))}
                </div>
                {user ? (
                  <button className="rap-nav" onClick={signOut}>
                    <span className="rap-nav-icon">
                      <Ic n="lock" s={22} />
                    </span>
                    <span>Sign out</span>
                  </button>
                ) : (
                  nav([["login", "Sign in", "lock"]])
                )}
              </>
            )}
          </div>
        </div>
      )}
      {user && <UpgradeSheet />}
    </div>
  );
}

type CardProfile = { headline?: string | null; primary_role?: string | null };

/** Home rail: the member's own row above the shortcuts, with their headline (or a prompt to add one). */
function IdentityRow({ go, name, src }: { go: (route: string) => void; name: string; src?: string | null }) {
  const p = useApi<CardProfile>("/engineers/me");
  const headline = p.data?.headline || p.data?.primary_role || "";
  return (
    <div className="rap-identity">
      <button className="rap-nav" aria-label="View my profile" onClick={() => go("profile")}>
        <Av name={name} s={36} src={src} />
        <span className="min-w-0">
          <b>{name}</b>
          {headline && <small>{headline}</small>}
        </span>
      </button>
      {!p.loading && !headline && (
        <button className="rap-identity-cta" onClick={() => go(p.data ? "profile" : "onboarding")}>
          Add a headline
        </button>
      )}
    </div>
  );
}

/** Account menu: plan, and the member's own counts. */
function AccountFigures({ go }: { go: (route: string) => void }) {
  const conns = useApi<unknown[]>("/connections", { status: "ACCEPTED", limit: 200 });
  const saved = useApi<unknown[]>("/saved-jobs", { limit: 100 });
  const apps = useApi<unknown[]>("/applications/me", { limit: 100 });
  const stat = (label: string, value: number | undefined, route: string) => (
    <button className="rap-card-stat" onClick={() => go(route)}>
      <span>{label}</span>
      <b>{value ?? "—"}</b>
    </button>
  );
  return (
    <>
      <p className="px-3 pb-2">
        <PremiumEntry where="account_menu" />
      </p>
      <div className="rap-card-stats">
        {stat("Connections", conns.data?.length, "network")}
        {stat("Saved jobs", saved.data?.length, "saved")}
        {stat("Applications", apps.data?.length, "applications")}
      </div>
    </>
  );
}

type LiveHit = { key: string; title: string; kind: string; icon: string; route: string };
/** The best few hits across result types, in the order people usually look for them. */
export function topHits(d: Record<string, any> | undefined, max = 6): LiveHit[] {
  if (!d) return [];
  const id = (x: any) => encodeURIComponent(String(x.id));
  const out: LiveHit[] = [
    ...(d.engineers ?? []).map((p: any) => ({
      key: String(p.id),
      title: displayName(p),
      kind: "Person",
      icon: "user",
      route: `#engineer/${id(p)}`,
    })),
    ...(d.jobs ?? []).map((j: any) => ({
      key: String(j.id),
      title: j.title,
      kind: "Job",
      icon: "briefcase",
      route: `#jobdetail/${id(j)}`,
    })),
    ...(d.companies ?? []).map((c: any) => ({
      key: String(c.id),
      title: c.name,
      kind: "Company",
      icon: "building",
      route: `#company/${id(c)}`,
    })),
    ...(
      [
        ["groups", "Community", "globe"],
        ["documents", "Document", "file"],
        ["projects", "Project", "board"],
        ["files", "File", "inbox"],
        ["events", "Event", "calendar"],
        ["posts", "Post", "list"],
        ["channels", "Channel", "chat"],
      ] as const
    ).flatMap(([group, kind, icon]) =>
      (d[group] ?? []).map((h: any) => ({ key: String(h.id), title: h.title, kind, icon, route: h.route })),
    ),
  ];
  return out.slice(0, max);
}
