import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
import { HiringAnalytics, type HiringAnalyticsData } from "./HiringAnalytics";

const totals = { applications: 6, active: 3, hired: 1, rejected: 1, closed: 1 };
const data: HiringAnalyticsData = {
  days: 90,
  totals,
  funnel: [
    { key: "applied", label: "Applied", current: 2, reached: 6 },
    { key: "screen", label: "Screening", current: 1, reached: 3 },
    { key: "hired", label: "Hired", current: 1, reached: 1 },
  ],
  time_to_stage: [
    { key: "screen", label: "Screening", median_days: 1.5, count: 3 },
    { key: "hired", label: "Hired", median_days: null, count: 0 },
  ],
  sources: [
    { key: "applied", label: "Applied directly", count: 5 },
    { key: "invited", label: "Invited by your team", count: 1 },
  ],
  jobs: [{ job_id: "j1", title: "Writer", is_active: false, totals, median_days_to_hire: 4 }],
  truncated: false,
};

beforeEach(() => {
  mocks.get.mockReset();
});

describe("Hiring analytics", () => {
  it("shows the funnel, times, sources and jobs, and changes the window", async () => {
    mocks.get.mockResolvedValue({ data });
    render(<HiringAnalytics />);
    expect(await screen.findByText("6 reached · 2 now")).toBeInTheDocument();
    expect(screen.getByText(/6 applications · 3 in progress · 1 hired/)).toBeInTheDocument();
    expect(screen.getByText("Screening: 1.5 days")).toBeInTheDocument();
    expect(screen.getByText("Hired: —")).toBeInTheDocument();
    expect(screen.getByText("Invited by your team: 1")).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: /Writer.*closed/ })).toBeInTheDocument();
    expect(screen.getByText("4 days")).toBeInTheDocument();
    expect(mocks.get).toHaveBeenLastCalledWith("/companies/me/hiring-analytics", { params: { days: 90 } });
    fireEvent.change(screen.getByLabelText(/Applications from the last/), { target: { value: "365" } });
    expect(mocks.get).toHaveBeenLastCalledWith("/companies/me/hiring-analytics", { params: { days: 365 } });
  });

  it("has an empty state and hides itself without an organisation", async () => {
    mocks.get.mockResolvedValue({ data: { ...data, totals: { ...totals, applications: 0 } } });
    const { unmount } = render(<HiringAnalytics />);
    expect(await screen.findByText("No applications in this period yet.")).toBeInTheDocument();
    unmount();
    mocks.get.mockRejectedValue({ response: { status: 404 } });
    const { container } = render(<HiringAnalytics />);
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("reports other errors", async () => {
    mocks.get.mockRejectedValue({ response: { status: 402, data: { detail: "Hiring needs a plan" } } });
    render(<HiringAnalytics />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Hiring needs a plan");
  });
});
