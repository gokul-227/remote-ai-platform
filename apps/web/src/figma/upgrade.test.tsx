import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), premium: false, enabled: true, catalogOn: true }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, post: mocks.post },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "member" } }) }));
import { PremiumEntry, UpgradeSheet } from "./rap_upgrade";

const plan = (slug: string, price_cents: number, billing_interval: string) => ({
  slug,
  name: slug === "pro_monthly" ? "Pro" : slug,
  description: "Unlimited job applications and more AI calls.",
  audience: "member",
  mode: "subscription",
  price_cents,
  currency: "eur",
  billing_interval,
  duration_days: null,
  target: null,
  trial_days: null,
  is_active: true,
  entitlements: {},
});

beforeEach(() => {
  mocks.get.mockReset();
  mocks.post.mockReset();
  mocks.post.mockResolvedValue({ data: { url: "https://checkout.example/s" } });
  mocks.get.mockImplementation(async (path: string) => {
    if (path === "/billing/catalog")
      return {
        data: {
          enabled: mocks.catalogOn,
          currency: "eur",
          prices_include_vat: true,
          items: [
            plan("pro_monthly", 900, "month"),
            { ...plan("pro_max_monthly", 2900, "month"), name: "Pro Max" },
            { ...plan("ultra_monthly", 9900, "month"), name: "Ultra" },
          ],
        },
      };
    if (path === "/billing/me")
      return {
        data: {
          enabled: mocks.enabled,
          entitlements: mocks.premium ? [{ id: "e", key: "premium_badge", quantity: 1 }] : [],
        },
      };
    return { data: null };
  });
});

const fire = (reason: string) =>
  act(() => {
    window.dispatchEvent(
      new CustomEvent("rap:upgrade", { detail: { reason, message: "You've used your 30 free applications." } }),
    );
  });

describe("upgrade sheet", () => {
  it("opens on the weekly application limit with the catalogue price and one checkout CTA", async () => {
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign }, writable: true });
    render(<UpgradeSheet />);
    expect(screen.queryByTestId("upgrade-sheet")).toBeNull();
    fire("APPLICATION_LIMIT");
    expect(await screen.findByText("You've used this week's free applications")).toBeInTheDocument();
    expect(await screen.findByTestId("upgrade-price")).toHaveTextContent("€9 / month");
    expect(screen.queryByText(/year|trial/)).toBeNull();
    expect(mocks.post).toHaveBeenCalledWith("/analytics/events", {
      event_name: "upgrade_prompt_shown",
      properties: { source: "APPLICATION_LIMIT" },
    });
    const ctas = screen.getAllByRole("button", { name: "Get Pro" });
    expect(ctas).toHaveLength(1);
    fireEvent.click(ctas[0]);
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/billing/checkout", { plan: "pro_monthly", subject_id: undefined }),
    );
    expect(mocks.post).toHaveBeenCalledWith(
      "/analytics/events",
      expect.objectContaining({ event_name: "checkout_started" }),
    );
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.example/s"));
  });

  it("names the AI allowance when AI calls run out", async () => {
    render(<UpgradeSheet />);
    fire("AI_ALLOWANCE_USED");
    expect(await screen.findByText("You've used this week's free AI call")).toBeInTheDocument();
  });

  it("offers Pro Max when hiring needs a plan", async () => {
    render(<UpgradeSheet />);
    fire("HIRE_REQUIRED");
    expect(await screen.findByText("Hiring needs Pro Max or Ultra")).toBeInTheDocument();
    expect(await screen.findByTestId("upgrade-price")).toHaveTextContent("€29 / month");
    fireEvent.click(screen.getByRole("button", { name: "Get Pro Max" }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/billing/checkout", { plan: "pro_max_monthly", subject_id: undefined }),
    );
  });

  it.each(["HIRE_PRO_REQUIRED", "JOB_LIMIT"])("offers Ultra for %s", async (reason) => {
    render(<UpgradeSheet />);
    fire(reason);
    expect(await screen.findByTestId("upgrade-price")).toHaveTextContent("€99 / month");
    expect(screen.getByRole("button", { name: "Get Ultra" })).toBeInTheDocument();
  });

  it("shows launch access and offers no checkout while billing is off", async () => {
    mocks.catalogOn = false;
    render(<UpgradeSheet />);
    fire("HIRE_REQUIRED");
    expect(await screen.findByText(/Free during launch/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Get / })).toBeNull();
    mocks.catalogOn = true;
  });

  it("sends members without a seat to the owner instead of checkout", async () => {
    render(<UpgradeSheet />);
    fire("NO_SEAT");
    expect(await screen.findByText("No free seat on your organization's plan")).toBeInTheDocument();
    expect(screen.getByText(/owner can add seats/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Get / })).toBeNull();
  });
});

describe("premium entry", () => {
  it("shows Try Premium to free members", async () => {
    mocks.premium = false;
    render(<PremiumEntry where="account_menu" />);
    expect(await screen.findByTestId("try-premium")).toHaveAttribute("href", "/upgrade");
  });

  it("shows the Pro badge to paying members", async () => {
    mocks.premium = true;
    render(<PremiumEntry where="account_menu" />);
    expect(await screen.findByTestId("premium-badge")).toHaveTextContent("Pro");
    mocks.premium = false;
  });

  it("shows nothing while billing is off", async () => {
    mocks.enabled = false;
    const { container } = render(<PremiumEntry where="account_menu" />);
    await waitFor(() => expect(mocks.get).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
    mocks.enabled = true;
  });
});

it("dismisses a limit on route change", async () => {
  mocks.catalogOn = false;
  render(<UpgradeSheet />);
  fire("AI_ALLOWANCE_USED");
  expect(await screen.findByText("Plans during launch")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Get Pro" })).toBeNull();
  fireEvent(window, new Event("hashchange"));
  expect(screen.queryByTestId("upgrade-sheet")).toBeNull();
});
