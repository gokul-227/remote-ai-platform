import { StrictMode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), enabled: false }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, post: mocks.post },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "member" } }) }));
import {
  BillingPanel,
  PaidPlacements,
  PromotionChip,
  UpgradeLink,
  resetBillingOn,
  setPendingCheckout,
} from "./rap_billing";

const item = {
  slug: "pro_monthly",
  name: "Pro",
  description: "More AI",
  audience: "member",
  mode: "subscription",
  price_cents: 900,
  currency: "eur",
  billing_interval: "month",
  duration_days: null,
  target: null,
  trial_days: null,
  is_active: true,
  entitlements: {},
};
const proMax = {
  ...item,
  slug: "pro_max_monthly",
  name: "Pro Max",
  description: "Hiring",
  audience: "employer",
  price_cents: 2900,
};
const me = {
  enabled: true,
  has_customer: true,
  entitlements: [],
  subscriptions: [
    {
      id: "s",
      plan: "pro_monthly",
      plan_name: "Pro",
      status: "active",
      current_period_end: "2026-12-16T00:00:00Z",
      cancel_at_period_end: true,
    },
  ],
  purchases: [],
  invoices: [
    {
      id: "i",
      amount_paid: 900,
      currency: "eur",
      created_at: "2026-11-16T00:00:00Z",
      hosted_invoice_url: null,
      invoice_pdf: "https://pay.example/pdf",
    },
  ],
  balances: {
    featured_job_credits: 0,
    ad_balance_cents: 0,
    ai_tokens: 0,
    proposals: { available: 20, monthly_remaining: 20, pack_remaining: 0, included_monthly: 20 },
    messaging: { available: 0, monthly_remaining: 0, pack_remaining: 0, included_monthly: 0 },
  },
};

beforeEach(() => {
  sessionStorage.clear();
  mocks.get.mockReset();
  mocks.post.mockReset();
  mocks.get.mockImplementation((path: string) => {
    if (path === "/billing/catalog")
      return Promise.resolve({
        data: { enabled: mocks.enabled, currency: "eur", prices_include_vat: true, items: [proMax, item] },
      });
    if (path === "/billing/me") return Promise.resolve({ data: { ...me, enabled: mocks.enabled } });
    if (path === "/billing/referral") return Promise.resolve({ data: { code: "ABC123", credit_cents: 1000 } });
    if (path === "/billing/placements/jobs")
      return Promise.resolve({
        data: mocks.enabled
          ? {
              featured: [],
              sponsored: [
                { label: "Sponsored", campaign_id: "c1", job: { id: "j1", title: "Editor", company_name: "Acme" } },
              ],
            }
          : { featured: [], sponsored: [] },
      });
    return Promise.resolve({ data: [] });
  });
});

