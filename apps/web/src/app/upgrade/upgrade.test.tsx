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
vi.mock("@/lib/returnTo", () => ({ rememberReturnTo: mocks.remember }));
vi.mock("@/figma/rap_billing", () => ({ startCheckout: mocks.checkout, setPendingCheckout: mocks.pending }));
import { UpgradeView } from "./UpgradeView";
import { JobSignupBenefits } from "@/components/JobSignupBenefits";

const item = (
  slug: string,
  name: string,
  price_cents: number,
  billing_interval: CatalogItem["billing_interval"],
  entitlements: Record<string, unknown> = {},
) =>
  ({
    slug,
    name,
    description: "x",
    audience: slug.includes("plus") || slug.includes("pro") ? "member" : "employer",
    mode: "subscription",
    price_cents,
    currency: "eur",
    billing_interval,
    duration_days: null,
    target: null,
    trial_days: null,
    is_active: true,
    entitlements,
  }) as CatalogItem;
const member = {
  ai_allowance_multiplier: 2,
  unlimited_applications: true,
  profile_insights: true,
  storage_quota_mb: 5120,
};
const pro = {
  ...member,
  ai_allowance_multiplier: 5,
  proposals_monthly: 80,
  promoted_profile: true,
  storage_quota_mb: 10240,
};
const max = {
  ...pro,
  ai_allowance_multiplier: 10,
  applicant_pipeline: true,
  active_jobs_limit: 3,
  team_seats: 1,
  storage_quota_mb: 25600,
};
const ultra = {
  ...max,
  ai_allowance_multiplier: 20,
  active_jobs_limit: 25,
  team_seats: 4,
  candidate_search: true,
  storage_quota_mb: 51200,
};
const catalog: Catalog = {
  enabled: true,
  currency: "eur",
  prices_include_vat: true,
  items: [
    item("launch_plus_monthly", "Plus", 299, "month", member),
    item("launch_plus_yearly", "Plus", 2990, "year", member),
    item("launch_pro_monthly", "Pro", 699, "month", pro),
    item("launch_max_monthly", "Max", 1299, "month", max),
    item("launch_ultra_monthly", "Ultra", 1999, "month", ultra),
  ],
  limits: {
    free_applications_weekly: 12,
    free_ai_calls_weekly: 2,
    premium_ai_calls_weekly: 10,
    free_proposals_monthly: 7,
    free_storage_mb: 2048,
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
  it("prices the launch plans from the catalogue and what they include from their grants", () => {
    render(<UpgradeView catalog={catalog} />);
    expect(screen.getByTestId("col-plus")).toHaveTextContent("€2.99 / month");
    expect(screen.getByTestId("col-pro")).toHaveTextContent("€6.99 / month");
    expect(screen.getByTestId("col-max")).toHaveTextContent("€12.99 / month");
    expect(screen.getByTestId("col-ultra")).toHaveTextContent("€19.99 / month");
    expect(screen.queryByText(/trial|Pro Max/i)).toBeNull();
    expect(screen.getByRole("row", { name: /Proposals/ })).toHaveTextContent(/7 a month.*7 a month.*80 a month/);
    expect(screen.getByRole("row", { name: /Team seats/ })).toHaveTextContent(/1.*No.*No.*2.*5/);
    expect(screen.getByRole("row", { name: /Post jobs/ })).toHaveTextContent(/No.*No.*Up to 3 active.*Up to 25 active/);
    expect(screen.getByRole("row", { name: /Files in Workspace/ })).toHaveTextContent(
      /2 GB.*5 GB.*10 GB.*25 GB.*50 GB/,
    );
    expect(screen.getByRole("row", { name: /Talent search/ })).toHaveTextContent(/No.*No.*No.*No.*Yes/);
    const apps = screen.getByRole("row", { name: /Job applications/ });
    expect(apps).toHaveTextContent(/12 a week.*No weekly limit/);
    expect(screen.getByRole("row", { name: /AI calls/ })).toHaveTextContent(
      /2 a week.*4 a week.*10 a week.*20 a week.*40 a week/,
    );
  });

  it("shows hiring as free on every plan while the hiring paywall is off (F022)", () => {
    render(<UpgradeView catalog={{ ...catalog, hiring_paywall: false }} />);
    expect(screen.getByRole("status")).toHaveTextContent("free for everyone right now");
    expect(screen.getByRole("row", { name: /Post jobs/ })).toHaveTextContent(/^Post jobs and freelance projects(Yes){5}$/);
    expect(screen.getByRole("row", { name: /Applicant pipeline/ })).toHaveTextContent(/(Yes){5}$/);
    expect(screen.queryByText(/hiring starts with Max/)).toBeNull();
  });

  it("uses number-free wording when the API's limits are missing", () => {
    render(<UpgradeView catalog={{ ...catalog, limits: undefined }} />);
    expect(screen.getByRole("row", { name: /Job applications/ })).toHaveTextContent("A weekly allowance");
  });

  it("starts Stripe checkout straight away for a signed-in member", async () => {
    mocks.user = { id: "m" };
    render(<UpgradeView catalog={catalog} />);
    fireEvent.click(screen.getByTestId("choose-launch_pro_monthly"));
    await waitFor(() => expect(mocks.checkout).toHaveBeenCalledWith("launch_pro_monthly"));
    expect(mocks.post).toHaveBeenCalledWith("/analytics/events", {
      event_name: "upgrade_clicked",
      properties: { source: "upgrade_page", plan: "launch_pro_monthly" },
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
    fireEvent.click(screen.getByTestId("choose-launch_max_monthly"));
    expect(mocks.pending).toHaveBeenCalledWith("launch_max_monthly");
    expect(mocks.remember).toHaveBeenCalledWith("billing");
    expect(assign).toHaveBeenCalledWith("/#register");
    expect(mocks.checkout).not.toHaveBeenCalled();
  });

  it("shows checkout errors and lets the member retry", async () => {
    mocks.user = { id: "m" };
    mocks.checkout.mockRejectedValueOnce(new Error("offline"));
    render(<UpgradeView catalog={catalog} />);
    const button = screen.getByTestId("choose-launch_pro_monthly");
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was charged");
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(mocks.checkout).toHaveBeenCalledTimes(2));
  });

  it("offers nothing to buy while billing is off", () => {
    render(<UpgradeView catalog={{ ...catalog, enabled: false }} />);
    expect(screen.queryByTestId("choose-launch_pro_monthly")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Nothing can be bought");
  });
});

describe("public job sign-up benefits", () => {
  it("shows signed-out visitors the benefits and returns them to the job after sign-up", async () => {
    mocks.user = null;
    render(<JobSignupBenefits id="j1" />);
    expect(screen.getByText("Job alerts")).toBeInTheDocument();
    expect(screen.getByText("Easy Apply")).toBeInTheDocument();
    expect(screen.getByText("AI match")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Create a free account" });
    expect(link).toHaveAttribute("href", "/#register");
    fireEvent.click(link);
    expect(mocks.remember).toHaveBeenCalledWith("jobdetail/j1");
    // The API client loads on the first event, so the post is asynchronous.
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/analytics/events", expect.objectContaining({ event_name: "cta_clicked" })),
    );
  });

  it("is hidden for signed-in members", () => {
    mocks.user = { id: "m" };
    const { container } = render(<JobSignupBenefits id="j1" />);
    expect(container).toBeEmptyDOMElement();
    mocks.user = null;
  });
});
