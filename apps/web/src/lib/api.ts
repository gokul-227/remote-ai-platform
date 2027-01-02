import { firstTouchHeaders } from "./firstTouch";
import { inviteMoment } from "./referral";
import { attributionHeaders, clearAttribution } from "./attribution";
import axios from "axios";
import { AUTH_ROUTES, rememberReturnTo } from "./returnTo";
// The Supabase client (~80 kB gzipped) is loaded only when a session must be refreshed or
// ended: public pages import this module for sign-up prompts and never need it (F063).
const loadSupabase = () => import("@/lib/supabase").then((m) => m.supabase);
import { WORKOS_ENABLED, refreshTokens } from "@/lib/workos";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function generateRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

export const api = axios.create({
  baseURL: `${API_URL}/api/v1`,
  timeout: 15_000,
  paramsSerializer: {
    serialize: (params) => {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value === undefined || value === null || value === "") return;
        if (Array.isArray(value)) {
          value.forEach((item) => searchParams.append(key, String(item)));
          return;
        }
        searchParams.append(key, String(value));
      });
      return searchParams.toString();
    },
  },
  headers: {
    "Content-Type": "application/json",
  },
});

// Storage can be blocked (privacy settings, some embedded browsers); then the
// app works signed-out instead of failing every request (AUTH-02).
const readToken = (): string | null => {
  try {
    return localStorage.getItem("remote_ai_platform_token");
  } catch {
    return null;
  }
};

