import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ data: {} as Record<string, unknown>, go: vi.fn(), reload: vi.fn() }));
vi.mock("./live", async (original) => ({
  ...(await original<typeof import("./live")>()),
  goRoute: m.go,
  useApi: (path: string | null) => {
    const d = path ? m.data[path] : undefined;
    return d instanceof Object && "error" in d
      ? { error: (d as { error: unknown }).error, loading: false, reload: m.reload }
      : { data: d, loading: false, reload: m.reload };
  },
}));
vi.mock("./CompanyFollow", () => ({
  FollowButton: ({ name }: { name: string }) => <button>Follow {name}</button>,
  followersLabel: (n: number) => `${n} followers`,
  useFollowedCompanies: () => null,
}));
vi.mock("./rap_social", () => ({ CompanySocialTabs: ({ activeTab }: { activeTab: string }) => <p>{activeTab} view</p> }));
vi.mock("./rap_billing_extras", () => ({ CompanyBranding: () => null }));
import { Company } from "./CompanyPage";

beforeEach(() => {
  m.go.mockClear();
  m.reload.mockClear();
  sessionStorage.setItem("rap-company-id", "c1");
  m.data = {
    "/companies/c1": { id: "c1", name: "Acme", description: "We build things", website: "javascript:alert(1)" },
    "/jobs/company/c1": Array.from({ length: 6 }, (_, i) => ({ id: `j${i}`, title: `Role ${i}`, is_active: i !== 5 })),
    "/companies/public": [{ id: "c1", name: "Acme" }, { id: "c2", name: "Globex" }],
  };
});

it("shows open jobs first and opens the chosen one", () => {
  render(<Company />);
  expect(screen.getByRole("heading", { level: 1, name: "Acme" })).toBeInTheDocument();
  expect(screen.queryByText("Role 4")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "See all 5 jobs" }));
  expect(screen.getByText("Role 4")).toBeInTheDocument();
  expect(screen.queryByText("Role 5")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Role 2/ }));
  expect(m.go).toHaveBeenCalledWith("job/j2");
});

it("opens another company by its own address and never links an unsafe website", () => {
  render(<Company />);
  expect(screen.queryByRole("link", { name: "Website" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^(?!Follow).*Globex$/ }));
  expect(m.go).toHaveBeenCalledWith("company/c2");
  fireEvent.click(screen.getByRole("button", { name: "Posts" }));
  expect(screen.getByText("Posts view")).toBeInTheDocument();
});

it("tells a missing company from one that could not be loaded", () => {
  m.data["/companies/c1"] = { error: { response: { status: 503 } } };
  const { unmount } = render(<Company />);
  expect(screen.getByText("We couldn’t load this company.")).toBeInTheDocument();
  unmount();
  m.data["/companies/c1"] = { error: { response: { status: 404 } } };
  render(<Company />);
  fireEvent.click(screen.getByRole("button", { name: "Browse companies" }));
  expect(m.go).toHaveBeenCalledWith("companies");
});
