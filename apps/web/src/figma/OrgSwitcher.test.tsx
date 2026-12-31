import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { get: mocks.get }, ACTIVE_ORG_KEY: "rap-active-org" }));
import { OrgSwitcher } from "./OrgSwitcher";

const m = (id: string, name: string, role = "recruiter", extra = {}) => ({
  role,
  status: "active",
  organisation: { id, name, ...extra },
});

beforeEach(() => {
  localStorage.clear();
  mocks.get.mockReset();
});

describe("Organisation switcher", () => {
  it("lists only organisations the member can hire for and stores the choice", async () => {
    mocks.get.mockResolvedValue({
      data: [
        m("a", "Alpha", "owner"),
        m("b", "Beta"),
        m("c", "Gamma", "member"),
        m("p", "Me", "owner", { is_personal: true }),
      ],
    });
    const reload = vi.fn();
    render(<OrgSwitcher reload={reload} />);
    const select = (await screen.findByLabelText("Acting for")) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(["Alpha", "Beta"]);
    fireEvent.change(select, { target: { value: "b" } });
    expect(localStorage.getItem("rap-active-org")).toBe("b");
    expect(reload).toHaveBeenCalled();
  });

  it("fetches memberships once when used without a reload prop (no refetch loop)", async () => {
    mocks.get.mockResolvedValue({ data: [m("a", "Alpha", "owner"), m("b", "Beta")] });
    render(<OrgSwitcher />);
    await screen.findByLabelText("Acting for");
    await new Promise((r) => setTimeout(r, 50));
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("is hidden for one organisation and forgets a choice that is no longer allowed", async () => {
    localStorage.setItem("rap-active-org", "gone");
    mocks.get.mockResolvedValue({ data: [m("a", "Alpha", "owner")] });
    const reload = vi.fn();
    render(<OrgSwitcher reload={reload} />);
    await vi.waitFor(() => expect(localStorage.getItem("rap-active-org")).toBeNull());
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Acting for")).not.toBeInTheDocument();
  });
});
