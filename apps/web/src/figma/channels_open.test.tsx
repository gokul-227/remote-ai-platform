import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Channels opens the most recently active channel on desktop; phones keep the list first.

const get = vi.fn(async (path: string) => ({ data: path === "/channels" ? rows : [], headers: {} }));
vi.mock("@/lib/api", () => ({
  default: {
    get: (path: string) => get(path),
    post: vi.fn(async () => ({ data: {} })),
    patch: vi.fn(async () => ({ data: {} })),
    put: vi.fn(async () => ({ data: {} })),
    delete: vi.fn(async () => ({ data: {} })),
  },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", email: "me@example.com" } }) }));

import { Channels, latestChannel } from "./rap_collab";

const rows = [
  {
    id: "c1",
    kind: "GROUP",
    name: "alpha",
    topic: null,
    owner_id: "me",
    muted: false,
    notify_level: "ALL",
    unread: 0,
    last_activity_at: "2026-12-01T10:00:00Z",
  },
  {
    id: "c2",
    kind: "GROUP",
    name: "beta",
    topic: null,
    owner_id: "me",
    muted: false,
    notify_level: "ALL",
    unread: 0,
    last_activity_at: "2026-12-10T10:00:00Z",
  },
  {
    id: "c3",
    kind: "GROUP",
    name: "gamma",
    topic: null,
    owner_id: "me",
    muted: false,
    notify_level: "ALL",
    unread: 0,
    last_activity_at: null,
  },
];

function media(desktop: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: desktop && q.includes("min-width"),
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("latestChannel", () => {
  it("picks the newest activity and ignores missing dates", () => {
    expect(latestChannel(rows)?.id).toBe("c2");
    expect(latestChannel([])).toBeNull();
  });
});

describe("Channels", () => {
  it("opens the most recently active channel on desktop", async () => {
    media(true);
    render(<Channels />);
    await waitFor(() => expect(screen.getByRole("button", { name: /beta/, pressed: true })).toBeInTheDocument());
  });

  it("keeps the list first on a phone", async () => {
    media(false);
    render(<Channels />);
    await screen.findByText("No channel selected");
    expect(screen.queryByRole("button", { pressed: true })).toBeNull();
  });
});
