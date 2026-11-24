import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Catalog, CatalogItem } from "@/lib/billing";

const mocks = vi.hoisted(() => ({ post: vi.fn(), user: null as null | { id: string }, remember: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { post: mocks.post } }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/figma/live", () => ({ rememberReturnTo: mocks.remember }));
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
    trial_days: slug === "premium_monthly" ? 7 : null,
    is_active: true,
    entitlements: {},
  }) as CatalogItem;
const catalog: Catalog = {
  enabled: true,
  currency: "eur",
  prices_include_vat: true,
  items: [
    item("premium_monthly", "Premium (monthly)", 900, "month"),
    item("premium_yearly", "Premium (yearly)", 7900, "year"),
    item("hire", "Hire", 9900, "month"),
  ],
};

beforeEach(() => {
  mocks.post.mockReset();
  mocks.post.mockResolvedValue({});
  mocks.remember.mockReset();
});

describe("compare plans", () => {
  it("prices Premium and Hire from the catalogue and links to checkout", () => {
    render(<UpgradeView catalog={catalog} />);
    expect(screen.getByTestId("col-premium")).toHaveTextContent("€9 / month");
    expect(screen.getByTestId("col-premium")).toHaveTextContent("€79 / year");
    expect(screen.getByTestId("col-hire")).toHaveTextContent("€99 / month");
    const premium = screen.getByTestId("choose-premium_monthly");
    expect(premium).toHaveAttribute("href", "/#billing?plan=premium_monthly");
    fireEvent.click(premium);
    expect(mocks.post).toHaveBeenCalledWith("/analytics/events", {
      event_name: "upgrade_clicked",
      properties: { source: "upgrade_page", plan: "premium_monthly" },
    });
  });

  it("offers nothing to buy while billing is off", () => {
    render(<UpgradeView catalog={{ ...catalog, enabled: false }} />);
    expect(screen.queryByTestId("choose-premium_monthly")).toBeNull();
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

// The conversion copy outside src/figma follows the same rules as claims.test.ts.
describe("conversion copy", () => {
  const files = [
    "app/upgrade/UpgradeView.tsx",
    "app/pricing/PricingView.tsx",
    "components/JobSignupBenefits.tsx",
    "app/jobs/[id]/page.tsx",
  ].map((f) => readFileSync(join(__dirname, "..", "..", f), "utf8"));
  it.each([
    /escrow|funds are held/i,
    /picks for you/i,
    /\b\d+(\.\d+)?\s?[KM]\+/,
    /guaranteed?/i,
    /applying[^.]*(is|are) (always free|never paid|free)\b/i,
    /free unlimited applications?|unlimited (free )?applications? for free/i,
    /one-click/i,
  ])("never matches %s", (pattern) => {
    expect(files.filter((t) => pattern.test(t))).toEqual([]);
  });
});
