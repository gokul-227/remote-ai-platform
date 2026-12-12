import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Catalog, CatalogItem } from "@/lib/billing";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  user: null as null | { id: string },
  remember: vi.fn(),
  checkout: vi.fn(),
  pending: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  default: { post: mocks.post },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/figma/live", () => ({ rememberReturnTo: mocks.remember }));
vi.mock("@/figma/rap_billing", () => ({ startCheckout: mocks.checkout, setPendingCheckout: mocks.pending }));
import { UpgradeView } from "./UpgradeView";
import { JobSignupBenefits } from "@/components/JobSignupBenefits";

const item = (slug: string, name: string, price_cents: number, billing_interval: CatalogItem["billing_interval"]) =>
  ({
    slug,
    name,
    description: "x",
    audience: slug === "hire" ? "employer" : "member",
    mode: "subscription",
    price_cents,
    currency: "eur",
    billing_interval,
    duration_days: null,
    target: null,
    trial_days: slug === "plus_monthly" ? 7 : null,
    is_active: true,
    entitlements: {},
  }) as CatalogItem;
const catalog: Catalog = {
  enabled: true,
  currency: "eur",
  prices_include_vat: true,
  items: [
    item("plus_monthly", "Plus", 900, "month"),
    item("plus_yearly", "Plus (yearly)", 9000, "year"),
    item("freelancer_monthly", "Freelancer", 1200, "month"),
    item("hire", "Hire", 9900, "month"),
    item("hire_pro", "Hire Pro", 29900, "month"),
    item("hire_pro_yearly", "Hire Pro (yearly)", 299000, "year"),
  ],
  limits: {
    free_applications_weekly: 12,
    free_ai_calls_weekly: 2,
    premium_ai_calls_weekly: 10,
    free_proposals_monthly: 7,
  },
};

beforeEach(() => {
  mocks.user = null;
  mocks.checkout.mockReset();
  mocks.checkout.mockResolvedValue(undefined);
  mocks.pending.mockReset();
  mocks.post.mockReset();
  mocks.post.mockResolvedValue({});
  mocks.remember.mockReset();
});

describe("compare plans", () => {
  it("prices all four paid plans from the catalogue and allowances from the API", () => {
    render(<UpgradeView catalog={catalog} />);
    expect(screen.getByTestId("col-plus")).toHaveTextContent("€9 / month");
    expect(screen.getByTestId("col-plus")).toHaveTextContent("€90 / year");
    expect(screen.getByTestId("col-plus")).toHaveTextContent("7-day free trial");
    expect(screen.getByTestId("col-freelancer")).toHaveTextContent("€12 / month");
    expect(screen.getByTestId("col-hire")).toHaveTextContent("€99 / month");
    expect(screen.getByTestId("col-hire_pro")).toHaveTextContent("€2,990 / year");
    expect(screen.getByRole("row", { name: /Proposals/ })).toHaveTextContent("87 a month");
    expect(screen.getByRole("row", { name: /Extra team seats/ })).toHaveTextContent(/2.*5/);
    const apps = screen.getByRole("row", { name: /Job applications/ });
    expect(apps).toHaveTextContent("12 a week");
    expect(screen.getByRole("row", { name: /AI calls/ })).toHaveTextContent("2 a week");
    expect(screen.getByRole("row", { name: /AI calls/ })).toHaveTextContent("10 a week");
  });

  it("uses number-free wording when the API's limits are missing", () => {
    render(<UpgradeView catalog={{ ...catalog, limits: undefined }} />);
    expect(screen.getByRole("row", { name: /Job applications/ })).toHaveTextContent("A weekly allowance");
  });

  it("starts Stripe checkout straight away for a signed-in member", async () => {
    mocks.user = { id: "m" };
    render(<UpgradeView catalog={catalog} />);
    fireEvent.click(screen.getByTestId("choose-plus_monthly"));
    await waitFor(() => expect(mocks.checkout).toHaveBeenCalledWith("plus_monthly"));
    expect(mocks.post).toHaveBeenCalledWith("/analytics/events", {
      event_name: "upgrade_clicked",
      properties: { source: "upgrade_page", plan: "plus_monthly" },
    });
    expect(mocks.post).toHaveBeenCalledWith(
      "/analytics/events",
      expect.objectContaining({ event_name: "checkout_started" }),
    );
    mocks.user = null;
  });

  it("sends a signed-out visitor to sign-up, then back to checkout", () => {
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign }, writable: true });
    render(<UpgradeView catalog={catalog} />);
    fireEvent.click(screen.getByTestId("choose-hire"));
    expect(mocks.pending).toHaveBeenCalledWith("hire");
    expect(mocks.remember).toHaveBeenCalledWith("billing");
    expect(assign).toHaveBeenCalledWith("/#register");
    expect(mocks.checkout).not.toHaveBeenCalled();
  });

  it("shows checkout errors and lets the member retry", async () => {
    mocks.user = { id: "m" };
    mocks.checkout.mockRejectedValueOnce(new Error("offline"));
    render(<UpgradeView catalog={catalog} />);
    const button = screen.getByTestId("choose-plus_monthly");
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was charged");
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(mocks.checkout).toHaveBeenCalledTimes(2));
  });

  it("offers nothing to buy while billing is off", () => {
    render(<UpgradeView catalog={{ ...catalog, enabled: false }} />);
    expect(screen.queryByTestId("choose-plus_monthly")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Nothing can be bought");
  });
});

describe("public job sign-up benefits", () => {
  it("shows signed-out visitors the benefits and returns them to the job after sign-up", () => {
    mocks.user = null;
    render(<JobSignupBenefits id="j1" />);
    expect(screen.getByText("Job alerts")).toBeInTheDocument();
    expect(screen.getByText("Easy Apply")).toBeInTheDocument();
    expect(screen.getByText("AI match")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Create a free account" });
    expect(link).toHaveAttribute("href", "/#register");
    fireEvent.click(link);
    expect(mocks.remember).toHaveBeenCalledWith("jobdetail/j1");
    expect(mocks.post).toHaveBeenCalledWith(
      "/analytics/events",
      expect.objectContaining({ event_name: "cta_clicked" }),
    );
  });

  it("is hidden for signed-in members", () => {
    mocks.user = { id: "m" };
    const { container } = render(<JobSignupBenefits id="j1" />);
    expect(container).toBeEmptyDOMElement();
    mocks.user = null;
  });
});
