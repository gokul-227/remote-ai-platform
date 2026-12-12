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
  plan("plus_monthly", "Plus", 900, "month", "member"),
  plan("plus_yearly", "Plus (yearly)", 9000, "year", "member"),
  plan("hire", "Hire", 9900, "month", "employer"),
  plan("hire_yearly", "Hire (yearly)", 99000, "year", "employer"),
];
const catalog = (enabled: boolean): Catalog => ({ enabled, currency: "eur", prices_include_vat: true, items });

describe("pricing page", () => {
  it("says coming soon and offers nothing to buy while billing is off", () => {
    render(<PricingView catalog={catalog(false)} />);
    expect(screen.getByRole("status")).toHaveTextContent("coming soon");
    expect(screen.queryByRole("link", { name: /Monthly|Yearly/ })).toBeNull();
    expect(within(screen.getByTestId("plan-hire")).getByText("Coming soon")).toBeInTheDocument();
  });

  it("shows one card per plan, monthly and yearly, linked to checkout when billing is on", () => {
    render(<PricingView catalog={{ ...catalog(true), tax_calculated: true }} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText(/VAT is worked out at checkout/)).toBeInTheDocument();
    const hire = screen.getByTestId("plan-hire");
    expect(hire).toHaveTextContent("€990 / year (two months free)");
    expect(within(hire).getByRole("link", { name: "Monthly" })).toHaveAttribute("href", "/#billing?plan=hire");
    expect(within(hire).getByRole("link", { name: "Yearly" })).toHaveAttribute("href", "/#billing?plan=hire_yearly");
    expect(screen.queryByTestId("plan-hire_yearly")).toBeNull();
    expect(screen.getByRole("heading", { name: "For professionals and freelancers" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "For hiring" })).toBeInTheDocument();
  });

  it("is honest: free core features, VAT note, labelled placements and terms links", () => {
    render(<PricingView catalog={catalog(true)} />);
    expect(screen.getByText("Search and view jobs")).toBeInTheDocument();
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
          },
        }}
      />,
    );
    expect(screen.getByText(/12 job applications a week/)).toBeInTheDocument();
    expect(screen.getByText(/2 AI calls a week.*Plus and Freelancer: 6 a week/)).toBeInTheDocument();
    expect(screen.getByText(/7 proposals a month/)).toBeInTheDocument();
  });

  it("formats euro prices", () => {
    expect(formatPrice(4900)).toBe("€49");
    expect(formatPrice(50)).toBe("€0.50");
    expect(priceLabel({ price_cents: 7900, currency: "eur", billing_interval: "year" })).toBe("€79 / year");
    expect(priceLabel({ price_cents: 1900, currency: "eur", billing_interval: "one_time" })).toBe("€19 one-off");
  });
});
