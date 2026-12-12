import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const del = vi.fn();
const logout = vi.fn();
vi.mock("@/lib/api", () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    delete: (...a: unknown[]) => del(...a),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
  },
  extractErrorMessage: (e: { message?: string }, f: string) => e?.message || f,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "me", full_name: "Ada Lovelace", email: "ada@example.com", role: "ENGINEER" },
    updateUser: vi.fn(),
    logout,
  }),
}));
import { Settings } from "./rap_home";

const httpError = (status: number, message = "") => Object.assign(new Error(message), { response: { status } });

describe("Settings › Privacy", () => {
  beforeEach(() => {
    get.mockReset();
    del.mockReset();
    logout.mockReset();
  });

  it("a failed profile load offers a retry instead of claiming there is no profile", async () => {
    get.mockRejectedValueOnce(httpError(500));
    render(<Settings initial="Privacy" />);
    expect(await screen.findByText("We couldn’t load your profile settings")).toBeInTheDocument();
    expect(screen.queryByText(/Create your professional profile/)).not.toBeInTheDocument();
    get.mockResolvedValue({ data: { is_open_to_work: true, is_public: false } });
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("button", { name: "Save preferences" })).toBeInTheDocument();
  });

  it("a missing profile (404) invites the member to create one", async () => {
    get.mockRejectedValueOnce(httpError(404));
    render(<Settings initial="Privacy" />);
    expect(await screen.findByText(/Create your professional profile/)).toBeInTheDocument();
  });

  it("shows why an account can't be deleted inside the dialog", async () => {
    get.mockResolvedValue({ data: { is_open_to_work: true, is_public: true } });
    del.mockRejectedValue(httpError(409, "Settle your signed contracts first."));
    render(<Settings initial="Privacy" />);
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    const dialog = screen.getByRole("dialog", { name: "Delete your account?" });
    const confirm = within(dialog).getByRole("button", { name: "Type DELETE to continue" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete my account" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Settle your signed contracts first.");
    expect(logout).not.toHaveBeenCalled();
  });
});
