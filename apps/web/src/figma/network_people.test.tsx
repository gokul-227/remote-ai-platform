import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const query = vi.fn();
const post = vi.fn();
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(), post: (...a: unknown[]) => post(...a), patch: vi.fn() },
  extractErrorMessage: (_e: unknown, f: string) => f,
}));
vi.mock("./live", async (original) => ({
  ...(await original<typeof import("./live")>()),
  useApi: (...args: unknown[]) => query(...args),
}));
import { buildSections, NetworkPeople } from "./NetworkPeople";

const prof = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id: `p-${id}`,
  user_id: id,
  full_name: name,
  created_at: "2026-01-01T00:00:00Z",
  ...extra,
});

beforeEach(() => {
  query.mockReset();
  post.mockReset();
  post.mockResolvedValue({ data: {} });
});

it("never shows the viewer, connected or unnamed people, and dedupes across sections", () => {
  const s = buildSections({
    me: "me",
    myProfileId: "p-mine",
    exclude: new Set(["friend"]),
    mySkills: ["Python"],
    suggestions: [
      { id: "me", full_name: "Me Myself" },
      { id: "a", full_name: "Ada Lovelace", reasons: ["2 mutual groups"] },
      { id: "friend", full_name: "Old Friend" },
    ],
    field: [prof("a", "Ada Lovelace"), prof("b", "Bo Field", { skills: ["python"] }), prof("x", "")],
    openToWork: [{ ...prof("alias", "Me Again"), id: "p-mine" }, prof("c", "Cy Open")],
    recent: [prof("b", "Bo Field"), prof("d", "Di New")],
  });
  const names = (k: string) => s.find((x) => x.key === k)!.people.map((p) => p.name);
  expect(names("pymk")).toEqual(["Ada Lovelace"]);
  expect(names("field")).toEqual(["Bo Field"]);
  expect(s.find((x) => x.key === "field")!.people[0].reason).toBe("1 shared skill: python");
  expect(names("open")).toEqual(["Cy Open"]);
  expect(names("recent")).toEqual(["Di New"]);
});

it("renders person cards and Connect reuses the connection request flow with a sent state", async () => {
  query.mockImplementation((path: string | null) => {
    const data =
      path === "/connections/suggestions"
        ? [{ id: "a", full_name: "Ada Lovelace", headline: "ML lead", reasons: ["Shared skill: Python"] }]
        : path === "/engineers"
          ? [prof("d", "Di New", { location: "Berlin" })]
          : path === "/engineers/me"
            ? { id: "p-mine", user_id: "me", skills: [] }
            : [];
    return { data, loading: false, error: null, reload: vi.fn() };
  });
  render(<NetworkPeople exclude={new Set()} pendingOut={new Set(["d"])} onNotice={() => {}} />);
  expect(screen.getByRole("heading", { name: "People you may know" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Recently joined" })).toBeInTheDocument();
  expect(screen.getByText("Berlin")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Request sent to Di New" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Connect with Ada Lovelace" }));
  expect(post).toHaveBeenCalledWith("/connections", { receiver_id: "a" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Request sent to Ada Lovelace" })).toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Dismiss Di New" }));
  expect(screen.queryByText("Di New")).not.toBeInTheDocument();
});
