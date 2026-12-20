import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// D-35: the feed's stories strip shows a create card, the newest jobs and a link to all jobs.

const auth = vi.hoisted(() => ({
  user: { id: "u1", email: "a@b.c", full_name: "Ada Lovelace", role: "ENGINEER" } as unknown,
}));
const recs = vi.hoisted(() => ({ data: [] as unknown[] }));
const jobs = vi.hoisted(() => ({
  data: [
    { id: "j1", title: "Backend Engineer", company_name: "Acme" },
    { id: "j2", title: "Designer", company_name: null, location: "Berlin" },
  ] as unknown[],
}));

vi.mock("@/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    goRoute: vi.fn(),
    useApi: (path: string | null) => ({
      data: path === "/matching/recommendations" ? recs.data : path ? jobs.data : null,
      loading: false,
      error: null,
      reload: vi.fn(),
    }),
  };
});

import { StoriesRail } from "./StoriesRail";

describe("StoriesRail", () => {
  it("shows a create card, one card per job and an all-jobs card", async () => {
    const onCreate = vi.fn();
    render(<StoriesRail onCreate={onCreate} />);
    expect(screen.getByRole("button", { name: /Backend Engineer at Acme/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Designer at a company/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /All remote jobs/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Create post/ }));
    expect(onCreate).toHaveBeenCalled();
  });

  it("shows the member's best matches instead of the newest jobs when there are any", () => {
    recs.data = [{ job: { id: "m1", title: "Data Engineer", company_name: "Globex" } }, { job: null }];
    render(<StoriesRail onCreate={() => {}} />);
    expect(screen.getByRole("button", { name: /Data Engineer at Globex/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Backend Engineer at Acme/ })).not.toBeInTheDocument();
    recs.data = [];
  });

  it("is hidden for guests", () => {
    auth.user = null;
    const { container } = render(<StoriesRail onCreate={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
