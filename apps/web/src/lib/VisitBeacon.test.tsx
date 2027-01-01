import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VisitBeacon } from "./VisitBeacon";

beforeEach(() => {
  sessionStorage.clear();
  Object.defineProperty(navigator, "doNotTrack", { value: null, configurable: true });
  Object.defineProperty(navigator, "globalPrivacyControl", { value: undefined, configurable: true });
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(null, { status: 201 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("sends one landing_viewed per visit, with a page category and no URL", () => {
  window.history.replaceState(null, "", "/remote-jobs?utm_source=launch&utm_term=secret");
  render(<VisitBeacon />);
  cleanup();
  render(<VisitBeacon />); // a second page in the same visit
  expect(fetch).toHaveBeenCalledTimes(1);
  const body = JSON.parse(String((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body));
  expect(body).toEqual({ event_name: "landing_viewed", properties: { page: "jobs", referrer_type: "direct" } });
  expect(JSON.stringify(body)).not.toContain("secret");
  expect(sessionStorage.getItem("rap-attribution")).toContain("launch");
});

it("sends nothing under Global Privacy Control", () => {
  Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
  render(<VisitBeacon />);
  expect(fetch).not.toHaveBeenCalled();
});
