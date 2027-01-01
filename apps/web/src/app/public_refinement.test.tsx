import { render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PublicFilterForm } from "./remote-jobs/PublicFilters";
import Help from "./help/page";
import { HELP_FAQ } from "@/figma/legal_content";
import { anchor } from "./PublicLegalPage";

const data = vi.hoisted(() => ({
  landingJobs: vi.fn(),
  landingStats: vi.fn(),
  employers: vi.fn(),
  company: vi.fn(),
  jobs: vi.fn(),
  person: vi.fn(),
  post: vi.fn(),
}));
vi.mock("@/lib/publicPages", async (original) => ({
  ...(await original<typeof import("@/lib/publicPages")>()),
  fetchCompany: data.company,
  fetchCompanyJobs: data.jobs,
  fetchPerson: data.person,
  fetchPost: data.post,
}));
vi.mock("@/lib/landing", async (original) => ({
  ...(await original<typeof import("@/lib/landing")>()),
  fetchLandingJobs: data.landingJobs,
  fetchLandingStats: data.landingStats,
  fetchEmployers: data.employers,
}));
vi.mock("./remote-jobs/JobList", async (original) => ({
  ...(await original<typeof import("./remote-jobs/JobList")>()),
  FeaturedJobs: () => null,
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => {},
}));
import EmployersIndex from "./remote-jobs/at/page";
import RemoteJobsIndex from "./remote-jobs/page";
import { LandingPage } from "./remote-jobs/Landing";
import { topicPlaceSpec, topicSpec } from "./remote-jobs/specs";
import { PublicFooter } from "./PublicChrome";
vi.mock("@/figma/ShareButtons", () => ({ ShareButtons: () => <span>Share</span> }));
import Company, { generateMetadata as companyMetadata } from "./companies/[id]/page";
import Person, { generateMetadata as personMetadata } from "./people/[id]/page";
import Post, { generateMetadata as postMetadata } from "./posts/[id]/page";

beforeEach(() => {
  data.landingJobs.mockResolvedValue({
    jobs: [{ id: "job", title: "Engineer", company_name: "Acme", is_remote: true }],
    total: 110,
  });
  data.landingStats.mockResolvedValue(null);
  data.company.mockResolvedValue({ id: "company", name: "Acme", description: "Full public company description" });
  data.jobs.mockResolvedValue([
    { id: "job", title: "Engineer", is_remote: true },
    { id: "old", title: "Expired", expired_at: "2026-01-01" },
  ]);
  data.person.mockResolvedValue({
    id: "person",
    full_name: "Professional",
    bio: "Full public biography",
    skills: ["TypeScript"],
  });
  data.post.mockResolvedValue({
    id: "post",
    content: "Full public post content",
    author: { name: "Professional", profile_id: "person" },
    created_at: "2026-11-24T10:00:00Z",
    like_count: 2,
    comment_count: 1,
  });
});

describe("public filter form", () => {
  it("preserves URL criteria and repeated values when submitting another filter", () => {
    render(
      <PublicFilterForm
        value={{
          query: "backend",
          workplace: ["remote", "hybrid"],
          skills: ["Go", "SQL"],
          min_salary: "60000",
          salary_currency: "EUR",
          salary_period: "year",
        }}
      />,
    );
    const form = screen.getByRole("search", { name: "Filter remote jobs" }) as HTMLFormElement;
    const values = new FormData(form);
    expect(form).toHaveAttribute("method", "get");
    expect(form).toHaveAttribute("action", "/remote-jobs");
    expect(values.get("q")).toBe("backend");
    expect(values.getAll("workplace").sort()).toEqual(["hybrid", "remote"]);
    expect(values.getAll("skills")).toEqual(["Go", "SQL"]);
    expect(values.get("min_salary")).toBe("60000");
    expect(values.get("salary_currency")).toBe("EUR");
  });

  it("removes just one active value and keeps the public keyword URL", () => {
    render(<PublicFilterForm value={{ query: "backend", workplace: ["remote", "hybrid"], skills: ["Go"] }} />);
    const link = screen.getByRole("link", { name: "Remove Go filter" });
    const query = new URL(link.getAttribute("href")!, "https://example.com").searchParams;
    expect(query.get("q")).toBe("backend");
    expect(query.has("query")).toBe(false);
    expect(query.getAll("workplace")).toEqual(["remote", "hybrid"]);
    expect(query.has("skills")).toBe(false);
  });

  it("refreshes uncontrolled inputs when a filter navigation changes the URL", () => {
    const { rerender } = render(<PublicFilterForm value={{ query: "backend", workplace: ["remote"] }} />);
    rerender(<PublicFilterForm value={{ query: "design", workplace: ["hybrid"] }} />);
    expect(screen.getByLabelText("Keywords")).toHaveValue("design");
    expect(screen.getByLabelText("Workplace")).toHaveValue("hybrid");
  });

  it("keeps unfamiliar filter values selected and lets visitors clear sort alone", () => {
    const { rerender } = render(<PublicFilterForm value={{ region: ["custom-location"] }} />);
    expect(screen.getByLabelText("Location")).toHaveValue("custom-location");
    rerender(<PublicFilterForm value={{ sort: "salary" }} />);
    expect(screen.getByRole("link", { name: "Clear all" })).toHaveAttribute("href", "/remote-jobs");
  });
});

