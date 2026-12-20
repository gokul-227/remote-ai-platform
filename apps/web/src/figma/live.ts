"use client";

/**
 * Live-data adapters for the Figma Make screens: fetch from the real API and
 * map records into the field shapes the Figma markup already reads, so the
 * screens stay visually identical while showing real data.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import api from "@/lib/api";
import { useAuth } from "@/lib/auth";

export interface ApiJob {
  id: string;
  /** Questions the organisation asks every applicant (answered when applying). */
  screening_questions?: { id: string; question: string; required?: boolean }[];
  /** Paid labels on this job ("featured", "urgent"); always shown. */
  promotions?: string[];
  title: string;
  description?: string | null;
  company_id?: string | null;
  company_name?: string | null;
  company_logo?: string | null;
  location?: string | null;
  is_remote?: boolean;
  job_type?: string | null;
  experience_level?: string | null;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_period?: string | null;
  budget_min?: number | null;
  budget_max?: number | null;
  currency?: string | null;
  skills?: string[];
  source?: string | null;
  external_url?: string | null;
  posted_at?: string;
  expired_at?: string | null;
  match_score?: number;
}

/** The Figma JOBS row shape (rap_kit.tsx), plus the original API record. */
export interface FigmaJob {
  id: string;
  t: string;
  co: string;
  loc: string;
  type: string;
  pay: string;
  post: string;
  ap?: number;
  m?: number;
  easy: boolean;
  lvl: string;
  tags: string[];
  raw: ApiJob;
}

const title = (s?: string | null) => (s || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

// The API's sign-up placeholder; never shown as a person's name.
export const PLACEHOLDER_NAME = "Member";
export const UNNAMED = "Name not set";
type Named = { display_name?: string | null; full_name?: string | null; name?: string | null } | null | undefined;

/** One way to show a person: their real name, never the "Member" placeholder or a role. */
export function displayName(p: Named | string): string {
  const raw = typeof p === "string" ? p : p?.display_name || p?.full_name || p?.name || "";
  const n = raw.trim();
  return n && n !== PLACEHOLDER_NAME ? n : UNNAMED;
}

/** True while the signed-in member still has the placeholder name. */
export function needsName(p: Named): boolean {
  return displayName(p) === UNNAMED;
}

/** A moment in the member's own locale, without seconds: "Dec 20, 2026, 4:27 PM". */
export const dateTime = (value: string | number | Date) =>
  new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function timeAgo(iso?: string | null): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  const steps: Array<[number, string]> = [
    [31557600, "year"],
    [2629800, "month"],
    [604800, "week"],
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
  ];
  for (const [sec, name] of steps)
    if (s >= sec) {
      const n = Math.floor(s / sec);
      return `${n} ${name}${n > 1 ? "s" : ""} ago`;
    }
  return "just now";
}

const PERIOD: Record<string, string> = { year: "/yr", month: "/mo", hour: "/hr", project: " project" };

/** Pay as the source states it. The period is shown only when the source gives one; never guessed from the amount. */
export function formatPay(j: ApiJob): string {
  // Zero means "not stated" (a post's empty pay field), never a real rate: show nothing, not "$0".
  const pos = (n: number | null | undefined) => (n != null && n > 0 ? n : null);
  const salary = pos(j.salary_min) != null || pos(j.salary_max) != null;
  const lo = pos(salary ? j.salary_min : j.budget_min),
    hi = pos(salary ? j.salary_max : j.budget_max);
  if (lo == null && hi == null) return "";
  const sym = !j.currency || j.currency === "USD" ? "$" : `${j.currency} `;
  const f = (n: number) => `${sym}${n >= 10000 ? Math.round(n / 1000) + "K" : n.toLocaleString()}`;
  const amount = lo != null && hi != null && lo !== hi ? `${f(lo)} - ${f(hi)}` : f((lo ?? hi) as number);
  // Some sources tag hourly rates as yearly; a "yearly" figure under 1,000 is not a salary, so show no period.
  const implausibleYear = j.salary_period === "year" && ((hi ?? lo) as number) < 1000;
  const suffix = salary ? (implausibleYear ? "" : (PERIOD[j.salary_period ?? ""] ?? "")) : " budget";
  return amount + suffix;
}

