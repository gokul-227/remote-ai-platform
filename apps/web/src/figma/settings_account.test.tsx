import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const del = vi.fn();
const patch = vi.fn();
const put = vi.fn();
const logout = vi.fn();
vi.mock("@/lib/api", () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    delete: (...a: unknown[]) => del(...a),
    post: vi.fn(),
    put: (...a: unknown[]) => put(...a),
    patch: (...a: unknown[]) => patch(...a),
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
    get.mockImplementation((path: string) =>
      path === "/auth/me" ? Promise.resolve({ data: { listed_in_directory: true } }) : Promise.reject(httpError(500)),
    );
    render(<Settings initial="Privacy" />);
    expect(await screen.findByText("We couldn’t load your profile settings")).toBeInTheDocument();
    expect(screen.queryByText(/Create your professional profile/)).not.toBeInTheDocument();
    get.mockResolvedValue({ data: { is_open_to_work: true, is_public: false } });
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    const open = await screen.findByRole("checkbox", { name: "Open to work" });
    expect(open).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Show my profile publicly" })).not.toBeChecked();
  });

  it("a missing profile (404) invites the member to create one", async () => {
    get.mockImplementation((path: string) =>
      path === "/auth/me" ? Promise.resolve({ data: { listed_in_directory: true } }) : Promise.reject(httpError(404)),
    );
    render(<Settings initial="Privacy" />);
    expect(await screen.findByText(/Create your professional profile/)).toBeInTheDocument();
  });

  it("saves a switch at once, and puts it back when saving fails", async () => {
    get.mockResolvedValue({ data: { is_open_to_work: true, is_public: true, listed_in_directory: true } });
    put.mockResolvedValueOnce({}).mockRejectedValueOnce(httpError(500));
    render(<Settings initial="Privacy" />);
    const pub = await screen.findByRole("checkbox", { name: "Show my profile publicly" });
    await waitFor(() => expect(pub).toBeChecked());
    fireEvent.click(pub);
    expect(await screen.findByText("Saved. Your profile is hidden.")).toBeInTheDocument();
    expect(put).toHaveBeenLastCalledWith("/engineers/me", { is_open_to_work: true, is_public: false });
    const open = screen.getByRole("checkbox", { name: "Open to work" });
    fireEvent.click(open);
    await waitFor(() => expect(put).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(open).toBeChecked());
  });

  it("lets a member leave the member list, with or without a profile", async () => {
    get.mockImplementation((path: string) =>
      path === "/auth/me" ? Promise.resolve({ data: { listed_in_directory: true } }) : Promise.reject(httpError(404)),
    );
    patch.mockResolvedValue({ data: { listed_in_directory: false } });
    render(<Settings initial="Privacy" />);
    const box = await screen.findByRole("checkbox", { name: /Show me in the member list/ });
    await waitFor(() => expect(box).toBeChecked());
    fireEvent.click(box);
    expect(await screen.findByText("Saved. You are no longer listed.")).toBeInTheDocument();
    expect(patch).toHaveBeenCalledWith("/auth/me", { listed_in_directory: false });
    expect(box).not.toBeChecked();
  });

  it("shows why an account can't be deleted inside the dialog", async () => {
    get.mockResolvedValue({ data: { is_open_to_work: true, is_public: true } });
    del.mockRejectedValue(httpError(409, "Settle your signed contracts first."));
    render(<Settings initial="Privacy" />);
    fireEvent.click(screen.getByRole("button", { name: /^Delete my account/ }));
    const dialog = screen.getByRole("dialog", { name: "Delete your account?" });
    const confirm = within(dialog).getByRole("button", { name: "Type DELETE to continue" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete my account" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Settle your signed contracts first.");
    expect(logout).not.toHaveBeenCalled();
  });
});