describe("public content and discovery", () => {
  it("links every help topic to its unchanged answer without JavaScript", () => {
    render(<Help />);
    const nav = screen.getByRole("navigation", { name: "Help topics" });
    for (const [heading, answer] of HELP_FAQ) {
      expect(within(nav).getByRole("link", { name: heading })).toHaveAttribute("href", `#${anchor(heading)}`);
      expect(document.getElementById(anchor(heading))).toHaveTextContent(answer);
    }
  });

  it("renders complete company content and live jobs, with a directory return link", async () => {
    render(await Company({ params: Promise.resolve({ id: "company" }) }));
    expect(screen.getByText("Full public company description")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Engineer" })).toHaveAttribute("href", "/jobs/job");
    expect(screen.queryByText("Expired")).toBeNull();
    expect(screen.getByRole("link", { name: "Browse more companies hiring" })).toHaveAttribute(
      "href",
      "/remote-jobs/at",
    );
  });

  it("keeps biographies and posts public and server rendered", async () => {
    const person = renderToStaticMarkup(await Person({ params: Promise.resolve({ id: "person" }) }));
    const post = renderToStaticMarkup(await Post({ params: Promise.resolve({ id: "post" }) }));
    expect(person).toContain("Full public biography");
    expect(person).toContain("TypeScript");
    expect(person).toContain('"@type":"ProfilePage"');
    expect(post).toContain("Full public post content");
    expect(post).toContain('href="/people/person"');
    expect(post).toContain('"@type":"SocialMediaPosting"');
    expect(post).toContain('dateTime="2026-11-24T10:00:00Z"');
  });

  it("keeps landing jobs, pagination URLs and JSON-LD in the server response", async () => {
    const html = renderToStaticMarkup(
      await LandingPage({ spec: topicSpec("python"), searchParams: Promise.resolve({ page: "2" }) }),
    );
    expect(html).toContain('href="/jobs/job"');
    expect(html).toContain('href="/remote-jobs/python"');
    expect(html).toContain('href="/remote-jobs/python?page=3"');
    expect(html).toContain('href="/remote-jobs"');
    expect(html).toContain('id="open-roles"');
    expect(html).toContain('"@type":"ItemList"');
    expect(html).toContain('"position":28');
  });

  it("links thin landing pages back up to the parent hub", async () => {
    data.landingJobs.mockResolvedValue({
      jobs: [{ id: "job", title: "Python Dev", company_name: "Acme", is_remote: true }],
      total: 2,
    });
    const html = renderToStaticMarkup(
      await LandingPage({ spec: topicPlaceSpec("python", "germany"), searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain("Fewer than 5");
    expect(html).toContain('href="/remote-jobs/python"');
    expect(html).toContain('href="/remote-jobs"');
  });

  it("links the salary hub from the footer", () => {
    const html = renderToStaticMarkup(<PublicFooter />);
    expect(html).toContain('href="/remote-salaries"');
  });

  it("preserves canonical public detail URLs", async () => {
    for (const [metadata, id, path] of [
      [companyMetadata, "company", "/companies/company"],
      [personMetadata, "person", "/people/person"],
      [postMetadata, "post", "/posts/post"],
    ] as const) {
      expect((await metadata({ params: Promise.resolve({ id }) })).alternates?.canonical).toBe(path);
    }
  });
});

it("keeps a landing page retryable even on page two when jobs are unavailable", async () => {
  data.landingJobs.mockResolvedValue({ jobs: [], total: 0, unavailable: true });
  const html = renderToStaticMarkup(
    await LandingPage({ spec: topicSpec("python"), searchParams: Promise.resolve({ page: "2" }) }),
  );
  expect(html).toContain('href="/remote-jobs/python?page=2"');
  expect(html).toContain("Try again");
  expect(html).not.toContain("0 open roles");
  expect(html).toContain("BreadcrumbList");
});

it("keeps legacy search terms in the request and retry link", async () => {
  data.employers.mockResolvedValue([]);
  data.landingJobs.mockResolvedValue({ jobs: [], total: 0, unavailable: true });
  const html = renderToStaticMarkup(
    await RemoteJobsIndex({ searchParams: Promise.resolve({ query: "frontend", page: "2" }) }),
  );
  expect(data.landingJobs).toHaveBeenCalledWith({ query: "frontend" }, 2);
  expect(html).toContain('href="/remote-jobs?q=frontend&amp;page=2"');
  expect(html).not.toContain("0 remote jobs matching");
});

it("gives an escape from an empty employer directory", async () => {
  data.employers.mockResolvedValue([]);
  const html = renderToStaticMarkup(await EmployersIndex());
  expect(html).toContain("No company listings are available");
  expect(html).toContain('href="/remote-jobs"');
  expect(html).not.toContain("0 employers");
});

it("keeps profile and company titles within the search-result length", async () => {
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  expect((await personMetadata(params("person"))).title).toBe("Professional | Remote AI Platform");
  data.person.mockResolvedValue({
    id: "person",
    full_name: "Ada Lovelace",
    headline: "Principal machine learning engineer building evaluation tooling for large language models",
  });
  const person = String((await personMetadata(params("person"))).title);
  expect(person.length).toBeLessThanOrEqual(65);
  expect(person.startsWith("Ada Lovelace – Principal machine learning")).toBe(true);
  expect((await companyMetadata(params("company"))).title).toBe("Acme – jobs and company page | Remote AI Platform");
  data.company.mockResolvedValue({ id: "company", name: "International Business Consulting and Software Solutions" });
  const company = String((await companyMetadata(params("company"))).title);
  expect(company.length).toBeLessThanOrEqual(65);
  expect(company.startsWith("International Business Consulting")).toBe(true);
});

it("bounds the job hub HTML at the public count cap", async () => {
  data.employers.mockResolvedValue(Array.from({ length: 500 }, (_, i) =>
    ({ name: `Example company ${i}`, slug: `example-${i}`, count: 10 })));
  data.landingJobs.mockResolvedValue({
    total: 10000,
    jobs: Array.from({ length: 27 }, (_, i) => ({
      id: `job-${i}`, title: "Senior software developer", company_name: "Example", location: "Berlin",
    })),
  });
  const html = renderToStaticMarkup(await RemoteJobsIndex({ searchParams: Promise.resolve({}) }));
  expect(new TextEncoder().encode(html).length).toBeLessThan(300000);
  expect(html).toContain('href="/remote-jobs?page=2"');
  expect(html).not.toContain('href="/remote-jobs?page=100"');
});

it("keeps all-jobs ordering when paging through a topic", async () => {
  const html = renderToStaticMarkup(await LandingPage({
    spec: topicSpec("python"), searchParams: Promise.resolve({ sort: "all", page: "2" }),
  }));
  expect(data.landingJobs).toHaveBeenCalledWith({ query: "python" }, 2, "all");
  expect(html).toContain('href="/remote-jobs/python?page=3&amp;sort=all"');
  expect(html).toContain("Remote first");
});
