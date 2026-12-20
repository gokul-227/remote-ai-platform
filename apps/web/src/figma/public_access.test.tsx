import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AuthFlow } from "./rap_auth";

const providers = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ login: vi.fn() }) }));
vi.mock("@/lib/supabase", () => ({ enabledOAuthProviders: providers }));
vi.mock("@/lib/workos", () => ({ WORKOS_ENABLED: false }));

it("keeps email available while checking sign-in options and hides the divider when there are none", async () => {
  providers.mockResolvedValueOnce([]);
  const go = vi.fn();
  render(<AuthFlow route="login" go={go} />);
  expect(screen.getByRole("link", { name: "Remote AI Platform home" })).toHaveAttribute("href", "#main");
  expect(screen.getByRole("status")).toHaveTextContent("Checking sign-in options");
  expect(screen.getByRole("button", { name: "Email me a sign-in code" })).toBeEnabled();
  await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
  expect(screen.queryByText("or use an email code")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /New here/ }));
  expect(go).toHaveBeenCalledWith("register");
});

it("explains provider discovery failures and keeps registration available", async () => {
  providers.mockResolvedValueOnce(null);
  render(<AuthFlow route="register" go={vi.fn()} />);
  expect(await screen.findByText(/couldn’t check which options/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Email me a sign-up code" })).toBeEnabled();
});

it("confirms deletion when returning from the delete dialog", async () => {
  providers.mockResolvedValueOnce([]);
  const original = window.location.href;
  try {
    window.history.replaceState(null, "", "#login/deleted");
    render(<AuthFlow route="login" go={vi.fn()} />);
    await waitFor(() => expect(screen.queryByText(/Checking sign-in options/)).toBeNull());
    expect(screen.getByText("Your account has been deleted.")).toBeVisible();
  } finally {
    window.history.replaceState(null, "", original);
  }
});
