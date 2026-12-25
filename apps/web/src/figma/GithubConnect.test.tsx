import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// GitHub returns the browser with a one-time code; the signed-in member finishes the
// connection, so a code from someone else's authorise link is never attached to them.

const post = vi.fn(async (path: string, body?: unknown) => ({ data: { result: "connected", path, body } }));
vi.mock("@/lib/api", () => ({
  default: {
    get: vi.fn(async () => ({
      data: { configured: true, connected: false, login: null, private_access: false },
      headers: {},
    })),
    post: (path: string, body?: unknown) => post(path, body),
  },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@example.com" } }) }));

import { GithubConnect } from "./rap_collab";

describe("GitHub connection", () => {
  afterEach(() => {
    window.location.hash = "";
    post.mockClear();
  });

  it("exchanges the returned code as the signed-in member, once", async () => {
    window.location.hash = "#settings?github=confirm&code=abc123&state=st4te";
    render(<GithubConnect />);
    expect(await screen.findByText("GitHub connected.")).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/github/complete", { code: "abc123", state: "st4te" });
    await waitFor(() => expect(window.location.hash).toBe("#settings?github=connected"));
  });

  it("reports a missing code without calling the API", async () => {
    window.location.hash = "#settings?github=confirm";
    render(<GithubConnect />);
    expect(await screen.findByText(/didn’t finish \(failed\)/)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });
});