// One refresh at a time: concurrent 401s share the same attempt, so a burst
// of expired requests cannot race (one failing and signing the user out while
// another succeeds). Cleared when it settles (AUTH-02).
let refreshing: Promise<string> | null = null;
function refreshAccessToken(): Promise<string> {
  refreshing ??= (async () => {
    if (WORKOS_ENABLED) {
      // WorkOS rotates refresh tokens: store the new one every time.
      const stored = localStorage.getItem("remote_ai_platform_refresh_token");
      if (!stored) throw new Error("No session");
      const tokens = await refreshTokens(stored);
      localStorage.setItem("remote_ai_platform_token", tokens.access_token);
      if (tokens.refresh_token) localStorage.setItem("remote_ai_platform_refresh_token", tokens.refresh_token);
      return tokens.access_token;
    }
    const { data, error: refreshError } = await (await loadSupabase()).auth.refreshSession();
    if (refreshError || !data.session) throw refreshError || new Error("No session");
    const { access_token, refresh_token } = data.session;
    localStorage.setItem("remote_ai_platform_token", access_token);
    localStorage.setItem("remote_ai_platform_refresh_token", refresh_token);
    return access_token;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** No answer, a busy service or a server error says nothing about the session: keep it and let the member try again. */
function refreshUnavailable(err: unknown): boolean {
  const { status, name } = (err ?? {}) as { status?: number; name?: string };
  if (typeof status === "number" && status > 0) return status === 408 || status === 429 || status >= 500;
  return name === "TypeError" || name === "AuthRetryableFetchError";
}

/** Seconds since the epoch at which a JWT expires, or null when it cannot be read. */
export function tokenExpiry(token: string): number | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof json.exp === "number" ? json.exp : null;
  } catch {
    return null;
  }
}

export const ACTIVE_ORG_KEY = "rap-active-org";

// Interceptor to attach JWT token and a unique request trace ID
// The JSON default above would turn a form into text and the server would find no file in it. Without a
// type the browser sets the right one (with its boundary). Files also need longer than the usual 15 seconds.
api.interceptors.request.use((config) => {
  if (typeof FormData !== "undefined" && config.data instanceof FormData) {
    config.headers.delete("Content-Type");
    config.timeout = Math.max(config.timeout ?? 0, 120_000);
  }
  return config;
});

api.interceptors.request.use(async (config) => {
  config.headers["X-Request-ID"] = generateRequestId();
  if (typeof window !== "undefined") {
    // RAP-F-021: the organisation a member of several organisations chose to act for.
    let org: string | null = null;
    try {
      org = localStorage.getItem(ACTIVE_ORG_KEY);
    } catch {
      org = null; // storage blocked (private mode): act for the default organisation
    }
    if (org && config.headers) config.headers["X-Organisation-Id"] = org;
    let token = readToken();
    // A stored token that has already expired (after time away) would make every first request
    // fail with 401 and retry; refresh once up front instead. Failure falls through to the 401 path.
    const exp = token ? tokenExpiry(token) : null;
    if (token && exp !== null && exp * 1000 < Date.now() + 15_000 && localStorage.getItem("remote_ai_platform_refresh_token")) {
      try {
        token = await refreshAccessToken();
      } catch {
        // Keep the old token: the response interceptor decides whether to sign out.
      }
    }
    if (token && config.headers) {
      if (config.url?.endsWith("/auth/me")) Object.assign(config.headers, firstTouchHeaders());
      config.headers.Authorization = `Bearer ${token}`;
      // First-touch campaign tags ride on the call that may create the account (analytics).
      if (config.method === "get" && config.url === "/auth/me") Object.assign(config.headers, attributionHeaders());
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (typeof window !== "undefined" && inviteMoment(response.config?.method, response.config?.url))
      window.dispatchEvent(new Event("rap:invite"));
    if (response.config?.method === "get" && response.config?.url === "/auth/me" && response.config.headers?.Authorization)
      clearAttribution();
    return response;
  },
  async (error) => {
    const config = error.config as (typeof error.config & { _retry?: boolean }) | undefined;

    // On 401 — attempt a silent Supabase session refresh, since Supabase
    // (not this app) issues and owns the token lifecycle now.
    // Only a request that carried a session can have an expired one: an
    // anonymous visitor's 401 must never bounce them to sign-in. Sign-out
    // calls must not try to revive the session they are ending.
    const hadSession = Boolean(config?.headers?.Authorization);
    // Two-step sign-in: the session is valid but still needs a code. Never refresh or
    // sign out for this; the shell asks for the code (figma/TwoStep.tsx).
    if (error.response?.status === 401 && error.response?.data?.detail === "mfa_required") {
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("rap:mfa"));
      return Promise.reject(error);
    }
    if (
      error.response?.status === 401 &&
      config &&
      hadSession &&
      !config._retry &&
      !config.url?.includes("/auth/logout")
    ) {
      config._retry = true;
      try {
        const access_token = await refreshAccessToken();
        if (config.headers) config.headers.Authorization = `Bearer ${access_token}`;
        return api(config);
      } catch (refreshError) {
        if (refreshUnavailable(refreshError)) return Promise.reject(error);
        // Refresh refused: the session is over. Clear it and ask for a new sign-in.
        // Another request may have refreshed meanwhile: only sign out if no
        // newer token than the one this request carried exists.
        const current = readToken();
        if (current && `Bearer ${current}` !== config.headers?.Authorization) {
          if (config.headers) config.headers.Authorization = `Bearer ${current}`;
          return api(config);
        }
        if (!WORKOS_ENABLED) await (await loadSupabase()).auth.signOut();
        try {
          localStorage.removeItem("remote_ai_platform_token");
          localStorage.removeItem("remote_ai_platform_refresh_token");
          localStorage.removeItem("remote_ai_platform_user");
        } catch {}
        if (typeof window !== "undefined") {
          const here = window.location.hash.slice(1);
          // Several requests end together: only the first still knows the page.
          if (!AUTH_ROUTES.includes(here.split("/")[0])) {
            rememberReturnTo(here);
            window.location.hash = "login/ended";
          }
          window.dispatchEvent(new Event("rap:session-ended"));
        }
        return Promise.reject(error);
      }
    }

    // A free allowance is used up (weekly applications or AI calls): tell the
    // shell so it can show the upgrade sheet (see figma/rap_upgrade.tsx).
    const code = error.response?.data?.code;
    if (
      error.response?.status === 402 &&
      UPGRADE_CODES.has(code) &&
      typeof window !== "undefined"
    ) {
      window.dispatchEvent(
        new CustomEvent("rap:upgrade", { detail: { reason: code, message: extractErrorMessage(error, "") } }),
      );
    }

    return Promise.reject(error);
  },
);

const UPGRADE_CODES = new Set(["APPLICATION_LIMIT", "AI_ALLOWANCE_USED", "HIRE_REQUIRED", "HIRE_PRO_REQUIRED", "JOB_LIMIT", "NO_SEAT"]);

// Handle both the platform validation envelope and legacy FastAPI detail arrays.
// Never pass raw error objects to React.
export function extractErrorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { detail?: unknown; details?: unknown; error?: unknown } } })?.response
    ?.data;
  const detail = data?.detail;
  if (typeof detail === "string") return detail;
  if (!Array.isArray(detail) && Array.isArray(data?.details)) {
    const messages = data.details.flatMap((item: unknown) => {
      if (!item || typeof item !== "object") return [];
      const { field, message, code } = item as { field?: unknown; message?: unknown; code?: unknown };
      if (code !== "VALIDATION_ERROR" || typeof message !== "string" || !message.trim()) return [];
      const label = typeof field === "string" ? field.replace(/^(body|query|path)\./, "").replaceAll("_", " ") : "";
      return [label ? `${label}: ${message.trim()}` : message.trim()];
    });
    if (messages.length) return messages.join(" · ");
  }
  // Domain, AI and rate-limit errors use the { error } envelope instead of { detail }.
  if (typeof data?.error === "string" && !Array.isArray(detail)) return data.error;
  if (Array.isArray(detail)) {
    const joined = detail
      .map((d) => (typeof d === "string" ? d : (d as { msg?: string })?.msg))
      .filter(Boolean)
      .join(" ");
    return joined || fallback;
  }
  return fallback;
}

export default api;
