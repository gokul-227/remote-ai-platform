import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const get = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn() },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada Lovelace" } }) }));
import { Home } from "./rap_start";

describe("Home overview", () => {
  beforeEach(() => {
    get.mockReset();
    localStorage.clear();
  });
  it("greets a new member with a checklist, empty-state CTAs and every area", async () => {
    get.mockImplementation((path: string) =>
      path === "/engineers/me"
        ? Promise.reject({ response: { status: 404 } })
        : Promise.resolve({ data: [], headers: {} }),
    );
    render(<Home />);
    expect(screen.getByRole("heading", { name: "Welcome, Ada" })).toBeInTheDocument();
    const list = await screen.findByRole("list", { name: "Getting started" });
    expect(within(list).getByText("Create your professional profile")).toBeInTheDocument();
    expect(within(list).getByText("Ask the AI assistant")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create a project" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload a file" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Find people" }).length).toBeGreaterThan(0);
    for (const area of ["People", "Jobs", "Freelance", "Workplace", "Inbox", "Account"])
      expect(screen.getByRole("heading", { level: 3, name: area })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hiring overview" })).toBeInTheDocument();
  });
  it.each(["PENDING", "REJECTED", "ACCEPTED"])("counts only accepted connections in setup (%s)", async (status) => {
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data: path === "/connections" ? [{ status }] : path === "/engineers/me" ? null : [],
        headers: {},
      }),
    );
    render(<Home />);
    const list = await screen.findByRole("list", { name: "Getting started" });
    const button = within(list).getByRole("button", { name: /^Connect with someone/ });
    expect(button.classList.contains("line-through")).toBe(status === "ACCEPTED");
  });
  it("uses the Files sort contract and counts joined communities in setup progress", async () => {
    get.mockImplementation((path: string) =>
      path === "/engineers/me"
        ? Promise.reject({ response: { status: 404 } })
        : Promise.resolve({
            data: path === "/groups/me/joined" ? { groups: [{ id: "community", name: "Team" }] } : [],
            headers: {},
          }),
    );
    render(<Home />);
    const list = await screen.findByRole("list", { name: "Getting started" });
    const communityStep = within(list).getByRole("button", { name: /^Join a community\s*Completed$/ });
    expect(communityStep).toHaveClass("line-through");
    expect(within(communityStep).getByText("Completed")).toHaveClass("sr-only");
    expect(within(list).getByRole("button", { name: "Save a job you like" })).not.toHaveAccessibleName(/Completed/);
    expect(screen.getByRole("progressbar", { name: "Getting started progress" })).toHaveAttribute("value", "1");
    expect(get).toHaveBeenCalledWith(
      "/files",
      expect.objectContaining({ params: { view: "recent", sort: "updated" } }),
    );
  });
});
