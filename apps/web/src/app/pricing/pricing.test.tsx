import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { formatPrice, priceLabel, type Catalog, type CatalogItem } from "@/lib/billing";
import { PricingView } from "./PricingView";

const base: Omit<CatalogItem, "slug" | "name" | "price_cents" | "billing_interval" | "mode" | "audience"> = {
  description: "x",
  currency: "eur",
  duration_days: null,
  target: null,
  trial_days: null,
  is_active: true,
  entitlements: {},
};
const plan = (
  slug: string,
  name: string,
  price_cents: number,
  billing_interval: "month" | "year",
  audience: CatalogItem["audience"],
): CatalogItem => ({ ...base, slug, name, price_cents, billing_interval, audience, mode: "subscription" });
const items: CatalogItem[] = [
  plan("ultra_monthly", "Ultra", 9900, "month", "employer"),
  plan("pro_monthly", "Pro", 900, "month", "member"),
  plan("pro_max_monthly", "Pro Max", 2900, "month", "employer"),
];
const catalog = (enabled: boolean): Catalog => ({ enabled, currency: "eur", prices_include_vat: true, items });

describe("pricing page", () => {
  it("says coming soon and offers nothing to buy while billing is off", () => {
    render(<PricingView catalog={catalog(false)} />);
    expect(screen.getByRole("status")).toHaveTextContent("coming soon");
    expect(screen.queryByRole("link", { name: /Choose/ })).toBeNull();
    expect(within(screen.getByTestId("plan-pro_max_monthly")).getByText("Coming soon")).toBeInTheDocument();
  });

  it("shows Free and the three paid plans, cheapest first, linked to checkout when billing is on", () => {
    render(<PricingView catalog={{ ...catalog(true), tax_calculated: true }} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText(/VAT is worked out at checkout/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Free" })).toBeInTheDocument();
    const cards = within(screen.getByRole("list", { name: "Paid plans" })).getAllByRole("listitem");
    expect(cards.map((c) => c.dataset.testid)).toEqual([
      "plan-pro_monthly",
      "plan-pro_max_monthly",
      "plan-ultra_monthly",
    ]);
    const max = screen.getByTestId("plan-pro_max_monthly");
    expect(max).toHaveTextContent("Hiring starts here");
    expect(within(max).getByRole("link", { name: "Choose Pro Max" })).toHaveAttribute(
      "href",
      "/#billing?plan=pro_max_monthly",
    );
    expect(screen.queryByText(/yearly|free trial/i)).toBeNull();
  });

  it("is honest: free core features, VAT note, labelled placements and terms links", () => {
    render(<PricingView catalog={catalog(true)} />);
    expect(screen.getByText(/Search and view every job/)).toBeInTheDocument();
    expect(screen.getByText(/final amount you pay, including any VAT/)).toBeInTheDocument();
    expect(screen.getByText(/always labelled as paid/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Paid services/ })).toHaveAttribute("href", "/terms#paid-services");
    expect(screen.getByRole("link", { name: /Employer Terms/ })).toHaveAttribute("href", "/employer-terms");
  });

  it("handles an unreachable catalogue", () => {
    render(<PricingView catalog={{ enabled: false, currency: "eur", prices_include_vat: true, items: [] }} />);
    expect(screen.getByText(/Prices are not available right now/)).toBeInTheDocument();
  });

  it("renders server allowances instead of fixed free limits", () => {
    render(
      <PricingView
        catalog={{
          ...catalog(true),
          limits: {
            free_applications_weekly: 12,
            free_ai_calls_weekly: 2,
            premium_ai_calls_weekly: 6,
            free_proposals_monthly: 7,
            free_storage_mb: 2048,
          },
        }}
      />,
    );
    expect(screen.getByText(/12 job applications a week/)).toBeInTheDocument();
    expect(screen.getByText(/2 AI calls a week.*Pro: 6 a week/)).toBeInTheDocument();
    expect(screen.getByText(/7 proposals a month/)).toBeInTheDocument();
    expect(screen.getByText(/2 GB of files/)).toBeInTheDocument();
  });

  it("formats euro prices", () => {
    expect(formatPrice(4900)).toBe("€49");
    expect(formatPrice(50)).toBe("€0.50");
    expect(priceLabel({ price_cents: 7900, currency: "eur", billing_interval: "year" })).toBe("€79 / year");
    expect(priceLabel({ price_cents: 1900, currency: "eur", billing_interval: "one_time" })).toBe("€19 one-off");
  });
});
