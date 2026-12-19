import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GitHub } from "./GitHub";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null }) }));

const ada = { login: "ada", avatar_url: "https://img.example/a" };
const at = "2026-12-01T00:00:00Z";
const answers: Record<string, unknown> = {
  "repos/octo/app": {
    full_name: "octo/app",
    name: "app",
    owner: { login: "octo", avatar_url: "https://img.example/o" },
    html_url: "https://github.com/octo/app",
    default_branch: "main",
    stargazers_count: 1,
    forks_count: 1,
    watchers_count: 1,
  },
  "repos/octo/app/pulls/7": {
    number: 7,
    title: "Round up",
    state: "open",
    user: ada,
    created_at: at,
    comments: 0,
    labels: [],
    body: "Why",
    html_url: "https://github.com/octo/app/pull/7",
    merged_at: null,
    head: { ref: "x", label: "ada:x" },
    base: { ref: "main" },
    commits: 1,
    changed_files: 1,
    additions: 1,
    deletions: 0,
  },
  "repos/octo/app/pulls/7/reviews": [
    {
      id: 1,
      user: { login: "bo", avatar_url: "https://img.example/b" },
      body: "",
      state: "CHANGES_REQUESTED",
      submitted_at: at,
    },
    {
      id: 2,
      user: { login: "bo", avatar_url: "https://img.example/b" },
      body: "Good now",
      state: "APPROVED",
      submitted_at: "2026-12-02T00:00:00Z",
    },
  ],
  "repos/octo/app/pulls/7/commits": [
    { sha: "abcdef1234", author: ada, commit: { message: "Round up\n\nmore", author: { name: "Ada", date: at } } },
  ],
  "repos/octo/app/pulls/7/files": [
    { filename: "a.ts", status: "modified", additions: 1, deletions: 0, patch: "@@ -1 +1,2 @@\n a\n+b" },
  ],
  "repos/octo/app/pulls/7/comments": [
    { id: 9, path: "a.ts", line: 2, side: "RIGHT", body: "Why b?", user: { login: "bo" }, created_at: at },
    { id: 10, path: "a.ts", line: null, side: "RIGHT", body: "Outdated", user: { login: "bo" }, created_at: at },
  ],
};
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = new URL(url).pathname.slice(1);
      return new Response(JSON.stringify(answers[path] ?? []), { status: path in answers ? 200 : 404 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

it("shows reviews in the conversation and each reviewer's latest decision", async () => {
  window.location.hash = "#repos/octo/app/pull/7";
  render(<GitHub />);
  expect(await screen.findByText("Approved")).toBeInTheDocument();
  expect(screen.queryByText("Changes requested")).not.toBeInTheDocument();
  expect(screen.getByText(/requested changes/)).toBeInTheDocument();
  expect(screen.getByText("Good now")).toBeInTheDocument();
});

it("lists the commits of a pull request", async () => {
  window.location.hash = "#repos/octo/app/pull/7/commits";
  render(<GitHub />);
  expect(await screen.findByText("abcdef1")).toBeInTheDocument();
  const tabs = screen.getByRole("navigation", { name: "Pull request" });
  expect(within(tabs).getByRole("button", { name: /Commits/ })).toHaveAttribute("aria-current", "page");
});

it("puts GitHub's comments on their lines and sends approvals to GitHub", async () => {
  window.location.hash = "#repos/octo/app/pull/7/files";
  render(<GitHub />);
  expect(await screen.findByText("Why b?")).toBeInTheDocument();
  expect(screen.getByText(/on GitHub/, { selector: ".rap-gh-meta" })).toBeInTheDocument();
  expect(screen.queryByText("Outdated")).not.toBeInTheDocument();
  screen.getByRole("button", { name: "Finish your review" }).click();
  expect(await screen.findByRole("link", { name: "Approve or request changes on GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/octo/app/pull/7/files",
  );
});
