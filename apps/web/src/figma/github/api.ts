import { useCallback, useEffect, useState } from "react";
import api, { extractErrorMessage } from "@/lib/api";

/* Reading GitHub. Public repositories are read by the member's own browser from GitHub's public API (60
 * requests an hour for each address, no sign-in). A member who connected GitHub reads through our relay with
 * their own token instead, which also opens their private repositories (apps/api/app/domains/github). */

export type GhStatus = { configured: boolean; connected: boolean; login: string | null; private_access: boolean };
export class GhError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

let relay = false;
/** Use the member's GitHub connection for every read from now on. */
export const setRelay = (on: boolean) => {
  if (relay !== on) cache.clear();
  relay = on;
};

const cache = new Map<string, { at: number; data: unknown }>();
const FRESH = 60_000;

export async function gh<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v));
  const key = `${relay}:${path}?${q}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH) return hit.data as T;
  let data: unknown;
  if (relay) {
    try {
      data = (await api.get("/github/relay", { params: { ...Object.fromEntries(q), path } })).data;
    } catch (e: any) {
      const status = e?.response?.status ?? 0;
      throw new GhError(extractErrorMessage(e, "GitHub didn’t answer. Try again."), status);
    }
  } else {
    let res: Response;
    try {
      res = await fetch(`https://api.github.com/${path}${q.size ? `?${q}` : ""}`, {
        headers: { Accept: "application/vnd.github+json" },
      });
    } catch {
      throw new GhError("GitHub can’t be reached. Check your connection and try again.", 0);
    }
    if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
      const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
      const at = reset ? new Date(reset).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "an hour";
      throw new GhError(
        `GitHub allows 60 reads an hour without signing in. Try again after ${at}, or connect GitHub.`,
        429,
      );
    }
    if (res.status === 404) throw new GhError("Not found on GitHub. Check the name, or it may be private.", 404);
    if (res.status === 422) throw new GhError("GitHub couldn’t search for that. Try other words.", 422);
    if (!res.ok) throw new GhError("GitHub didn’t answer. Try again.", res.status);
    data = await res.json();
  }
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  return data as T;
}

/** Load a GitHub path; `null` waits. */
export function useGh<T>(path: string | null, params?: Record<string, string | number | undefined>) {
  const [state, setState] = useState<{ key: string; data?: T; error?: GhError }>({ key: "" });
  const [tick, setTick] = useState(0);
  const key = path ? `${path}?${JSON.stringify(params ?? {})}#${tick}` : "";
  useEffect(() => {
    if (!path) return;
    let live = true;
    gh<T>(path, params).then(
      (data) => live && setState({ key, data }),
      (error: GhError) => live && setState({ key, error }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const reload = useCallback(() => {
    cache.clear();
    setTick((n) => n + 1);
  }, []);
  const now = state.key === key;
  return { data: now ? state.data : undefined, error: now ? state.error : undefined, loading: !!path && !now, reload };
}

/** File text from the contents API (base64), or null for binary files. */
export function decodeContent(b64: string): string | null {
  const bytes = Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0));
  if (bytes.subarray(0, 8000).includes(0)) return null;
  return new TextDecoder().decode(bytes);
}

/** "owner/repo" from a name or any github.com address. */
export function parseRepo(input: string): { owner: string; repo: string; pull?: number } | null {
  const t = input.trim().replace(/\.git$/, "");
  const m =
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/pull\/(\d+))?/i.exec(t) ??
    /^([\w.-]+)\/([\w.-]+)(?:#(\d+))?$/.exec(t);
  if (!m || m[1].includes("..") || m[2].includes("..")) return null;
  return { owner: m[1], repo: m[2], ...(m[3] ? { pull: Number(m[3]) } : {}) };
}

const RECENT = "rap-gh-recent";
export const recentRepos = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
};
export const rememberRepo = (name: string) => {
  try {
    localStorage.setItem(RECENT, JSON.stringify([name, ...recentRepos().filter((r) => r !== name)].slice(0, 8)));
  } catch {
    /* Private mode: nothing to remember. */
  }
};

export const ago = (iso?: string | null) => {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const units: [number, string][] = [
    [31536000, "year"],
    [2592000, "month"],
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
  ];
  for (const [n, u] of units) if (s >= n) return `${Math.floor(s / n)} ${u}${Math.floor(s / n) > 1 ? "s" : ""} ago`;
  return "just now";
};
export const count = (n?: number) =>
  n === undefined ? "" : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")}k` : String(n);
export const size = (n?: number) =>
  n === undefined
    ? ""
    : n < 1024
      ? `${n} B`
      : n < 1048576
        ? `${(n / 1024).toFixed(1)} KB`
        : `${(n / 1048576).toFixed(1)} MB`;
