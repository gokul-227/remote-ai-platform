import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// #codash analytics card (loading, error + retry, data) and #postjob server errors.

type Res = { data?: unknown; loading?: boolean; error?: unknown };
const h = vi.hoisted(() => ({
  res: {} as Record<string, Res>,
  reload: vi.fn(),
  post: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "me", email: "me@example.com", full_name: "Me Member", role: "COMPANY" } }),
}));
vi.mock("@/lib/api", () => ({
  default: {
    get: vi.fn(async () => ({ data: {} })),
    post: (path: string, body?: unknown) => h.post(path, body),
    put: vi.fn(async () => ({ data: {} })),
    patch: vi.fn(async () => ({ data: {} })),
    delete: vi.fn(async () => ({ data: {} })),
  },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, fallback: string) =>
    e?.response?.data?.detail || fallback,
}));
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    goRoute: vi.fn(),
    useApi: (path: string | null) => {
      const r = (path && h.res[path]) || {};
      return {
        data: r.data,
        total: undefined,
        capped: false,
        error: r.error,
        loading: !!path && !!r.loading,
        reload: h.reload,
      };
    },
  };
});

import { MyAnalyticsCard } from "./Analytics";
import { PostJob } from "./rap_home";

const w = (n: number) => ({ last_7_days: n, last_30_days: n, last_90_days: n });

beforeEach(() => {
  sessionStorage.clear();
  h.res = {};
  h.reload.mockReset();
  h.post.mockReset();
});