export const isDirectJob = (j: ApiJob) => !j.external_url && (!j.source || j.source.toUpperCase() === "DIRECT");

export function toFigmaJob(j: ApiJob): FigmaJob {
  return {
    id: j.id,
    t: j.title,
    co: j.company_name || "Company",
    loc: j.location || (j.is_remote ? "Remote" : "On-site"),
    type: j.job_type && j.job_type !== "unspecified" ? sentence(j.job_type) : "",
    pay: formatPay(j),
    post: timeAgo(j.posted_at),
    m: typeof j.match_score === "number" ? Math.round(j.match_score) : undefined,
    easy: isDirectJob(j),
    lvl: title(j.experience_level?.toLowerCase()),
    tags: j.skills ?? [],
    raw: j,
  };
}

/**
 * A link from user or third-party data, only if it is http(s); otherwise
 * undefined, so javascript:/data: URLs never reach an href, src or window.open.
 * (The API rejects them on input; this covers anything stored earlier.)
 */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

const RETURN_KEY = "rap-return-to";
export const AUTH_ROUTES = ["login", "register", "forgot", "reset", "callback"];

/** Remember the page a visitor was on when they were sent to sign in. */
export function rememberReturnTo(route: string) {
  if (!route || AUTH_ROUTES.includes(route.split("/")[0])) return;
  try {
    sessionStorage.setItem(RETURN_KEY, route);
  } catch {
    // Storage unavailable: they land on their home page instead.
  }
}

/** Leave deferred destinations in place until the member finishes onboarding. */
export function registrationRoute(): string {
  try {
    if (sessionStorage.getItem(RETURN_KEY) === "onboarding/resume") return takeReturnTo("onboarding");
  } catch {
    // Registration works without storage.
  }
  return "onboarding";
}

/** Where to go after signing in: the remembered page (once), else `fallback`. */
export function takeReturnTo(fallback: string): string {
  try {
    const route = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    // Only a plain hash route of this app (name + optional id); never a URL.
    if (route && /^[a-z0-9]+(\/[A-Za-z0-9%._-]+)?$/.test(route) && !AUTH_ROUTES.includes(route.split("/")[0])) {
      return route;
    }
  } catch {
    // fall through
  }
  return fallback;
}

/** Navigate the hash router. Kept in one place so components never write window state directly. */
export function goRoute(route: string) {
  window.location.hash = route;
}

/** Minimal fetch hook (the Figma app has no query library). */
/** Requests that can only answer 404 "no professional profile yet". */
const NEEDS_PROFILE = /^\/(engineers\/me|matching\/recommendations|matching\/jobs\/[^/]+)$/;
/** The 404 those requests would return, answered locally (A-13: no console error, same UI branches). */
const ORG_READS = new Set(["/companies/me", "/jobs/company", "/applications/company"]);
const NO_ORG = { response: { status: 404, data: { detail: "Create your organization profile first" } } };
const NO_PROFILE = { response: { status: 404, data: { detail: "Create your professional profile first." } } };