describe("billing gate", () => {
  it("shows launch plans and no buy buttons while billing is off", async () => {
    mocks.enabled = false;
    render(<BillingPanel />);
    expect(await screen.findByText(/Paid plans are free/)).toBeInTheDocument();
    // Only the member's own plan, said once (flows.md broken #12); Compare plans lists the rest.
    const cards = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatch(/^Current planProFree during launchFree now/);
    expect(cards.join(" ")).not.toMatch(/€[1-9]/);
    expect(screen.getByRole("link", { name: "Compare plans" })).toHaveAttribute("href", "/pricing");
    expect(screen.queryByText(/Opening checkout/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Choose/ })).toBeNull();
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it.each([
    { tokens: 0, credits: 0, cents: 0 },
    { tokens: 100, credits: 0, cents: 250 },
    { tokens: 0, credits: 3, cents: 0 },
  ])("shows only remaining legacy balances for %o", async ({ tokens, credits, cents }) => {
    mocks.enabled = true;
    const fallback = mocks.get.getMockImplementation()!;
    mocks.get.mockImplementation((path: string) =>
      path === "/billing/me"
        ? Promise.resolve({
            data: {
              ...me,
              balances: { ...me.balances, ai_tokens: tokens, featured_job_credits: credits, ad_balance_cents: cents },
            },
          })
        : fallback(path),
    );
    render(<BillingPanel />);
    expect(await screen.findByText("Messaging credits")).toBeInTheDocument();
    expect(screen.getByText("Proposals left this month")).toBeInTheDocument();
    expect(screen.queryAllByText("Extra AI tokens")).toHaveLength(Number(tokens > 0));
    expect(screen.queryAllByText("Job credits")).toHaveLength(Number(credits > 0));
    expect(screen.queryAllByText("Sponsored jobs balance")).toHaveLength(Number(cents > 0));
  });

  it("starts the checkout a visitor chose before signing up, once", async () => {
    mocks.enabled = true;
    mocks.post.mockResolvedValue({ data: { url: "https://checkout.example/p" } });
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign, hash: "" }, writable: true });
    setPendingCheckout("pro_max_monthly");
    render(
      <StrictMode>
        <BillingPanel />
      </StrictMode>,
    );
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/billing/checkout", { plan: "pro_max_monthly", subject_id: undefined }),
    );
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.example/p"));
    expect(mocks.post.mock.calls.filter(([path]) => path === "/billing/checkout")).toHaveLength(1);
    expect(sessionStorage.getItem("rap-pending-checkout")).toBeNull();
  });

  it.each(["pro_monthly", "unknown_plan"])("does not resume %s while billing is off", async (plan) => {
    mocks.enabled = false;
    setPendingCheckout(plan);
    render(<BillingPanel />);
    await screen.findByText(/Paid plans are free/);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("shows a checkout failure without granting a paid entitlement", async () => {
    mocks.enabled = true;
    mocks.post.mockRejectedValue(new Error("offline"));
    setPendingCheckout("pro_max_monthly");
    render(<BillingPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was charged");
    expect(sessionStorage.getItem("rap-pending-checkout")).toBeNull();
  });

  it("lists plans, invoices and starts checkout when billing is on", async () => {
    mocks.enabled = true;
    mocks.post.mockResolvedValue({ data: { url: "https://checkout.example/s" } });
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign, hash: "" }, writable: true });
    render(<BillingPanel />);
    expect(await screen.findByText(/ends/)).toBeInTheDocument();
    expect(screen.getByText("€9 / month")).toBeInTheDocument();
    expect(screen.getByRole("listitem", { current: true })).toHaveTextContent(/Current plan.*Pro€9/);
    expect(screen.queryByRole("button", { name: "Choose Pro" })).toBeNull();
    expect(screen.getByRole("link", { name: "Download PDF" })).toHaveAttribute("href", "https://pay.example/pdf");
    expect(screen.getByText("ABC123")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Choose Pro Max" }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/billing/checkout", { plan: "pro_max_monthly", subject_id: undefined }),
    );
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.example/s"));
    fireEvent.click(screen.getByRole("button", { name: "Manage billing and cancel" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/billing/portal"));
  });
});

describe("upgrade links", () => {
  it("show launch status while billing is off and link to the plan when it is on", async () => {
    resetBillingOn();
    mocks.enabled = false;
    const off = render(<UpgradeLink text="Upgrade to Pro" plan="pro_monthly" />);
    expect(await off.findByTestId("upgrade-soon")).toHaveTextContent("Free during launch");
    expect(off.queryByRole("link")).toBeNull();
    off.unmount();
    resetBillingOn();
    mocks.enabled = true;
    render(<UpgradeLink text="Upgrade to Pro" plan="pro_monthly" />);
    expect(await screen.findByRole("link", { name: "Upgrade to Pro" })).toHaveAttribute(
      "href",
      "/#billing?plan=pro_monthly",
    );
    resetBillingOn();
  });

  it("to the pricing page never ask the catalogue", () => {
    resetBillingOn();
    render(<UpgradeLink />);
    expect(screen.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/pricing");
    expect(mocks.get).not.toHaveBeenCalled();
  });
});

describe("paid placements", () => {
  it("are always labelled and nothing renders while billing is off", async () => {
    mocks.enabled = false;
    const { container } = render(<PaidPlacements />);
    await waitFor(() => expect(mocks.get).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("labels sponsored jobs and records the click", async () => {
    mocks.enabled = true;
    mocks.post.mockResolvedValue({ data: {} });
    render(<PaidPlacements />);
    expect(await screen.findByText("Sponsored")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Editor/ }));
    expect(mocks.post).toHaveBeenCalledWith("/billing/placements/sponsored/c1/click");
  });

  it("renders only known labels", () => {
    render(<PromotionChip kind="featured" />);
    expect(screen.getByText("Featured")).toBeInTheDocument();
    const { container } = render(<PromotionChip kind="organic" />);
    expect(container).toBeEmptyDOMElement();
  });
});