describe("#codash analytics card", () => {
  it("shows a loading state", () => {
    h.res["/analytics/me"] = { loading: true };
    render(<MyAnalyticsCard focus="jobs" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your analytics");
  });

  it("shows an error with retry", () => {
    h.res["/analytics/me"] = { error: { response: { status: 500 } } };
    render(<MyAnalyticsCard focus="jobs" />);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn’t load your analytics.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.reload).toHaveBeenCalled();
  });

  it("stays hidden when analytics are not available (404)", () => {
    h.res["/analytics/me"] = { error: { response: { status: 404 } } };
    const { container } = render(<MyAnalyticsCard focus="jobs" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists job postings", () => {
    h.res["/analytics/me"] = {
      data: {
        profile_views: w(1),
        post_views: w(2),
        jobs: [{ job_id: "j1", title: "Data engineer", views_30_days: 42, applicants: 3 }],
        top_posts: [],
      },
    };
    render(<MyAnalyticsCard focus="jobs" />);
    expect(screen.getByText("Data engineer")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
  });
});

describe("#postjob", () => {
  it("shows the server's error when publishing fails", async () => {
    h.res["/companies/me"] = { data: { name: "Acme" } };
    h.post.mockRejectedValue({ response: { status: 403, data: { detail: "Your organisation can't post jobs yet." } } });
    render(<PostJob />);
    fireEvent.change(document.getElementById("pj-job-title")!, { target: { value: "Data engineer" } });
    fireEvent.change(document.getElementById("pj-description")!, { target: { value: "Build pipelines." } });
    fireEvent.click(screen.getByRole("button", { name: /Publish job/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Your organisation can't post jobs yet."));
    expect(h.post).toHaveBeenCalledWith("/jobs", expect.objectContaining({ title: "Data engineer" }));
  });

  it("falls back to a generic message", async () => {
    h.res["/companies/me"] = { data: { name: "Acme" } };
    h.post.mockRejectedValue(new Error("network"));
    render(<PostJob />);
    fireEvent.change(document.getElementById("pj-job-title")!, { target: { value: "Data engineer" } });
    fireEvent.change(document.getElementById("pj-description")!, { target: { value: "Build pipelines." } });
    fireEvent.click(screen.getByRole("button", { name: /Publish job/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("We couldn't publish this job."));
  });
});
it("previews the published level and sends the screening questions", async () => {
  h.res["/companies/me"] = { data: { name: "Acme" } };
  h.post.mockResolvedValue({ data: { id: "j9" } });
  render(<PostJob />);
  fireEvent.change(screen.getByLabelText("Seniority"), { target: { value: "Principal" } });
  expect(screen.getByText("Lead")).toBeInTheDocument();
  fireEvent.change(document.getElementById("pj-job-title")!, { target: { value: "Data engineer" } });
  fireEvent.change(document.getElementById("pj-description")!, { target: { value: "Build pipelines." } });
  // Typed but not added: still part of the job.
  fireEvent.change(screen.getByLabelText("Add a required skill"), { target: { value: "Python" } });
  fireEvent.click(screen.getByRole("button", { name: "Add a question" }));
  fireEvent.change(screen.getByLabelText("Screening question 1"), { target: { value: "When can you start?" } });
  fireEvent.click(screen.getByRole("button", { name: /Publish job/ }));
  expect(await screen.findByRole("button", { name: "See who matches" })).toBeInTheDocument();
  expect(h.post).toHaveBeenCalledWith(
    "/jobs",
    expect.objectContaining({
      skills: ["Python"],
      screening_questions: [{ id: "q1", question: "When can you start?", required: true }],
    }),
  );
});

it("keeps what was typed when the page is left and opened again, until it is published", async () => {
  h.res["/companies/me"] = { data: { name: "Acme" } };
  h.post.mockResolvedValue({ data: { id: "j9", risk_status: "HELD" } });
  const first = render(<PostJob />);
  fireEvent.change(document.getElementById("pj-job-title")!, { target: { value: "Data engineer" } });
  fireEvent.change(document.getElementById("pj-description")!, { target: { value: "Build pipelines." } });
  first.unmount();
  const second = render(<PostJob />);
  expect(document.getElementById("pj-job-title")).toHaveValue("Data engineer");
  fireEvent.click(screen.getByRole("button", { name: /Publish job/ }));
  expect(await screen.findByRole("heading", { name: "Job sent for a short check" })).toBeInTheDocument();
  second.unmount();
  render(<PostJob />);
  expect(document.getElementById("pj-job-title")).toHaveValue("");
});

it("posts without a separate organisation form: names the poster, then publishes (flows.md #4)", async () => {
  h.res["/companies/me"] = { error: { response: { status: 404 } } };
  h.post.mockResolvedValue({ data: {} });
  render(<PostJob />);
  expect(screen.queryByTestId("org-setup")).toBeNull();
  fireEvent.change(screen.getByLabelText("Posted by"), { target: { value: "Sam Rivera" } });
  fireEvent.change(document.getElementById("pj-job-title")!, { target: { value: "Shop assistant" } });
  fireEvent.change(document.getElementById("pj-description")!, { target: { value: "Help customers in store." } });
  fireEvent.click(screen.getByRole("radio", { name: "On-site" }));
  fireEvent.click(screen.getByRole("button", { name: /Publish job/ }));
  expect(screen.getByRole("alert")).toHaveTextContent("Add where the job is");
  fireEvent.change(screen.getByLabelText("Job location"), { target: { value: "Lisbon, Portugal" } });
  fireEvent.change(screen.getByLabelText("Pay (optional)"), { target: { value: "32000" } });
  fireEvent.change(screen.getByLabelText("Pay period"), { target: { value: "year" } });
  fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "EUR" } });
  expect(screen.getAllByText(/Lisbon, Portugal/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: /Publish job/ }));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Job published" })).toBeInTheDocument());
  expect(h.post.mock.calls.map((c) => c[0])).toEqual(["/companies/me", "/jobs"]);
  expect(h.post).toHaveBeenCalledWith("/companies/me", { name: "Sam Rivera" });
  expect(h.post).toHaveBeenCalledWith(
    "/jobs",
    expect.objectContaining({
      is_remote: false,
      workplace_type: "onsite",
      location: "Lisbon, Portugal",
      salary_min: 32000,
      salary_period: "year",
      currency: "EUR",
    }),
  );
  expect(screen.queryByText(/Ultra/)).toBeNull();
});

it("stops on an empty form, says what is missing and leads to it (flows.md #5)", async () => {
  h.res["/companies/me"] = { data: { name: "Acme" } };
  render(<PostJob />);
  expect(screen.getByText(/Still needed/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "description of the job" }));
  expect(document.activeElement?.id).toBe("pj-description");
  fireEvent.click(screen.getByRole("button", { name: /Publish job/ }));
  expect(screen.getByRole("alert")).toHaveTextContent("Add a job title.");
  expect(document.activeElement?.id).toBe("pj-job-title");
  expect(h.post).not.toHaveBeenCalled();
});

it("keeps a remote job remote and says from where", async () => {
  h.res["/companies/me"] = { data: { name: "Acme" } };
  h.post.mockResolvedValue({ data: {} });
  render(<PostJob />);
  fireEvent.change(document.getElementById("pj-job-title")!, { target: { value: "Data engineer" } });
  fireEvent.change(document.getElementById("pj-description")!, { target: { value: "Build pipelines." } });
  fireEvent.change(screen.getByLabelText("Where people can work from (optional)"), { target: { value: "Europe" } });
  fireEvent.click(screen.getByRole("button", { name: /Publish job/ }));
  await waitFor(() =>
    expect(h.post).toHaveBeenCalledWith(
      "/jobs",
      expect.objectContaining({ is_remote: true, workplace_type: "remote", location: "Remote, Europe" }),
    ),
  );
});

describe("#postjob heading (F090)", () => {
  it.each([
    ["loading", { loading: true }],
    ["error", { error: { response: { status: 500 } } }],
    ["no organization", { error: { response: { status: 404 } } }],
    ["form", { data: { name: "Acme" } }],
  ])("has exactly one h1 while %s", (_state, res) => {
    h.res["/companies/me"] = res as Res;
    render(<PostJob />);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("Post a job");
  });
});
