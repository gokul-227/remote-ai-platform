import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1", role: "ENGINEER" } }) }));
vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(async () => ({ data: [] })), post: vi.fn(), patch: vi.fn() },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
const state = vi.hoisted(() => ({ fail: "" as string, reload: () => {} }));
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    useApi: (path: string | null) => ({
      data: path && path === state.fail ? undefined : path?.startsWith("/projects/reputation") ? { reviews: [] } : [],
      loading: false,
      error: path && path === state.fail ? new Error("x") : null,
      reload: state.reload,
    }),
  };
});
import { TaskMarketplace, Contracts } from "./rap_work";
import { SectionTabs } from "./rap_workkit";

describe("Work: own headings per nav entry (ISS-05)", () => {
  it.each([
    [undefined, "Proposals & offers"],
    ["submissions", "Deliverables"],
    ["reviews", "Reviews & ratings"],
  ])("initial=%s shows %s", (initial, title) => {
    state.fail = "";
    render(<TaskMarketplace initial={initial} />);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: "Engagements" })).toBeInTheDocument();
  });
  it("switching tab updates the heading", async () => {
    state.fail = "";
    render(<TaskMarketplace />);
    await userEvent.click(screen.getByRole("tab", { name: "Deliverables" }));
    expect(screen.getByRole("heading", { level: 1, name: "Deliverables" })).toBeInTheDocument();
  });
  it("shows an error with retry instead of an empty state", async () => {
    state.fail = "/projects/my-offers";
    state.reload = vi.fn();
    render(<TaskMarketplace />);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load your offers.");
    expect(screen.queryByText("Ready for your next opportunity")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.reload).toHaveBeenCalled();
  });
});

describe("Contracts", () => {
  it("shows an error state with retry when contracts fail", () => {
    state.fail = "/contracts/me";
    render(<Contracts />);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load your contracts.");
  });
});

describe("SectionTabs", () => {
  it("moves selection with arrow keys", async () => {
    const set = vi.fn();
    render(
      <SectionTabs
        label="T"
        v="a"
        set={set}
        items={[
          ["a", "A"],
          ["b", "B"],
        ]}
      />,
    );
    screen.getByRole("tab", { name: "A" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(set).toHaveBeenCalledWith("b");
    await userEvent.keyboard("{End}");
    expect(set).toHaveBeenLastCalledWith("b");
  });
});
