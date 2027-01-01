import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: { get: mocks.get, post: mocks.post, delete: mocks.delete },
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, fallback: string) =>
    e?.response?.data?.detail ?? fallback,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
import { DomainVerificationCard } from "./DomainVerification";

const base = {
  website_domain: "acme-example.com",
  verified_domain: null,
  domain_verified_at: null,
  pending: null,
  email_available: true,
};
const dns = {
  ...base,
  pending: {
    method: "dns",
    domain: "acme-example.com",
    record_name: "_rap-verify.acme-example.com",
    record_value: "rap-verify=abc",
    email: null,
    expires_at: "2027-01-01T00:00:00Z",
  },
};

beforeEach(() => {
  window.location.hash = "#coprofile";
  mocks.get.mockReset().mockResolvedValue({ data: base });
  mocks.post.mockReset();
});

describe("Domain verification", () => {
  it("shows the DNS record to add and checks it", async () => {
    mocks.post.mockResolvedValueOnce({ data: dns });
    render(<DomainVerificationCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Verify with a DNS record" }));
    expect(await screen.findByText("_rap-verify.acme-example.com")).toBeInTheDocument();
    expect(screen.getByText("rap-verify=abc")).toBeInTheDocument();
    mocks.post.mockResolvedValueOnce({ data: { ...base, verified_domain: "acme-example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Check now" }));
    expect(await screen.findByText("Domain confirmed")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenLastCalledWith("/companies/me/verify-domain/check");
  });

  it("confirms the emailed link from the address bar", async () => {
    window.location.hash = "#coprofile?verify_domain=tok123";
    mocks.post.mockResolvedValue({ data: { ...base, verified_domain: "acme-example.com" } });
    render(<DomainVerificationCard />);
    expect(await screen.findByText("Company email confirmed for acme-example.com.")).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledWith("/companies/verify-domain/confirm", { token: "tok123" });
    expect(window.location.hash).toBe("#coprofile");
  });

  it("offers email only when the server can send it", async () => {
    mocks.get.mockResolvedValue({ data: { ...base, email_available: false } });
    render(<DomainVerificationCard />);
    expect(await screen.findByRole("button", { name: "Verify with a DNS record" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Email a link" })).toBeNull();
  });
});
