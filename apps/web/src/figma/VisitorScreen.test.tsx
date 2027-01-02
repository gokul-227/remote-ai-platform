import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { MEMBER_ROUTES } from "./App";
import { FEATURE_HELP } from "./Explore";
import VisitorScreen from "./VisitorScreen";

it("explains every member tool to a visitor and leads to joining", () => {
  expect(Object.keys(MEMBER_ROUTES).filter((r) => !FEATURE_HELP[r])).toEqual([]);
  render(<VisitorScreen route="files" title="Files" />);
  expect(screen.getByRole("heading", { level: 1, name: "Files" })).toBeInTheDocument();
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Create free account" }));
  expect(window.location.hash).toBe("#register");
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
  expect(window.location.hash).toBe("#login");
});
