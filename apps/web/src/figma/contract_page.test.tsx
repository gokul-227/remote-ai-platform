import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { contract } = vi.hoisted(() => ({ contract: {} as Record<string, unknown> }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "client" } }) }));
vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(), post: vi.fn() },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("./live", async (orig) => ({
  ...(await orig<typeof import("./live")>()),
  useApi: (path: string | null) => ({
    data: path === "/contracts/c1" ? contract : [],
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));
import { ContractSign } from "./rap_pages";
import { rangeLabel } from "./rap_events";

beforeEach(() => {
  sessionStorage.setItem("rap-contract-id", "c1");
  Object.assign(contract, {
    id: "c1",
    title: "Booking app",
    status: "PENDING",
    client_id: "client",
    worker_id: "worker",
    worker: { full_name: "Ada Lovelace" },
    rate_type: "FIXED",
    rate_amount: 900,
    currency: "EUR",
    start_date: "2026-01-01",
    end_date: "2026-01-31",
    scope_description: "Design",
    milestones: [],
    client_signed_at: null,
    worker_signed_at: null,
  });
});

it("offers signing once, then says when the member signed instead of a dead button", () => {
  const view = render(<ContractSign />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Contract offer");
  expect(screen.getByRole("button", { name: "Sign digitally" })).toBeInTheDocument();
  expect(screen.getByText("1 month")).toBeInTheDocument();
  view.unmount();

  Object.assign(contract, { status: "ACTIVE", client_signed_at: "2026-01-01T10:00:00Z" });
  render(<ContractSign />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Contract$/);
  expect(screen.queryByRole("button", { name: /sign/i })).toBeNull();
  expect(screen.getByText(/You signed on/)).toBeInTheDocument();
});

it("shows the day once for an event that ends the same day", () => {
  const same = rangeLabel("2026-03-04T10:00:00", "2026-03-04T11:30:00");
  expect(same.match(/2026/g)).toHaveLength(1);
  expect(rangeLabel("2026-03-04T10:00:00", "2026-03-05T11:30:00").match(/2026/g)).toHaveLength(2);
});
