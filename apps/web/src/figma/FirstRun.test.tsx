import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { FirstRun } from "./FirstRun";

vi.mock("./live", () => ({ useApi: () => ({ data: [] }), goRoute: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { post: vi.fn() }, extractErrorMessage: (_e: unknown, m: string) => m }));
beforeEach(() => localStorage.clear());

it("says what the place is, asks what brings you here and keeps the screen below", () => {
  render(<FirstRun><p>Social posts</p></FirstRun>);
  const title = screen.getByRole("heading", { name: "Remote work, all in one place" });
  expect(screen.getByRole("group", { name: "What brings you here?" })).toBeTruthy();
  expect(title.compareDocumentPosition(screen.getByText("Social posts")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("gives one next step for each answer and remembers the answer", () => {
  const { unmount } = render(<FirstRun><p /></FirstRun>);
  fireEvent.click(screen.getByRole("button", { name: "Find work" }));
  expect(screen.getByRole("link", { name: /Upload your resume/ }).getAttribute("href")).toBe("#onboarding/resume");
  for (const label of ["Create a job alert", "Job tracker", "Browse jobs"]) expect(screen.getByRole("link", { name: label })).toBeTruthy();
  unmount();
  render(<FirstRun><p /></FirstRun>);
  expect(screen.getByRole("button", { name: "Find work" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "With my team" }));
  expect(screen.getByRole("textbox", { name: "Board name" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Meet people" }));
  expect(screen.getByRole("link", { name: /Send a message/ }).getAttribute("href")).toBe("#messenger/new");
});

it("can be hidden for good", () => {
  render(<FirstRun><p /></FirstRun>);
  fireEvent.click(screen.getByRole("button", { name: "Hide welcome" }));
  expect(screen.queryByRole("heading", { name: "Remote work, all in one place" })).toBeNull();
  expect(localStorage.getItem("rap-first-hidden")).toBe("1");
});
