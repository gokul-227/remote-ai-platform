import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
const rows = [
  { skill: "fastapi", count: 2, endorsed_by_me: true },
  { skill: "aws", count: 0, endorsed_by_me: false },
];
vi.mock("./live", async (orig) => ({ ...(await orig<object>()), useApi: () => ({ data: rows, reload: vi.fn() }) }));
import { Endorsements } from "./rap_collab";

it("spells skills as the profile does and names the count", () => {
  render(<Endorsements userId="u1" canEndorse skills={["FastAPI", "AWS"]} />);
  expect(screen.getByText("FastAPI")).toBeTruthy();
  expect(screen.getByText("2 endorsements")).toBeTruthy();
  expect(screen.queryByText("0")).toBeNull();
  expect(screen.getByRole("button", { name: "Withdraw your endorsement of FastAPI" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "Endorse AWS" })).toBeTruthy();
});

it("shows every skill on your own profile, endorsed ones first, without buttons", () => {
  render(<Endorsements userId="u1" canEndorse={false} skills={["FastAPI", "AWS", "Go"]} />);
  expect(screen.getAllByRole("listitem").map((x) => x.textContent)).toEqual(["FastAPI2 endorsements", "AWS", "Go"]);
  expect(screen.queryByRole("button")).toBeNull();
});