export function useApi<T>(requested: string | null, params?: Record<string, unknown>) {
  const { user } = useAuth();
  const noProfile = !!requested && user?.has_professional_profile === false && NEEDS_PROFILE.test(requested);
  const path = noProfile ? null : requested;
  const [tick, setTick] = useState(0);
  // A resource is who is asking + what; data is only ever shown for the
  // current resource, so switching resource or account never shows the
  // previous one's (possibly private) content, even if the new request fails.
  // A request is the resource + reload tick; reloading the same resource
  // keeps its data on screen while refreshing.
  const resKey = path ? `${user?.id ?? "anon"}|${path}${JSON.stringify(params ?? {})}` : null;
  const reqKey = resKey ? `${resKey}#${tick}` : null;
  const [state, setState] = useState<{
    req?: string | null;
    res?: string | null;
    data?: T;
    total?: number;
    capped?: boolean;
    error?: unknown;
  }>({});
  useEffect(() => {
    if (!path) return;
    let live = true;
    api
      .get<T>(path, { params: ORG_READS.has(path) ? { ...params, allow_missing: true } : params })
      .then((r) => {
        if (!live) return;
        // Preserve the existing setup prompt for both legacy 404 and optional 204 responses.
        if (r.status === 204 && ORG_READS.has(path)) {
          setState({ req: reqKey, res: resKey, error: NO_ORG });
          return;
        }
        // Paginated endpoints report the full match count in X-Total-Count.
        const header = r.headers?.["x-total-count"];
        // Broad searches report "N+" (X-Total-Count-Capped) instead of an exact count.
        const capped = String(r.headers?.["x-total-count-capped"] ?? "") === "true";
        setState({
          req: reqKey,
          res: resKey,
          data: r.data,
          total: header != null ? Number(header) : undefined,
          capped,
        });
      })
      .catch(
        (e) =>
          live &&
          setState((s) =>
            s.res === resKey ? { ...s, req: reqKey, error: e } : { req: reqKey, res: resKey, error: e },
          ),
      );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reqKey]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const current = !!resKey && state.res === resKey;
  if (noProfile) return { data: undefined, total: undefined, capped: false, error: NO_PROFILE, loading: false, reload };
  return {
    data: current ? state.data : undefined,
    total: current ? state.total : undefined,
    capped: current ? !!state.capped : false,
    error: state.req === reqKey ? state.error : undefined,
    loading: !!path && state.req !== reqKey,
    reload,
  };
}

export const statusOf = (e: unknown) => (e as { response?: { status?: number } } | undefined)?.response?.status;

/** Every non-staff account is one kind of member: it can find work, freelance and hire. */
// Every signed-in account is a member of the product; staff (ADMIN) also have the
// separate staff console.
export const isMember = (user: { role?: string } | null | undefined): boolean =>
  !!user && (user.role === "ENGINEER" || user.role === "COMPANY" || user.role === "ADMIN");

/** Skills without blanks or repeats (case-insensitive), first spelling kept. */
export const uniqueSkills = (skills: string[] | null | undefined): string[] => {
  const seen = new Set<string>();
  return (skills ?? []).filter((s) => {
    const k = s?.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

const RUN_IN_HEADINGS = [
  "About the role",
  "About the job",
  "About the team",
  "About the position",
  "About us",
  "About you",
  "The role",
  "Key responsibilities",
  "Responsibilities",
  "Requirements",
  "Qualifications",
  "What you'll do",
  "What you will do",
  "What we offer",
  "Who you are",
  "Benefits",
  "Nice to have",
  "Your role",
  "Your profile",
  "Job description",
];
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Imported plain-text descriptions often lose the line break after a heading ("About Acme Acme
 * is…", "Requirements You have…"). Put known headings on their own line when they start the text
 * or a sentence and run straight into a capitalised word. */
export function splitRunInHeadings(text: string, company?: string): string {
  const heads = RUN_IN_HEADINGS.map(escRe);
  if (company && company.trim().length > 1) heads.push(`About ${escRe(company.trim())}`);
  const re = new RegExp(`(^|[.!?]\\s+|\\n)(${heads.join("|")}):?[ \\t]+(?=[A-Z])`, "g");
  return text.replace(re, (_m, pre: string, head: string) => {
    const lead = pre === "" ? "" : pre === "\n" ? "\n" : `${pre.trimEnd()}\n\n`;
    return `${lead}${head}\n`;
  });
}

const WIDE = "(min-width: 768px)";
/** True from tablet width up (and where media queries are unavailable). */
export function useWide(): boolean {
  return useSyncExternalStore(
    (change) => {
      const media = window.matchMedia?.(WIDE);
      media?.addEventListener?.("change", change);
      return () => media?.removeEventListener?.("change", change);
    },
    () => window.matchMedia?.(WIDE)?.matches ?? true,
    () => true,
  );
}
