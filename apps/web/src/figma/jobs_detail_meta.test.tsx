import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

// The detail line says when a job was posted once: "Posted 1 hour ago", never also "Posted recently".
const posted = new Date(Date.now() - 3600000).toISOString();
const jobs = [{ id: "d1", title: "DevOps Engineer", company_name: "Northwind", location: "Remote", posted_at: posted }];
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { role: "ENGINEER" } }) }));
vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(async () => ({ data: [] })), post: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    useApi: (path: string | null, params?: Record<string, unknown>) => ({
      data: path === "/jobs" && !params?.in_network ? jobs : path === "/saved-jobs" || path === "/applications/me" ? [] : undefined,
      total: path === "/jobs" ? 1 : undefined,
      loading: false,
      error: null,
      reload: vi.fn(),
    }),
  };
});
import { Jobs } from "./rap_jobs";

it("does not repeat the posting time in the job detail line", () => {
  window.history.replaceState(null, "", "#jobs");
  render(<Jobs />);
  const meta = document.querySelector(".rap-job-detail-meta");
  expect(meta?.textContent).toMatch(/Posted /);
  expect(meta?.textContent).not.toContain("Posted recently");
  expect(screen.getAllByText("DevOps Engineer").length).toBeGreaterThan(0);
});
