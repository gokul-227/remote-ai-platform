import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { contract, lists, go } = vi.hoisted(() => ({
  contract: {} as Record<string, unknown>,
  lists: {} as Record<string, unknown>,
  go: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "client", role: "COMPANY" } }) }));
vi.mock("@/lib/api", () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("./live", async (orig) => ({
  ...(await orig<typeof import("./live")>()),
  goRoute: go,
  useApi: (path: string | null) => ({
    data: path === "/contracts/c1" ? contract : ((path && lists[path]) ?? []),
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));
import api from "@/lib/api";
import { ContractSign, Contracts, nextStep } from "./ContractPages";
import { rangeLabel } from "./community/Events";

beforeEach(() => {
  sessionStorage.setItem("rap-contract-id", "c1");
  window.location.hash = "#contracts";
  for (const k of Object.keys(lists)) delete lists[k];
  vi.mocked(api.post)
    .mockReset()
    .mockResolvedValue({ data: { id: "new" } });
  vi.mocked(api.patch).mockReset().mockResolvedValue({ data: {} });
  go.mockClear();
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
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Booking app");
  expect(screen.getByRole("heading", { name: "Read and sign" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign contract" })).toBeInTheDocument();
  view.unmount();

  Object.assign(contract, { status: "SIGNED", client_signed_at: "2026-01-01T10:00:00Z" });
  render(<ContractSign />);
  expect(screen.queryByRole("button", { name: "Sign contract" })).toBeNull();
  expect(screen.getByText(/You signed on/)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Waiting for Ada Lovelace to sign" })).toBeInTheDocument();
});

it("lets the client check, approve and then finish the contract", async () => {
  const step = { id: "m1", title: "First draft", amount: 900, status: "DELIVERED" };
  Object.assign(contract, { status: "ACTIVE", milestones: [step] });
  const view = render(<ContractSign />);
  fireEvent.click(screen.getByRole("button", { name: "Approve" }));
  await waitFor(() =>
    expect(api.patch).toHaveBeenCalledWith("/contracts/c1/milestones/m1/status", { status: "APPROVED" }),
  );
  expect(screen.queryByRole("button", { name: "Finish contract" })).toBeNull();
  view.unmount();
  Object.assign(contract, { milestones: [{ ...step, status: "APPROVED" }] });
  render(<ContractSign />);
  fireEvent.click(screen.getByRole("button", { name: "Finish contract" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/contracts/c1/complete"));
});

it("asks before ending a contract", async () => {
  Object.assign(contract, { status: "ACTIVE" });
  render(<ContractSign />);
  fireEvent.click(screen.getByRole("button", { name: "End contract early" }));
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "End contract" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/contracts/c1/terminate"));
});

it("says whose turn it is for the professional", () => {
  const c = { ...contract, status: "ACTIVE", client: { id: "client", full_name: "Dana" } } as never as Parameters<
    typeof nextStep
  >[0];
  const at = (status: string) =>
    nextStep({ ...c, milestones: [{ id: "m", title: "Draft", amount: 1, status }] }, "worker");
  expect(at("PENDING")).toEqual({ text: "Start “Draft”", mine: true });
  expect(at("IN_PROGRESS")).toEqual({ text: "Hand in “Draft”", mine: true });
  expect(at("DELIVERED")).toEqual({ text: "Dana is checking “Draft”", mine: false });
});

it("offers a contract to someone chosen on their profile, split into priced steps", async () => {
  window.location.hash = "#contracts?hire=u9";
  lists["/members/u9"] = { id: "u9", full_name: "Ada Lovelace" };
  render(<Contracts />);
  expect(screen.getByLabelText("Professional")).toHaveValue("u9");
  fireEvent.click(screen.getByRole("button", { name: "Sign and send offer" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Give the contract a name.");
  fireEvent.change(screen.getByLabelText("Contract title"), { target: { value: "Site" } });
  fireEvent.change(screen.getByLabelText("Scope of work"), { target: { value: "Build it" } });
  for (const [i, amount] of ["300", "200"].entries()) {
    fireEvent.click(screen.getByRole("button", { name: i ? "Add another step" : "Split into steps" }));
    fireEvent.change(screen.getByLabelText(`Step ${i + 1}`), { target: { value: `Part ${i + 1}` } });
    fireEvent.change(screen.getByLabelText(`Price of step ${i + 1}`), { target: { value: amount } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Sign and send offer" }));
  await waitFor(() => expect(go).toHaveBeenCalledWith("contractsign/new"));
  expect(api.post).toHaveBeenNthCalledWith(
    1,
    "/contracts",
    expect.objectContaining({
      worker_id: "u9",
      currency: "EUR",
      rate_amount: 500,
      milestones: [
        { title: "Part 1", amount: 300, due_date: null },
        { title: "Part 2", amount: 200, due_date: null },
      ],
    }),
  );
  expect(api.post).toHaveBeenNthCalledWith(2, "/contracts/new/sign");
});

it("shows the day once for an event that ends the same day", () => {
  const same = rangeLabel("2026-03-04T10:00:00", "2026-03-04T11:30:00");
  expect(same.match(/2026/g)).toHaveLength(1);
  expect(rangeLabel("2026-03-04T10:00:00", "2026-03-05T11:30:00").match(/2026/g)).toHaveLength(2);
});

it("reads the price and currency a proposal starts with", async () => {
  const { priceOf } = await import("./ContractPages");
  expect(priceOf("Fixed price: $1800\n\nHello")).toEqual({ type: "FIXED", amount: 1800, currency: "USD" });
  expect(priceOf("Proposed rate: EUR 60.5/hr")).toEqual({ type: "HOURLY", amount: 60.5, currency: "EUR" });
  expect(priceOf("Hello, I can help")).toBeNull();
});

it("answers a fresh proposal with an offer filled from it", () => {
  window.location.hash = "#contracts?hire=w1";
  lists["/applications/company"] = [
    {
      application: { status: "SUBMITTED", cover_note: "Fixed price: $1800\n\nI can start Monday." },
      candidate: { id: "w1", full_name: "Rae Worker" },
      job: { title: "Landing page", description: "Design and build" },
    },
  ];
  render(<Contracts />);
  expect(screen.getByRole("option", { name: "Rae Worker — Landing page" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Use their proposal" }));
  expect(screen.getByLabelText("Contract title")).toHaveValue("Landing page");
  expect(screen.getByLabelText("Scope of work")).toHaveValue("Design and build");
  expect(screen.getByLabelText("Currency")).toHaveValue("USD");
});

it("names an unnamed partner by their part in the contract", async () => {
  const { nextStep } = await import("./ContractPages");
  const c = { id: "c", title: "T", status: "ACTIVE", client_id: "me", worker_id: "w", worker: { id: "w", full_name: "" },
    milestones: [{ id: "m", title: "Build", amount: 1, status: "IN_PROGRESS" }] } as never;
  expect(nextStep(c, "me").text).toBe("The professional is working on “Build”");
});
