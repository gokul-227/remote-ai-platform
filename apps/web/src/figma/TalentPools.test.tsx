import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, post: mocks.post, put: mocks.put, patch: mocks.patch, delete: mocks.del },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
  ACTIVE_ORG_KEY: "rap-active-org",
}));
import { AddToPool, TalentPools } from "./TalentPools";

const pools = [{ id: "p1", name: "Strong writers", members: 2 }];
const members = [
  {
    user_id: "u1",
    full_name: "Pia Public",
    headline: "Writer",
    primary_role: null,
    skills: [],
    tags: ["B2B"],
    added_at: "x",
  },
  {
    user_id: "u2",
    full_name: "Ann Applicant",
    headline: null,
    primary_role: "Editor",
    skills: [],
    tags: [],
    added_at: "x",
  },
];

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.get.mockImplementation((url: string) =>
    Promise.resolve({
      data:
        url === "/companies/me/talent-pools"
          ? pools
          : url.endsWith("/members")
            ? members
            : url.includes("/people/")
              ? []
              : [],
    }),
  );
});

describe("Talent pools", () => {
  it("adds a person to a pool with tags from an applicant or profile view", async () => {
    mocks.put.mockResolvedValue({ data: [{ pool_id: "p1", name: "Strong writers", tags: ["B2B", "Senior"] }] });
    render(<AddToPool userId="u9" name="Ada" />);
    fireEvent.click(await screen.findByRole("button", { name: "Strong writers" }));
    fireEvent.change(screen.getByLabelText(/^Tags/), { target: { value: " B2B, Senior ,," } });
    fireEvent.click(screen.getByRole("button", { name: "Save to pool" }));
    await waitFor(() =>
      expect(mocks.put).toHaveBeenCalledWith("/companies/me/talent-pools/p1/members/u9", { tags: ["B2B", "Senior"] }),
    );
    expect(await screen.findByText("Saved here · B2B · Senior")).toBeInTheDocument();
  });

  it("starts the first pool on the spot, and never makes it twice when saving fails", async () => {
    mocks.get.mockResolvedValue({ data: [] });
    mocks.post.mockResolvedValue({ data: { id: "p2", name: "Editors", members: 0 } });
    mocks.put.mockRejectedValueOnce(new Error("down")).mockResolvedValue({
      data: [{ pool_id: "p2", name: "Editors", tags: [] }],
    });
    render(<AddToPool userId="u9" name="Ada" />);
    fireEvent.change(await screen.findByLabelText("Name your first pool"), { target: { value: " Editors " } });
    fireEvent.click(screen.getByRole("button", { name: "Save to pool" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save to pool" }));
    expect(await screen.findByText("Saved here")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledOnce();
  });

  it("explains pools need an organisation", async () => {
    mocks.get.mockRejectedValue({ response: { status: 404 } });
    render(<AddToPool userId="u9" name="Ada" />);
    expect(await screen.findByText("Talent pools belong to an organisation you hire for.")).toBeInTheDocument();
  });

  it("creates pools, opens one, filters by tag and removes a person", async () => {
    mocks.post.mockResolvedValue({ data: { id: "p2", name: "Editors", members: 0 } });
    mocks.del.mockResolvedValue({});
    render(<TalentPools />);
    fireEvent.click(await screen.findByRole("button", { name: /Strong writers/ }));
    expect(await screen.findByText("Pia Public")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "B2B" }));
    expect(screen.queryByText("Ann Applicant")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove Pia Public" }));
    await waitFor(() => expect(mocks.del).toHaveBeenCalledWith("/companies/me/talent-pools/p1/members/u1"));
    fireEvent.click(screen.getByRole("button", { name: "Talent pools" }));
    fireEvent.change(screen.getByLabelText("New pool"), { target: { value: " Editors " } });
    fireEvent.click(screen.getByRole("button", { name: "Create pool" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/companies/me/talent-pools", { name: "Editors" }));
  });
});
