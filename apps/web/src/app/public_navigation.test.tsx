import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SiteNav } from "./PublicChrome";
import { placeOf } from "./PublicTabs";
import { fetchFilteredJobs, filterHref } from "./remote-jobs/PublicFilters";
import { PublicLegalPage } from "./PublicLegalPage";

vi.mock("./PubAuth", () => ({ PubAuth: () => null }));

it("offers the same five places as the app on every public page", () => {
  render(<SiteNav />);
  const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
  expect(nav.getByRole("link", { name: "People" })).toHaveAttribute("href", "/people");
  expect(nav.getAllByRole("listitem").map((x) => x.textContent)).toEqual(["Home", "People", "Jobs", "Freelance", "Workplace"]);
  expect(nav.getByRole("link", { name: "Jobs" })).toHaveAttribute("href", "/remote-jobs");
  expect(["/", "/remote-salaries/frontend", "/remote-jobs/freelance", "/people", "/help"].map(placeOf)).toEqual(["Home", "Jobs", "Freelance", "People", ""]);
  // The top bar's search pill is a plain form to the crawlable job list (works without JavaScript).
  const search = nav.getByRole("search", { name: "Search jobs" });
  expect(search).toHaveAttribute("action", "/remote-jobs");
  expect(within(search).getByRole("searchbox", { name: "Search jobs" })).toHaveAttribute("name", "q");
});

it("links legal topics to their headings", () => {
  render(
    <PublicLegalPage
      title="Help"
      sections={["Account settings", "Access", "Reports"].map((h) => ({ h, body: ["Details"] }))}
    />,
  );
  const href = within(screen.getByRole("navigation", { name: "On this page" }))
    .getByRole("link", { name: "Account settings" })
    .getAttribute("href");
  expect(href).toBe("#account-settings");
  expect(document.querySelector(href!)).toHaveTextContent("Account settings");
});

it("preserves repeated filters and offsets the server request on page two", async () => {
  const criteria = { query: "design & UX", workplace: ["remote", "hybrid"] };
  const link = new URL(filterHref(criteria, 2), "https://example.test");
  expect(link.searchParams.get("q")).toBe(criteria.query);
  expect(link.searchParams.getAll("workplace")).toEqual(criteria.workplace);
  expect(link.searchParams.get("page")).toBe("2");
  const fetcher = vi.fn<(url: string) => Promise<Response>>(
    async () => new Response("[]", { headers: { "x-total-count": "102" } }),
  );
  vi.stubGlobal("fetch", fetcher);
  try {
    expect((await fetchFilteredJobs(criteria, 50, 50)).total).toBe(102);
    const params = new URL(fetcher.mock.calls[0][0], "https://example.test").searchParams;
    expect(params.get("skip")).toBe("50");
    expect(params.get("query")).toBe(criteria.query);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("distinguishes an empty filter result from an outage", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response("[]"))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockRejectedValueOnce(Error("offline"));
  vi.stubGlobal("fetch", fetcher);
  try {
    expect((await fetchFilteredJobs({})).unavailable).toBeUndefined();
    expect((await fetchFilteredJobs({})).unavailable).toBe(true);
    expect((await fetchFilteredJobs({})).unavailable).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});
