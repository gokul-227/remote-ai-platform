/**
 * First-touch campaign attribution (docs/analytics/EVENTS.md).
 *
 * On the first page of a visit, utm_source / utm_medium / utm_campaign / utm_content and the
 * landing page category are kept in sessionStorage (never a cookie, gone when the tab
 * closes). They travel once, as the X-RAP-Attribution header on the sign-in call that
 * creates an account, and the server attaches them to signup_completed only. utm_term is
 * never kept (it often carries search keywords).
 */
const KEY = "rap-attribution";
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content"] as const;
const TOKEN = /^[a-z0-9][a-z0-9_.:-]{0,63}$/;

export type Attribution = Partial<Record<(typeof UTM_KEYS)[number] | "landing_page", string>>;

/** Coarse page category for a path: never the path itself (it can name a person or a job). */
export function pageCategory(pathname: string): string {
  const first = pathname.split("/").filter(Boolean)[0] ?? "";
  if (!first) return "home";
  const known: Record<string, string> = {
    jobs: "job",
    "remote-jobs": "jobs",
    "work-from-home-jobs": "jobs",
    "remote-salaries": "salaries",
    "remote-work": "guides",
    guides: "guides",
    tools: "tools",
    pricing: "pricing",
    upgrade: "pricing",
    companies: "company",
    people: "people",
    posts: "post",
    groups: "groups",
    events: "events",
    join: "join",
    invite: "join",
    help: "help",
    about: "about",
    contact: "contact",
    privacy: "legal",
    cookies: "legal",
    terms: "legal",
    legal: "legal",
  };
  return known[first] ?? "other";
}

/** Where the visit came from, as a category: search, social, referral (another site) or direct. */
export function referrerType(referrer: string, ownHost: string): string {
  if (!referrer) return "direct";
  let host = "";
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return "direct";
  }
  if (!host || host === ownHost || host.endsWith(`.${ownHost.replace(/^www\./, "")}`)) return "internal";
  if (/(^|\.)(google|bing|duckduckgo|yahoo|ecosia|qwant|startpage|baidu|yandex)\./.test(host)) return "search";
  if (/(^|\.)(linkedin|lnkd|twitter|x|t|facebook|fb|instagram|reddit|youtube|threads|mastodon|bsky)\.|news\.ycombinator\.com/.test(host))
    return "social";
  return "referral";
}

/** Store first-touch attribution for this tab if none is stored yet; returns what is stored. */
export function captureAttribution(search: string, pathname: string): Attribution | null {
  try {
    const existing = sessionStorage.getItem(KEY);
    if (existing) return JSON.parse(existing) as Attribution;
    const params = new URLSearchParams(search);
    const out: Attribution = { landing_page: pageCategory(pathname) };
    for (const key of UTM_KEYS) {
      const value = (params.get(key) || "").trim().toLowerCase().slice(0, 64);
      if (value && TOKEN.test(value)) out[key] = value;
    }
    sessionStorage.setItem(KEY, JSON.stringify(out));
    return out;
  } catch {
    return null; // storage blocked: no attribution, nothing breaks
  }
}

/** Header for the sign-in call that may create the account; empty when nothing is stored. */
export function attributionHeaders(): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return {};
    const value = JSON.parse(raw) as Attribution;
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(value)) if (typeof v === "string" && TOKEN.test(v)) params.set(k, v);
    const header = params.toString();
    return header ? { "X-RAP-Attribution": header } : {};
  } catch {
    return {};
  }
}

/** Attribution is used once: after the account call it is forgotten. */
export function clearAttribution(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing stored */
  }
}
