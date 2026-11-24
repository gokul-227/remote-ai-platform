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
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    useApi: (path: string | null, params?: { job_type?: string }) => ({
      data:
        path === "/jobs"
          ? params?.job_type === "contract"
            ? [job]
            : []
          : path === "/saved-jobs"
            ? [saved]
            : undefined,
      loading: false,
      error: null,
      reload: vi.fn(),
    }),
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
