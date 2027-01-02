import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
const get = vi.fn();
vi.mock("@/lib/api", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), delete: vi.fn() },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada Lovelace" } }) }));
import { Applications } from "./rap_home";

const app = (id: string, status: string) => ({
  application: { id, status, cover_note: "" },
  job: { id: `j${id}`, title: `Role ${id}`, company_name: "Acme" },
});

describe("job tracker", () => {
  it("shows saved jobs and each application stage behind counted pills", async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/applications/me"
            ? [app("1", "INVITED"), app("2", "SUBMITTED"), app("3", "SHORTLISTED"), app("4", "REJECTED")]
            : [{ id: "s1", title: "Saved role", company_name: "Beta" }],
        headers: {},
      }),
    );
    render(<Applications />);
    // Pending invitations come first so the next step is visible.
    expect(await screen.findByText("Role 1")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "In progress 1" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Interview 1" }));
    expect(screen.getByText("Role 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Archived 1" }));
    expect(screen.getByText("Role 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Saved 1" }));
    expect(await screen.findByText("Saved role")).toBeInTheDocument();
  });
});

it("shows opened applications without offering platform withdrawal", async () => {
  get.mockImplementation((path: string) => Promise.resolve({ headers: {}, data: path === "/applications/external"
    ? [{ id: "external", title: "Writer", company: "Test", status: "OPENED" }] : [] }));
  render(<Applications />);
  expect(await screen.findByText("Opened application")).toBeInTheDocument();
  expect(screen.queryByText("Withdraw")).toBeNull();
});

it("offers a job application's cover note for editing, not a freelance proposal (flows.md #8)", async () => {
  get.mockImplementation((path: string) =>
    Promise.resolve({ headers: {}, data: path === "/applications/me" ? [app("2", "SUBMITTED")] : [] }),
  );
  render(<Applications />);
  expect(await screen.findByRole("button", { name: "Edit cover note" })).toBeInTheDocument();
  expect(screen.queryByText(/proposal/i)).toBeNull();
});

it("shows a scheduled interview without losing the submitted note controls", async () => {
  get.mockImplementation((path: string) => Promise.resolve({
    headers: {},
    data: path === "/applications/me" ? [{
      ...app("1", "SUBMITTED"), next_interview_at: "2030-01-01T10:00:00Z",
    }] : [],
  }));
  render(<Applications />);
  expect(await screen.findByText("Role 1")).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Interview 1" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("Edit cover note")).toBeInTheDocument();
});

it("opens on an offer with a way to reply and to turn it down", async () => {
  get.mockImplementation((path: string) => Promise.resolve({
    headers: {},
    data: path === "/applications/me" ? [app("1", "SUBMITTED"), app("5", "ACCEPTED")] : [],
  }));
  render(<Applications />);
  expect(await screen.findByText("Role 5")).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Offer 1" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("button", { name: "Message Acme" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Turn down offer" }));
  expect(await screen.findByText(/This can’t be undone/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Keep offer" })).toBeInTheDocument();
});
