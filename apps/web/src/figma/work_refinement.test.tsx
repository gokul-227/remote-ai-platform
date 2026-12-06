import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1", role: "ENGINEER" } }) }));
vi.mock("@/lib/api", () => ({
  default: { post: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
const job = { id: "j1", title: "Contract design", job_type: "contract", company_name: "Acme", posted_at: "2026-11-23" };
const saved = { ...job, id: "older", title: "Older saved contract" };
const calls: { path: string | null; params?: Record<string, unknown> }[] = vi.hoisted(() => []);
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    useApi: (path: string | null, params?: Record<string, unknown>) => {
      calls.push({ path, params });
      const types = ([] as unknown[]).concat(params?.job_type ?? []);
      return {
        data:
          path === "/jobs" ? (types.includes("contract") ? [job] : []) : path === "/saved-jobs" ? [saved] : undefined,
        loading: false,
        error: null,
        reload: vi.fn(),
      };
    },
  };
});
import { Work, WorkTabs, AI_TAB } from "./rap_work";

describe("Work refinements", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.location.hash = "work";
  });
  it("shows saved contracts beyond the current search page", async () => {
    render(<Work />);
    await userEvent.click(screen.getByRole("tab", { name: "Saved (1)" }));
    expect(screen.getByRole("button", { name: "Older saved contract" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Contract design" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("tablist", { name: "Projects" })).getAllByRole("tab")).toHaveLength(4);
  });
  it("preserves the selected list tab when returning from AI matches", async () => {
    render(
      <WorkTabs
        items={["Best matches", "Most recent", "Saved", AI_TAB].map((key) => ({ key, label: key }))}
        v={AI_TAB}
      />,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Saved" }));
    expect(sessionStorage.getItem("rap-work-tab")).toBe("Saved");
    expect(window.location.hash).toBe("#work");
  });
});

describe("Work filters (same as Jobs, limited to contract and freelance)", () => {
  beforeEach(() => {
    calls.length = 0;
    window.location.hash = "work";
  });
  const lastJobs = () => [...calls].reverse().find((c) => c.path === "/jobs")?.params ?? {};
  it("always narrows the job type to contract and freelance work", () => {
    render(<Work />);
    expect(lastJobs().job_type).toEqual(["contract", "freelance"]);
  });
  it("searches by keyword and location together", async () => {
    render(<Work />);
    await userEvent.type(screen.getByLabelText("Search for projects"), "figma");
    await userEvent.type(screen.getByLabelText("Project location"), "Berlin");
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(lastJobs()).toMatchObject({ query: "figma", location: "Berlin", job_type: ["contract", "freelance"] });
  });
  it("offers the full filter panel", async () => {
    render(<Work />);
    await userEvent.click(screen.getByRole("button", { name: /all filters/i }));
    expect(screen.getByRole("region", { name: "Job filters" })).toBeInTheDocument();
    expect(screen.getByLabelText("Distance")).toBeInTheDocument();
    expect(screen.getByLabelText("Minimum yearly salary")).toBeInTheDocument();
  });
});
