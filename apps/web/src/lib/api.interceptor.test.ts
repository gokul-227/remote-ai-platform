import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refreshSession = vi.fn();
const signOut = vi.fn();
vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { refreshSession: () => refreshSession(), signOut: () => signOut() } },
}));

import api from "./api";

describe("401 handling", () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = "#jobs";
    refreshSession.mockReset().mockResolvedValue({ data: { session: null }, error: new Error("no session") });
    signOut.mockReset().mockResolvedValue({});
    api.defaults.adapter = async (config) => Promise.reject({ config, response: { status: 401, data: {} } });
  });
  afterEach(() => {
    api.defaults.adapter = undefined;
  });

  it("never sends an anonymous visitor to sign-in", async () => {
    await expect(api.get("/auth/me")).rejects.toBeTruthy();
    expect(refreshSession).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("#jobs");
  });

  it("tries to refresh an expired session, then signs out and goes to sign-in", async () => {
    localStorage.setItem("remote_ai_platform_token", "expired");
    await expect(api.get("/auth/me")).rejects.toBeTruthy();
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalled();
    expect(localStorage.getItem("remote_ai_platform_token")).toBeNull();
    expect(window.location.hash).toBe("#login/ended");
    expect(sessionStorage.getItem("rap-return-to")).toBe("jobs");
  });

  it("keeps the session when the renewal itself could not be reached", async () => {
    for (const problem of [new TypeError("Failed to fetch"), Object.assign(new Error("busy"), { status: 503 })]) {
      localStorage.setItem("remote_ai_platform_token", "expired");
      refreshSession.mockRejectedValue(problem);
      await expect(api.get("/auth/me")).rejects.toBeTruthy();
      expect(localStorage.getItem("remote_ai_platform_token")).toBe("expired");
      expect(window.location.hash).toBe("#jobs");
    }
    expect(signOut).not.toHaveBeenCalled();
  });

  it("shares one refresh between concurrent expired requests (AUTH-02)", async () => {
    localStorage.setItem("remote_ai_platform_token", "expired");
    let resolve!: (v: unknown) => void;
    refreshSession.mockReturnValue(new Promise((r) => (resolve = r)));
    const seen: string[] = [];
    api.defaults.adapter = async (config) => {
      const auth = String(config.headers?.Authorization);
      seen.push(auth);
      if (auth === "Bearer fresh") return { config, data: { ok: true }, status: 200, statusText: "OK", headers: {} };
      return Promise.reject({ config, response: { status: 401, data: {} } });
    };
    const calls = [api.get("/a"), api.get("/b"), api.get("/c")];
    await new Promise((r) => setTimeout(r, 0));
    resolve({ data: { session: { access_token: "fresh", refresh_token: "r2" } }, error: null });
    const results = await Promise.all(calls);
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem("remote_ai_platform_token")).toBe("fresh");
  });

  it("keeps working signed-out when storage is blocked", async () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    try {
      api.defaults.adapter = async (config) => ({
        config,
        data: config.headers?.Authorization ?? "anon",
        status: 200,
        statusText: "OK",
        headers: {},
      });
      const res = await api.get("/jobs");
      expect(res.data).toBe("anon");
    } finally {
      getItem.mockRestore();
    }
  });
});

describe("expired token on load", () => {
  afterEach(() => {
    api.defaults.adapter = undefined;
    localStorage.clear();
  });
  const jwt = (exp: number) => `h.${btoa(JSON.stringify({ exp })).replace(/=+$/, "")}.s`;

  it("refreshes a token that has already expired before sending, instead of failing first", async () => {
    localStorage.setItem("remote_ai_platform_token", jwt(Math.floor(Date.now() / 1000) - 60));
    localStorage.setItem("remote_ai_platform_refresh_token", "r1");
    refreshSession.mockReset().mockResolvedValue({ data: { session: { access_token: "fresh", refresh_token: "r2" } }, error: null });
    const seen: string[] = [];
    api.defaults.adapter = async (config) => {
      seen.push(String(config.headers.Authorization));
      return { data: {}, status: 200, statusText: "OK", headers: {}, config };
    };
    await api.get("/auth/me");
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(["Bearer fresh"]);
    expect(localStorage.getItem("remote_ai_platform_refresh_token")).toBe("r2");
  });

  it("leaves a valid token alone", async () => {
    const token = jwt(Math.floor(Date.now() / 1000) + 3600);
    localStorage.setItem("remote_ai_platform_token", token);
    localStorage.setItem("remote_ai_platform_refresh_token", "r1");
    refreshSession.mockReset();
    const seen: string[] = [];
    api.defaults.adapter = async (config) => {
      seen.push(String(config.headers.Authorization));
      return { data: {}, status: 200, statusText: "OK", headers: {}, config };
    };
    await api.get("/auth/me");
    expect(refreshSession).not.toHaveBeenCalled();
    expect(seen).toEqual([`Bearer ${token}`]);
  });
});
