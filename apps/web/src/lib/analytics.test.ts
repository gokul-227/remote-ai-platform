import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn(() => Promise.resolve({}));
vi.mock("./api", () => ({ default: { post } }));

import { allowedProperties, analyticsAllowed, track, trackAnonymous, trackOnce } from "./analytics";
import { attributionHeaders, captureAttribution, clearAttribution, pageCategory, referrerType } from "./attribution";
import { CLIENT_EVENT_PROPERTIES } from "./analytics_taxonomy";

const setNav = (key: string, value: unknown) =>
  Object.defineProperty(navigator, key, { value, configurable: true, writable: true });

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  sessionStorage.clear();
  post.mockClear();
  setNav("doNotTrack", null);
  setNav("globalPrivacyControl", undefined);
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(null, { status: 201 }))));
});
afterEach(() => vi.unstubAllGlobals());

describe("allow-list", () => {
  it("drops properties outside the event's allow-list and anything that is not a short token", () => {
    expect(
      allowedProperties("search_performed", {
        surface: "jobs",
        has_query: true,
        filter_count: 2,
        query: "senior rust engineer", // free-text search terms never leave the page
        email: "someone@example.com",
        result_bucket: "two words",
      }),
    ).toEqual({ surface: "jobs", has_query: true, filter_count: 2 });
    expect(allowedProperties("cta_clicked", { source: "https://x.example/?a=1", cta: "signup" })).toEqual({ cta: "signup" });
  });

  it("every client event has an allow-list", () => {
    for (const props of Object.values(CLIENT_EVENT_PROPERTIES)) expect(Array.isArray(props)).toBe(true);
  });

  it("sends only the cleaned properties", async () => {
    track("upgrade_clicked", { source: "menu", plan: "pro", ...({ name: "Ada" } as object) });
    await flush();
    expect(post).toHaveBeenCalledWith("/analytics/events", {
      event_name: "upgrade_clicked",
      properties: { source: "menu", plan: "pro" },
    });
  });
});

describe("Do Not Track and Global Privacy Control", () => {
  it("is on by default", () => expect(analyticsAllowed()).toBe(true));

  it.each([
    ["doNotTrack", "1"],
    ["globalPrivacyControl", true],
  ])("%s turns every event off", async (key, value) => {
    setNav(key, value);
    expect(analyticsAllowed()).toBe(false);
    track("feature_used", { feature: "documents" });
    trackAnonymous("landing_viewed", { page: "home" });
    trackOnce("f:x", "feature_used", { feature: "x" });
    await flush();
    expect(post).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("anonymous beacon", () => {
  it("posts without credentials or a session", () => {
    trackAnonymous("landing_viewed", { page: "jobs", referrer_type: "search" });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/v1\/analytics\/events$/);
    expect(init.credentials).toBe("omit");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(String(init.body))).toEqual({
      event_name: "landing_viewed",
      properties: { page: "jobs", referrer_type: "search" },
    });
  });

  it("trackOnce sends each key once per tab session", async () => {
    trackOnce("f:documents", "feature_used", { feature: "documents" });
    trackOnce("f:documents", "feature_used", { feature: "documents" });
    await flush();
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe("first-touch attribution", () => {
  it("keeps the first visit's campaign tags in sessionStorage, never utm_term or the path", () => {
    const first = captureAttribution("?utm_source=Newsletter&utm_medium=email&utm_term=rust+jobs&utm_campaign=bad value", "/jobs/acme-senior-engineer-123");
    expect(first).toEqual({ landing_page: "job", utm_source: "newsletter", utm_medium: "email" });
    // A later page with other tags does not overwrite the first touch.
    captureAttribution("?utm_source=other", "/pricing");
    expect(attributionHeaders()).toEqual({ "X-RAP-Attribution": "landing_page=job&utm_source=newsletter&utm_medium=email" });
    expect(document.cookie).toBe("");
    clearAttribution();
    expect(attributionHeaders()).toEqual({});
  });

  it("categorises pages and referrers without keeping either", () => {
    expect(pageCategory("/")).toBe("home");
    expect(pageCategory("/people/ada-lovelace")).toBe("people");
    expect(pageCategory("/some/unknown")).toBe("other");
    expect(referrerType("", "remoteaiplatform.com")).toBe("direct");
    expect(referrerType("https://www.google.com/search?q=x", "remoteaiplatform.com")).toBe("search");
    expect(referrerType("https://www.linkedin.com/feed/", "remoteaiplatform.com")).toBe("social");
    expect(referrerType("https://blog.example.org/post", "remoteaiplatform.com")).toBe("referral");
    expect(referrerType("https://remoteaiplatform.com/jobs", "remoteaiplatform.com")).toBe("internal");
  });
});
