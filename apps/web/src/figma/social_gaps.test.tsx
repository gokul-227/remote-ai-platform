import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
let user: { id: string } | null = { id: "me" };
const query = vi.fn();
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user }) }));
vi.mock("./live", async (original) => ({
  ...(await original<typeof import("./live")>()),
  useApi: (...args: unknown[]) => query(...args),
}));
vi.mock("./rap_billing_extras", () => ({
  CompanyBranding: ({ companyId }: { companyId: string }) => <p>Branding for {companyId}</p>,
  MessageCreditNote: () => null,
}));
import { CompanySocialTabs, NetworkCatchUp, NetworkCatchUpTabs } from "./rap_social";
beforeEach(() => {
  user = { id: "me" };
  query.mockReset();
  query.mockReturnValue({ data: [], loading: false, error: null });
});
it("shows real company information and company posts", () => {
  render(
    <CompanySocialTabs
      company={{ id: "co", description: "Async collaboration", tech_stack: ["Python"], company_size: "11-50" }}
    />,
  );
  expect(screen.getByText("Async collaboration")).toBeInTheDocument();
  expect(screen.getByText("Technology: Python")).toBeInTheDocument();
  expect(screen.getByText("Branding for co")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Insights" }));
  expect(screen.getByText("11-50")).toBeInTheDocument();
  expect(screen.getAllByText("Not provided")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Posts" }));
  expect(query).toHaveBeenCalledWith("/social/companies/co/posts", { kind: "all", page: 1, page_size: 10 });
  expect(screen.getByRole("button", { name: "Links" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Videos" })).not.toBeInTheDocument();
});
it("preserves Grow and loads activity on selection", () => {
  render(
    <NetworkCatchUpTabs>
      <p>Existing network</p>
    </NetworkCatchUpTabs>,
  );
  expect(query).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Catch up" }));
  expect(query).toHaveBeenCalledWith("/connections", { status: "ACCEPTED", limit: 200 });
  expect(screen.getByText(/No connection activity/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Grow" }));
  expect(screen.getByText("Existing network")).toBeInTheDocument();
});
it("orders real timestamps and excludes pending, invalid and unrelated activity", () => {
  query.mockImplementation((path: string) => ({
    loading: false,
    error: null,
    data:
      path === "/notifications"
        ? [
            { id: "n", kind: "connection_update", title: "Connection accepted", created_at: "2026-11-24T12:00:00Z" },
            { id: "x", kind: "payment", title: "Unrelated", created_at: "2026-11-24T13:00:00Z" },
          ]
        : [
            {
              id: "c",
              sender_id: "me",
              receiver_id: "other",
              status: "ACCEPTED",
              receiver: { full_name: "Ada" },
              updated_at: "2026-11-23T12:00:00Z",
            },
            { id: "p", sender_id: "me", status: "PENDING", updated_at: "2026-11-24T12:00:00Z" },
            { id: "bad", sender_id: "me", status: "ACCEPTED", updated_at: "invalid" },
          ],
  }));
  const { container } = render(<NetworkCatchUp />);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Connection accepted");
  expect(screen.getByText("Connected with Ada")).toBeInTheDocument();
  expect(container.querySelectorAll("time")[1]).toHaveAttribute("datetime", "2026-11-23T12:00:00Z");
  expect(screen.queryByText("Unrelated")).not.toBeInTheDocument();
});
it("gates guests without private requests", () => {
  user = null;
  render(<NetworkCatchUp />);
  expect(query.mock.calls.every(([path]) => path === null)).toBe(true);
  expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
});
it("distinguishes loading and failure from empty activity", () => {
  query.mockReturnValue({ data: null, loading: true, error: null });
  const { rerender } = render(<NetworkCatchUp />);
  expect(screen.getByRole("status")).toBeInTheDocument();
  expect(screen.queryByText(/No connection activity/)).not.toBeInTheDocument();
  query.mockReturnValue({ data: null, loading: false, error: "offline" });
  rerender(<NetworkCatchUp />);
  expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded");
  expect(screen.queryByText(/No connection activity/)).not.toBeInTheDocument();
});

it("lists company posts and offers the composer only to page managers", () => {
  query.mockReturnValue({
    data: {
      can_post: true,
      has_more: false,
      posts: [
        { id: "p1", content: "We are hiring", like_count: 2, comment_count: 0, created_at: new Date().toISOString() },
      ],
    },
    loading: false,
    error: null,
  });
  render(<CompanySocialTabs company={{ id: "co", name: "Acme" }} activeTab="Posts" />);
  expect(screen.getByText("We are hiring")).toBeInTheDocument();
  expect(screen.getByLabelText("Post as Acme")).toBeInTheDocument();
  query.mockReturnValue({ data: { can_post: false, has_more: false, posts: [] }, loading: false, error: null });
  render(<CompanySocialTabs company={{ id: "co2", name: "Beta" }} activeTab="Posts" />);
  expect(screen.queryByLabelText("Post as Beta")).not.toBeInTheDocument();
  expect(screen.getByText("Beta hasn’t posted yet.")).toBeInTheDocument();
});
