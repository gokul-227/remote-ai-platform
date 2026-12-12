import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Tabs } from "./rap_kit";

function Harness() {
  const [v, setV] = useState("About");
  return (
    <>
      <Tabs items={["About", "Experience", "Reviews"]} v={v} set={setV} label="Profile sections" />
      <p data-testid="shown">{v}</p>
    </>
  );
}

describe("Tabs", () => {
  it("exposes a labelled tablist with one selected tab and one tab stop", () => {
    render(<Harness />);
    expect(screen.getByRole("tablist", { name: "Profile sections" })).toBeInTheDocument();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
  });

  it("moves and selects with arrow keys, Home and End, wrapping at the ends", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("tab", { name: "About" }));
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Experience" })).toHaveFocus();
    expect(screen.getByTestId("shown")).toHaveTextContent("Experience");
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Reviews" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "About" })).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByTestId("shown")).toHaveTextContent("Reviews");
    await user.keyboard("{Home}");
    expect(screen.getByTestId("shown")).toHaveTextContent("About");
  });

  it("selects on click", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("tab", { name: "Reviews" }));
    expect(screen.getByTestId("shown")).toHaveTextContent("Reviews");
    expect(screen.getByRole("tab", { name: "Reviews" })).toHaveAttribute("tabindex", "0");
  });
});
