import Link from "@/components/QuietLink";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { AssistantDock } from "./assistant/Assistant";
import { TwoStepPrompt } from "./TwoStep";
import { NavIc } from "./icons";
import { Ic, Av, Brand, Logo, cx, useDialogFocus } from "./rap_kit";
import { useAuth } from "@/lib/auth";
import api from "@/lib/api";
import { displayName, needsName, useApi } from "./live";
import { applyTheme, markMember, useTheme } from "./theme";
import { EventsRail, JobsRail, NewsRail, PeopleRail } from "./FeedCards";
import { SECTION_RAIL_ROUTES, SectionRail } from "./SectionRail";
import { MemberListNotice } from "./MemberListing";
import { ProfileRail } from "./ProfileRail";
import { WorkspaceBar, isWorkspaceRoute } from "./WorkspaceBar";
import { PremiumEntry, UpgradeSheet } from "./rap_upgrade";
import { MessagesPopover, NotificationsPopover } from "./ShellPopovers";
// Navigation (owner decision 2027-01-01): five places (Home, People, Jobs, Freelance, Workplace) as top-bar tabs.
// The inbox (messages, channels, meetings, calls) opens from the message icon at the top, plus the account menu
// (Account, not a tab). Each place has named groups of screens; the left panel shows the place in use.
// Every old route stays in one place (audit-reports/redesign/rap/flows.md section 4.1).
type NavItem = [route: string, label: string, icon: string];
type Area = { icon: string; blurb: string; groups: { label: string; items: NavItem[] }[] };
export const PLACES = ["Home", "People", "Jobs", "Freelance", "Workplace"] as const;
export const catalog: Record<string, Area> = {
  Home: {
    icon: "home",
    blurb: "What to do next, and updates from your network",
    groups: [
      {
        label: "",
        items: [
          ["feed", "Home", "home"],
          ["home", "Dashboard", "chart"],
          ["assistant", "AI assistant", "spark"],
          ["explore", "Explore everything", "compass"],
        ],
      },
    ],
  },
  People: {
    icon: "users",
    blurb: "Connections, companies, groups and events",
    groups: [
      {
        label: "",
        items: [
          ["suggestions", "Discover people", "search"],
          ["invitations", "Invitations", "inbox"],
          ["network", "Connections", "users"],
          ["feed/social", "Posts", "list"],
        ],
      },
      {
        label: "Companies",
        items: [
          ["companies", "Companies", "building"],
          ["coprofile", "Your company page", "briefcase"],
        ],
      },
      {
        label: "Communities",
        items: [
          ["groups", "Groups", "globe"],
          ["events", "Events", "calendar"],
        ],
      },
    ],
  },
  Jobs: {
    icon: "briefcase",
    blurb: "Find a job, apply, track it, and hire",
    groups: [
      {
        label: "",
        items: [
          ["jobs", "Search jobs", "search"],
          ["recs", "Jobs for you", "spark"],
          ["saved", "Saved jobs", "bookmark"],
          ["alerts", "Job alerts", "bell"],
          ["applications", "Job tracker", "file"],
          ["dash", "Career insights", "chart"],
        ],
      },
      {
        label: "Hiring",
        items: [
          ["codash", "Hiring overview", "chart"],
          ["cojobs", "My job postings", "briefcase"],
          ["candidates", "Applicants", "users"],
          ["ride", "Suggested people", "target"],
        ],
      },
    ],
  },
  Freelance: {
    icon: "dollar",
    blurb: "Find projects, send proposals, sign, deliver and get reviewed",
    groups: [
      {
        label: "Find work",
        items: [
          ["work", "Find projects", "search"],
          ["freelancework", "Best matches", "spark"],
          ["taskmarket", "Proposals and offers", "inbox"],
          ["contracts", "Contracts", "file"],
          ["submissions", "Deliveries", "check"],
          ["worklog", "Work diary", "clock"],
          ["earnings", "Your earnings", "wallet"],
          ["reviews", "Reviews", "star"],
        ],
      },
      {
        label: "Hire",
        items: [
          ["talent", "Find freelancers", "users"],
          ["copayments", "Payments to freelancers", "dollar"],
          ["pools", "Talent pools", "bookmark"],
        ],
      },
    ],
  },
  Workplace: {
    icon: "board",
    blurb: "Boards, files, documents, browser and GitHub in one place",
    groups: [
      {
        label: "Projects",
        items: [
          ["workspace", "All tools", "waffle"],
          ["projects", "Board", "columns"],
          ["backlog", "Backlog", "list"],
          ["timeline", "Timeline", "timeline"],
        ],
      },
      {
        label: "Files",
        items: [
          ["files", "Files", "folder"],
          ["docs", "Docs", "file"],
          ["sheets", "Sheets", "grid"],
          ["slides", "Slides", "play"],
        ],
      },
      {
        label: "Tools",
        items: [
          ["browser", "Browser", "globe"],
          ["repos", "GitHub", "code"],
          ["quality", "Code review", "shieldcheck"],
        ],
      },
    ],
  },
  Inbox: {
    icon: "chat",
    blurb: "Messages, channels, meetings and calls",
    groups: [
      {
        label: "",
        items: [
          ["messenger", "Messages", "chat"],
          ["channels", "Channels", "inbox"],
          ["meetings", "Meetings", "calendar"],
          ["calls", "Calls", "video"],
          ["notifications", "Notifications", "bell"],
        ],
      },
    ],
  },
  Account: {
    icon: "settings",
    blurb: "Your profile, settings, security and help",
    groups: [
      {
        label: "Settings",
        items: [
          ["profile", "Your profile", "user"],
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
// The Workplace groups that make up the workspace suite (boards, files, office, tools).
export const WORKSPACE_GROUPS = ["Projects", "Files", "Tools"];
// Routes also available from contextual controls, outside the section rails.
const extraTools: Record<string, NavItem[]> = {
  Home: [["search", "Search everything", "search"]],
  Jobs: [["postjob", "Post a job", "plus"]],
};
const aliases: Record<string, string> = {
  feed: "feed news updates posts",
  home: "overview today summary",
  recs: "ai-matched matches recommendations",
  freelancework: "ai-matched matches recommendations",
  projects: "jira kanban sprint tasks issues project boards",
  files: "drive folders storage",
  browser: "web internet",
  contracts: "agreements milestones",
  applications: "applications applied status interview",
  engineer: "profile",
  suggestions: "find people you may know directory professionals freelancers network",
  invitations: "connection requests network",
  network: "my network connections invite colleagues",
  groups: "groups community communities",
  messenger: "messages chat direct",
  notifysettings: "alerts preferences",
  onboarding: "upload import resume cv profile setup",
  repos: "github repository repositories commits",
  privacydata: "export download delete account",
  taskmarket: "bids proposals",
  sheets: "sheets spreadsheets excel",
  docs: "docs documents word editor",
  slides: "slides presentations powerpoint",
  quality: "pull requests",
  worklog: "hours time tracking activity",
  talent: "freelancer talent",
  codash: "recruiting employer",
  support: "contact help",
  explore: "features everything overview tour guide all",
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
// Primary action at the top of a section panel (blue-soft "Create" style button).
const RAIL_ACTION: Record<string, [route: string, label: string]> = {
  Jobs: ["postjob", "Post a job"],
  Inbox: ["meetings", "Schedule a meeting"],
  Freelance: ["postjob/project", "Post a project"],
  Workplace: ["projects", "New project board"],
};
// Screens reached from inside another screen belong to that screen's place.
const HOME_OF: Record<string, string> = {
  jobdetail: "Jobs",
  postjob: "Jobs",
  engineer: "People",
  engineers: "People",
  member: "People",
  company: "People",
  group: "People",
  contractsign: "Freelance",
  search: "Home",
  project: "Workplace",
  sharedfile: "Workplace",
};
// Chat screens carry their own list title, so the panel heading is for screen readers only there.
const MENU_TITLES: Record<string, string> = {
  account: "Your account",
  create: "Create",
  all: "Menu",
  messages: "Inbox",
  notifications: "Notifications",
};
// The one Create list (top-bar menu on computers, the + button on phones).
const CREATE: NavItem[] = [
  ["feed", "Post", "edit"],
  ["postjob", "Job", "briefcase"],
  ["postjob/project", "Freelance project", "dollar"],
  ["events", "Event", "calendar"],
  ["groups", "Group", "globe"],
  ["meetings", "Meeting", "video"],
  ["docs", "Document", "file"],
  ["sheets", "Sheet", "grid"],
  ["slides", "Slides", "play"],
  ["projects", "Project board", "board"],
  ["files", "Upload a file", "folder"],
  ["assistant", "Ask the assistant", "spark"],
];
const RECENT_KEY = "rap-recent-searches";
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
  const conns = useApi<ShellConnection[]>(user && ["feed", "home"].includes(r) ? "/connections" : null, {
    status: "ACCEPTED",
  });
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
  // Recent searches on this device (shown when the search box is focused and empty).
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 6) : [];
    } catch {
      return [];
    }
  });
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
            ["engineers", "Discover people", "users"],
            ["companies", "Companies", "building"],
            ["jobs", "Find a job", "briefcase"],
            ["work", "Find projects", "dollar"],
            ["workspace", "Workplace tools", "board"],
            ["explore", "Everything you can do", "compass"],
            ["help", "Help center", "question"],
          ],
        }
      : sections;
  const owner = (route: string) =>
    HOME_OF[route] && visible[HOME_OF[route]]
      ? HOME_OF[route]
      : Object.keys(visible).find((name) => visible[name].some((x) => x[0] === route));
  // The posting form serves jobs and freelance projects; the address says which place it was opened from.
  const project = r === "postjob" && typeof window !== "undefined" && window.location.hash === "#postjob/project";
  const section =
    project && visible.Freelance
      ? "Freelance"
      : chosen && visible[chosen]?.some((x) => x[0] === r)
        ? chosen
        : owner(r) || Object.keys(visible)[0];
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
  // Top-bar tabs: the five places. Each opens its place's first screen.
  const tabs: [route: string, label: string, icon: string, area: string][] =
    role === "GUEST"
      ? [
          ["", "Home", "home", "Home"],
          ["engineers", "People", "users", "People"],
          ["jobs", "Jobs", "briefcase", "Jobs"],
          ["work", "Freelance", "dollar", "Freelance"],
          ["workspace", "Workplace", "board", "Workplace"],
        ]
      : [
          ["feed", "Home", "home", "Home"],
          ["suggestions", "People", "users", "People"],
          ["jobs", "Jobs", "briefcase", "Jobs"],
          ["work", "Freelance", "dollar", "Freelance"],
          ["workspace", "Workplace", "board", "Workplace"],
        ];
  const tabBadge = (area: string) => (area === "Inbox" ? badges.messages : 0);
  const badge = (n: number) =>
    n > 0 ? (
      <span className="rap-badge" aria-hidden="true">
        {n > 99 ? "99+" : n}
      </span>
    ) : null;
  const activeTab = section;
  const home = !!user && section === "Home";
  const toolHits =
    user && q.trim().length > 1
      ? findTools(q)
          .flatMap((group) => group.items)
          .slice(0, 3)
      : [];
  const runSearch = (tab: string, text = q) => {
    const term = text.trim();
    if (term) {
      const next = [term, ...recent.filter((x) => x !== term)].slice(0, 6);
      setRecent(next);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* storage is optional */
      }
    }
    try {
      sessionStorage.setItem("rap-search", term);
      sessionStorage.setItem("rap-search-tab", tab);
    } catch {
      /* Storage is optional for navigation. */
    }
    setSearchOpen(false);
    window.dispatchEvent(new Event("rap-search"));
    go("search");
  };
  const suite = !!user && isWorkspaceRoute(r);
  // Section pages get a right column like Home (real, section-specific cards) instead of bare canvas.
  const wideWorkspace = ["postjob", "candidates", "worklog"].includes(r);
  const railed = !!user && !home && !suite && SECTION_RAIL_ROUTES.has(r);
  // The browser tab names the screen, so open tabs and history can be told apart. Visitors
  // keep the page titles written for search engines.
  const screen = user
    ? (Object.values(sections)
        .flat()
        .find((x) => x[0] === r)?.[1] ?? "")
    : "";
  useEffect(() => {
    if (screen) document.title = `${screen} | Remote AI Platform`;
  }, [screen]);
  // Visitors have one side list, so their place comes from where members find the same screen.
  const place =
    role === "GUEST"
      ? (HOME_OF[r] ?? Object.keys(sections).find((name) => sections[name].some((x) => x[0] === r)))
      : activeTab;
  const isActive = (_route: string, area: string) => place === area;
  const toggle = (name: string) => setMenu(menu === name ? "" : name);
  const openTab = (p: string, area: string) => {
    // A visitor's home is the public front page, served outside the app.
    if (!p) return window.location.assign("/");
    choose(area);
    setDrawer(false);
    go(p);
  };
  const account = (
    <AccountMenu me={me} avatar={user?.avatar_url} go={go} theme={theme} setTheme={setTheme} signOut={signOut} />
  );
  return (
    <div className={cx("rap-app", home && "rap-app-feed", suite && "rap-app-suite")}>
      <header className="rap-top">
        <div className="rap-brand-search">
          <button
            className="rap-top-logo"
            aria-label="Remote AI Platform home"
            onClick={() => (user ? go("feed") : openTab("", "Home"))}
          >
            <Brand s={40} decorative />
          </button>
          <form
            role="search"
            aria-label="Search everything"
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
            className={cx(searchOpen && "open")}
          >
            <Ic n="search" s={16} />
            <input
              aria-label="Search Remote AI Platform"
              placeholder="Search Remote AI Platform"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {searchOpen && (
              <div className="rap-search-drop" aria-label="Search suggestions">
                <div className="rap-search-drop-head">
                  <button type="button" aria-label="Close search" onClick={() => setSearchOpen(false)}>
                    <Ic n="back" s={20} />
                  </button>
                </div>
                {q.trim().length < 2 && (
                  <>
                    <p className="rap-search-drop-label">Recent searches</p>
                    {recent.length ? (
                      recent.map((x) => (
                        <button
                          type="button"
                          key={x}
                          className="rap-search-hit"
                          onClick={() => {
                            setQ(x);
                            runSearch("All", x);
                          }}
                        >
                          <span className="rap-search-hit-icon">
                            <Ic n="clock" s={18} />
                          </span>
                          <span className="min-w-0 flex-1 truncate">{x}</span>
                        </button>
                      ))
                    ) : (
                      <p className="rap-search-drop-none">No recent searches</p>
                    )}
                  </>
                )}
                {q.trim().length > 1 && (
                  <>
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
                        <span className="rap-search-hit-icon">
                          <Ic n={icon} s={18} />
                        </span>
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
                        <span className="rap-search-hit-icon">
                          <Ic n={h.icon} s={18} />
                        </span>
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
                      <button key={tab} type="button" className="rap-search-hit" onClick={() => runSearch(tab)}>
                        <span className="rap-search-hit-icon">
                          <Ic n={icon} s={18} />
                        </span>
                        <span className="min-w-0 flex-1 truncate">{label}</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </form>
        </div>
        <nav className="rap-primary" aria-label="Main navigation">
          {tabs.map(([p, l, i, area]) => (
            <button
              key={p}
              title={l}
              aria-label={tabBadge(area) ? `${l}, ${tabBadge(area)} new` : l}
              aria-current={isActive(p, area) ? "page" : undefined}
              className={isActive(p, area) ? "active" : ""}
              onClick={() => openTab(p, area)}
            >
              <span className="rap-tab-icon">
                <NavIc n={i} s={24} on={isActive(p, area)} />
                {badge(tabBadge(area))}
              </span>
              <span className="rap-tab-label">{l}</span>
            </button>
          ))}
        </nav>
        <div className="rap-tools">
          {!user && (
            <>
              <button className="rap-auth-link" onClick={() => go("login")}>
                Log in
              </button>
              <button className="rap-auth-join" onClick={() => go("register")}>
                Create account
              </button>
            </>
          )}
          {user && (
            <>
              <button
                className="rap-tool-phone"
                aria-label="Create"
                title="Create"
                aria-expanded={menu === "create"}
                onClick={() => toggle("create")}
              >
                <Ic n="plus" s={20} />
              </button>
              <button className="rap-tool-phone" aria-label="Search" title="Search" onClick={() => go("search")}>
                <Ic n="search" s={20} />
              </button>
              <button
                className="rap-tool-wide"
                aria-label="Menu"
                title="Menu"
                aria-expanded={menu === "all"}
                onClick={() => {
                  setToolSearch("");
                  toggle("all");
                }}
              >
                <Ic n="waffle" s={20} />
              </button>
              <button
                aria-label={badges.messages ? `Inbox, ${badges.messages} unread` : "Inbox"}
                title="Inbox: messages, meetings and calls"
                aria-expanded={menu === "messages"}
                onClick={() => toggle("messages")}
              >
                <NavIc n="chat" s={20} on />
                {badge(badges.messages)}
              </button>
              <button
                aria-label={badges.notifications ? `Notifications, ${badges.notifications} unread` : "Notifications"}
                title="Notifications"
                aria-expanded={menu === "notifications"}
                onClick={() => toggle("notifications")}
              >
                <NavIc n="bell" s={20} on />
                {badge(badges.notifications)}
              </button>
              <button
                className="rap-tool-wide rap-tool-me"
                aria-label="Your account"
                title="Your account"
                aria-expanded={menu === "account"}
                onClick={() => toggle("account")}
              >
                <Av name={me} s={40} src={user?.avatar_url} />
                <span className="rap-tool-chevron" aria-hidden="true">
                  <Ic n="down" s={12} />
                </span>
              </button>
            </>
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
        {drawer && user && <div className="rap-drawer-account">{account}</div>}
        {drawer && (
          <nav className="rap-drawer-sections" aria-label="Places">
            {tabs.map(([p, l, i, area]) => (
              <button
                key={p}
                aria-current={isActive(p, area) ? "page" : undefined}
                className={isActive(p, area) ? "active" : ""}
                onClick={() => openTab(p, area)}
              >
                <span className="rap-nav-icon" data-tone={navTone(i)}>
                  <Ic n={i} s={20} />
                </span>
                <span>{l}</span>
                {badge(tabBadge(area))}
              </button>
            ))}
          </nav>
        )}
        {/* Home has the profile card instead of a section list; every other place has its panel. */}
        {home && !drawer && <ProfileRail name={me} src={user?.avatar_url} route={r} />}
        {!(home && !drawer) && (
          <>
            <div className="rap-section-head">
              {/* The page's own header is its one h1; the panel names the place (h2). */}
              <h2>{section}</h2>
              {user && !drawer && (
                <button
                  className="rap-section-settings"
                  aria-label={`${section} settings`}
                  title="Settings"
                  onClick={() => go(section === "Inbox" ? "notifysettings" : "settings")}
                >
                  <Ic n="settings" s={20} />
                </button>
              )}
            </div>
            {user && !home && !drawer && RAIL_ACTION[section] && (
              <button className="rap-rail-action" onClick={() => go(RAIL_ACTION[section][0])}>
                <Ic n="plus" s={18} />
                {RAIL_ACTION[section][1]}
              </button>
            )}
            <nav aria-label={`${section} navigation`} className="rap-section-nav">
              {[...(catalog[section]?.groups ?? [{ label: "", items: (visible[section] ?? []) as NavItem[] }])].map(
                (g) => (
                  <div key={g.label || section} className="rap-tree-group">
                    {g.label && <h3>{g.label}</h3>}
                    {nav(g.items)}
                  </div>
                ),
              )}
            </nav>
            {/* Pages put their own panel content here (Jobs: the filters), see usePanelSlot. */}
            {!drawer && <div id="rap-panel-slot" className="rap-panel-slot" />}
          </>
        )}
        {!user && (
          <div className="rap-guest-cta">
            <p>Join to apply, message and hire.</p>
            <button onClick={() => go("register")}>Create new account</button>
            <button onClick={() => go("login")}>Log in</button>
          </div>
        )}
        <footer>
          <button onClick={() => go("privacy")}>Privacy</button> · <button onClick={() => go("terms")}>Terms</button> ·{" "}
          <button onClick={() => go("help")}>Help</button> · <span>Remote AI Platform</span>
        </footer>
      </aside>
      {user && r !== "assistant" && <AssistantDock go={go} />}
      {user && <TwoStepPrompt />}
      <main
        className={cx("rap-main", home && "rap-main-feed", railed && !wideWorkspace && "rap-main-railed")}
        data-screen={r}
        data-section={section}
      >
        {suite && <WorkspaceBar r={r} go={go} />}
        <div className="rap-content" data-route={r} key={r}>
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
          {r === "home" && <MemberListNotice />}
          {children}
          {railed && wideWorkspace && (
            <aside className="rap-right-section rap-work-related" aria-label="Related">
              <SectionRail route={r} />
            </aside>
          )}
        </div>
      </main>
      {railed && !wideWorkspace && (
        <aside className="rap-right rap-right-section" aria-label="Related">
          <SectionRail route={r} />
        </aside>
      )}
      {home && (
        <aside className="rap-right" aria-label="For you">
          {user && <PeopleRail />}
          {user && <JobsRail />}
          <NewsRail />
          <EventsRail />
          {!!contacts.length && (
            <>
              <div className="flex items-center justify-between">
                <h3>Contacts</h3>
                <button aria-label="Find people" onClick={() => go("suggestions")}>
                  <Ic n="search" s={18} />
                </button>
              </div>
              {contacts.map((p) => (
                <button
                  className="rap-contact"
                  key={p.id}
                  onClick={() => {
                    sessionStorage.setItem("rap-contact-id", p.id);
                    go("messenger");
                  }}
                >
                  <Av name={displayName(p)} s={36} />
                  <span>{displayName(p)}</span>
                </button>
              ))}
            </>
          )}
        </aside>
      )}
      <nav className="rap-mobile" aria-label="Mobile navigation">
        {tabs.map(([p, l, i, area]) => (
          <button
            key={p}
            aria-label={tabBadge(area) ? `${l}, ${tabBadge(area)} new` : l}
            aria-current={isActive(p, area) ? "page" : undefined}
            className={isActive(p, area) ? "active" : ""}
            onClick={() => openTab(p, area)}
          >
            <span className="rap-tab-icon">
              <NavIc n={i} s={24} on={isActive(p, area)} />
              {badge(tabBadge(area))}
            </span>
            <span>{l}</span>
          </button>
        ))}
        <button
          aria-label="Menu"
          aria-controls="rap-sidebar"
          aria-expanded={drawer}
          className={drawer ? "active" : ""}
          onClick={() => setDrawer(!drawer)}
        >
          <span className="rap-tab-icon">
            <Ic n={drawer ? "x" : "menu"} s={24} />
          </span>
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
            className={cx("rap-menu", menu === "all" && "wide", `rap-menu-${menu}`)}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="rap-sheet-grab" aria-hidden="true" />
            <div className="rap-menu-head">
              <h2>{MENU_TITLES[menu]}</h2>
              <button aria-label="Close menu" onClick={closeTools}>
                <Ic n="x" s={20} />
              </button>
            </div>
            {menu === "create" ? (
              <div className="rap-create-list">{nav(CREATE)}</div>
            ) : menu === "messages" ? (
              <MessagesPopover go={go} />
            ) : menu === "notifications" ? (
              <NotificationsPopover go={go} onRead={unreadN.reload} />
            ) : menu === "all" ? (
              <div className="rap-menu-cols">
                <div className="rap-menu-main">
                  <div className="rap-menu-search">
                    <Ic n="search" s={16} />
                    <input
                      aria-label="Search menu"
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
                      placeholder="Search menu"
                      value={toolSearch}
                      onChange={(event) => setToolSearch(event.target.value)}
                    />
                  </div>
                  {!toolSearch && (
                    <button
                      className="rap-menu-explore"
                      onClick={() => {
                        closeTools();
                        go("explore");
                      }}
                    >
                      <span className="rap-nav-icon" data-tone={navTone("compass")}>
                        <Ic n="compass" s={20} />
                      </span>
                      <span>
                        <b>Explore everything</b>
                        <small>Every feature on one page, with what it is for</small>
                      </span>
                    </button>
                  )}
                  {toolGroups.map(({ name, area, items }) => (
                    <section key={name} className="rap-area" aria-label={name}>
                      <h3>{name}</h3>
                      <p className="rap-area-blurb">{area.blurb}</p>
                      {nav(items)}
                    </section>
                  ))}
                  {!toolGroups.length && (
                    <p role="status" className="rap-pop-none">
                      Nothing in the menu matches.{" "}
                      <button className="font-semibold text-link" onClick={() => setToolSearch("")}>
                        Show everything
                      </button>
                    </p>
                  )}
                </div>
                <section className="rap-menu-create" aria-label="Create">
                  <h3>Create</h3>
                  {nav(CREATE)}
                </section>
              </div>
            ) : (
              account
            )}
          </div>
        </div>
      )}
      {user && <UpgradeSheet />}
    </div>
  );
}

/** Account menu (popover on computers, top of the menu drawer on phones). */
function AccountMenu({
  me,
  avatar,
  go,
  theme,
  setTheme,
  signOut,
}: {
  me: string;
  avatar?: string | null;
  go: (route: string) => void;
  theme: string;
  setTheme: (t: "light" | "dark" | "system") => void;
  signOut: () => void;
}) {
  const row = (icon: string, label: string, onClick: () => void, href?: string) =>
    href ? (
      <Link className="rap-nav" href={href}>
        <span className="rap-nav-icon rap-nav-icon-grey">
          <Ic n={icon} s={20} />
        </span>
        <span>{label}</span>
      </Link>
    ) : (
      <button className="rap-nav" onClick={onClick}>
        <span className="rap-nav-icon rap-nav-icon-grey">
          <Ic n={icon} s={20} />
        </span>
        <span>{label}</span>
      </button>
    );
  return (
    <div className="rap-account">
      <div className="rap-account-card">
        <button className="rap-person" onClick={() => go("profile")}>
          <Av name={me} s={36} src={avatar ?? undefined} />
          <span className="min-w-0">
            <b className="block truncate">{me}</b>
            <span className="rap-account-see">See your profile</span>
          </span>
        </button>
        <PremiumEntry where="account_menu" />
      </div>
      {row("settings", "Settings and privacy", () => go("settings"))}
      {row("question", "Help and support", () => go("help"))}
      {row("wallet", "Plans and pricing", () => {}, "/pricing")}
      <div className="rap-account-display">
        <span className="rap-nav-icon rap-nav-icon-grey" aria-hidden="true">
          <Ic n="moon" s={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p id="rap-display-label">Display</p>
          <div className="rap-theme" role="radiogroup" aria-labelledby="rap-display-label">
            {(
              [
                ["light", "Light"],
                ["dark", "Dark"],
                ["system", "Automatic"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={theme === k} onClick={() => setTheme(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>
      {row("logout", "Log out", signOut)}
    </div>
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
