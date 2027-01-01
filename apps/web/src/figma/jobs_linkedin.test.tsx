import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1", role: "ENGINEER" } }) }));
vi.mock("@/lib/api", () => ({
  default: { post: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
const projects = [
  {
    id: "p1",
    title: "Design system audit",
    job_type: "contract",
    company_name: "Acme",
    timeline: "1 to 3 months",
    posted_at: "2026-12-01",
    description: "Review our tokens and components.",
    skills: ["Figma"],
  },
  { id: "p2", title: "API integration", job_type: "freelance", company_name: "Globex", posted_at: "2026-12-02" },
];
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    useApi: (path: string | null) => ({
      data: path === "/jobs" ? projects : path === "/saved-jobs" ? [] : undefined,
      loading: false,
      error: null,
      reload: vi.fn(),
    }),
  };
});
import { Work } from "./FreelanceFind";
import { activelyRecruiting } from "./rap_jobs";

describe("Work list and detail drawer", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.location.hash = "work";
  });
  it("opens either project on selection and returns focus on Escape", async () => {
    render(<Work />);
    expect(screen.getByText("2 projects")).toBeInTheDocument();
    const first = screen.getByRole("button", { name: "Design system audit" });
    await userEvent.click(first);
    const detail = screen.getByRole("dialog", { name: "Project" });
    expect(within(detail).getByRole("heading", { level: 2 })).toHaveTextContent("Design system audit");
    expect(within(detail).getByText(/1 to 3 months/)).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(first).toHaveFocus();
    const second = screen.getByRole("button", { name: "API integration" });
    await userEvent.click(second);
    expect(second).toHaveAttribute("aria-current", "true");
    expect(within(screen.getByRole("dialog")).getByRole("heading", { level: 2 })).toHaveTextContent("API integration");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("opens the proposal form in a modal from the detail pane", async () => {
    render(<Work />);
    const first = screen.getByRole("button", { name: "Design system audit" });
    await userEvent.click(first);
    const detail = screen.getByRole("dialog", { name: "Project" });
    await userEvent.click(within(detail).getByRole("button", { name: "Send a proposal" }));
    expect(screen.getByRole("dialog", { name: "Your proposal" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^(Hourly rate|Fixed price) \(/)).toBeInTheDocument();
  });
});

describe("activelyRecruiting", () => {
  const now = new Date("2026-12-12").getTime();
  it("marks recent, open, directly posted roles", () => {
    expect(activelyRecruiting({ id: "a", title: "x", posted_at: "2026-12-05" }, now)).toBe(true);
  });
  it("skips imported, expired or older roles", () => {
    expect(activelyRecruiting({ id: "a", title: "x", posted_at: "2026-12-05", source: "REMOTEOK" }, now)).toBe(false);
    expect(activelyRecruiting({ id: "a", title: "x", posted_at: "2026-12-05", expired_at: "2026-12-06" }, now)).toBe(
      false,
    );
    expect(activelyRecruiting({ id: "a", title: "x", posted_at: "2026-11-01" }, now)).toBe(false);
  });
});
