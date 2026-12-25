import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Lg } from "./rap_kit";

describe("Lg (organisation mark)", () => {
  it("uses the initials of the first two words", () => {
    const { container } = render(<Lg name="Kasha Nutrition" />);
    expect(container.querySelector("[data-ini]")).toHaveAttribute("data-ini", "KN");
  });
  it("shows an icon, not letters, before the organisation has a name", () => {
    const { container } = render(<Lg name="" />);
    expect(container.textContent).toBe("");
    expect(container.querySelector("svg")).not.toBeNull();
  });
});
