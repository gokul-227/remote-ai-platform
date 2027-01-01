import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { formatPrice, priceLabel, type Catalog, type CatalogItem } from "@/lib/billing";
import Page from "./page";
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
  plan("launch_ultra_monthly", "Ultra", 1999, "month", "employer"),
  plan("launch_plus_monthly", "Plus", 299, "month", "member"),
  plan("launch_plus_yearly", "Plus", 2990, "year", "member"),
  plan("launch_pro_monthly", "Pro", 699, "month", "member"),
  plan("launch_max_monthly", "Max", 1299, "month", "employer"),
];
const catalog = (enabled: boolean): Catalog => ({ enabled, currency: "eur", prices_include_vat: true, items });

describe("pricing page", () => {
  it("shows the launch plans without prices and offers nothing to buy while billing is off", () => {
    const { container } = render(<PricingView catalog={catalog(false)} />);
    expect(screen.getByRole("status")).toHaveTextContent("Paid plans are free while we launch");
    expect(screen.queryByRole("link", { name: /Choose/ })).toBeNull();
    expect(screen.getAllByText("Free during launch")).toHaveLength(5);
    // Nothing is sold during launch, so no plan asks for a sales contact (flows.md broken #12).
    expect(screen.queryByRole("link", { name: "Contact us" })).toBeNull();
    const cards = within(screen.getByRole("list", { name: "Plans" }));
    expect(cards.getAllByText("Free now")).toHaveLength(5);
    expect(cards.getAllByText("No charge")).toHaveLength(1);
    // Prices live in configuration and are never shown while billing is off.
    expect(container.textContent).not.toMatch(/€\s?\d|\/mo\b|\/yr\b|2 months free/);
    expect(screen.queryByRole("button", { name: "Yearly" })).toBeNull();
    expect(screen.getByRole("row", { name: /Team seats/ })).toHaveTextContent(/1.*1.*1.*2.*5.*25/);
  });

  it("shows Free and the paid launch plans, cheapest first, linked to checkout when billing is on", () => {
    render(<PricingView catalog={{ ...catalog(true), tax_calculated: true }} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText(/VAT is worked out at checkout/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Free" })).toBeInTheDocument();
    const cards = within(screen.getByRole("list", { name: "Paid plans" })).getAllByRole("listitem");
    expect(cards.map((c) => c.dataset.testid)).toEqual([
      "plan-launch_plus_monthly",
      "plan-launch_pro_monthly",
      "plan-launch_max_monthly",
      "plan-launch_ultra_monthly",
    ]);
    const max = screen.getByTestId("plan-launch_max_monthly");
    expect(max).toHaveTextContent("Hiring starts here");
    expect(within(max).getByRole("link", { name: "Choose Max" })).toHaveAttribute(
      "href",
      "/#billing?plan=launch_max_monthly",
    );
    expect(screen.getByTestId("plan-launch_plus_monthly")).toHaveTextContent("€2.99 / monthor €29.90 / year");
    expect(screen.getByRole("link", { name: "contact us" })).toHaveAttribute(
      "href",
      "mailto:contact@remoteaiplatform.com",
    );
    expect(screen.queryByText(/free trial|Pro Max/i)).toBeNull();
  });

  it("does not sell hiring while billing is on without the hiring paywall (F022)", () => {
    render(<PricingView catalog={{ ...catalog(true), hiring_paywall: false }} />);
    expect(screen.getByRole("status")).toHaveTextContent("free for everyone right now, on any plan");
    expect(screen.queryByText("Hiring starts here")).toBeNull();
    expect(screen.queryByText("For teams hiring at scale")).toBeNull();
    expect(screen.getByText(/add capacity, visibility on top/)).toBeInTheDocument();
    expect(screen.getByTestId("plan-launch_plus_monthly")).toHaveTextContent("For job seekers");
  });

  it("names the plans from the one price list (F070)", () => {
    render(<PricingView catalog={catalog(true)} />);
    expect(screen.getByText(/Plus, Pro, Max and Ultra add capacity, visibility and hiring/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Compare Free, Plus, Pro, Max and Ultra" })).toBeInTheDocument();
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
    expect(screen.getByRole("alert")).toHaveTextContent("Live billing details are unavailable");
    expect(screen.getAllByText("Free now")).toHaveLength(5);
    expect(screen.queryByRole("link", { name: /Choose/ })).toBeNull();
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

  it("publishes no offers while billing is off", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    try {
      const page = await Page();
      expect(page.props.children[0]).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("publishes euro offers from the catalogue checkout charges while billing is on", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => catalog(true) }));
    try {
      const page = await Page();
      const script = page.props.children[0];
      expect(script.props.type).toBe("application/ld+json");
      const data = JSON.parse(script.props.dangerouslySetInnerHTML.__html);
      expect(data["@type"]).toBe("Product");
      expect(data.offers.map((offer: { price: string }) => offer.price)).toEqual([
        "19.99",
        "2.99",
        "29.90",
        "6.99",
        "12.99",
      ]);
      for (const offer of data.offers) expect(offer.priceCurrency).toBe("EUR");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps one page heading whether billing is on or off", async () => {
    for (const enabled of [false, true]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => catalog(enabled) }));
      try {
        const { unmount } = render(await Page());
        expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
        unmount();
      } finally {
        vi.unstubAllGlobals();
      }
    }
  });

  it("formats euro prices", () => {
    expect(formatPrice(4900)).toBe("€49");
    expect(formatPrice(50)).toBe("€0.50");
    expect(priceLabel({ price_cents: 7900, currency: "eur", billing_interval: "year" })).toBe("€79 / year");
    expect(priceLabel({ price_cents: 1900, currency: "eur", billing_interval: "one_time" })).toBe("€19 one-off");
  });
});
