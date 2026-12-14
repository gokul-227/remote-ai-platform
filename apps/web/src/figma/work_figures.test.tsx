import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { WorkFigures } from "./WorkFigures";

describe("WorkFigures", () => {
  it("renders each figure, formats numbers and makes linked figures buttons", async () => {
    const open = vi.fn();
    render(
      <WorkFigures
        label="Hiring at a glance"
        items={[
          { icon: "briefcase", label: "Open jobs", value: 1200, tone: 0, onClick: open },
          { icon: "users", label: "Applicants", value: 3, tone: 1 },
        ]}
      />,
    );
    expect(screen.getByRole("group", { name: "Hiring at a glance" })).toBeInTheDocument();
    expect(screen.getByText("1,200")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Applicants/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Open jobs/ }));
    expect(open).toHaveBeenCalled();
  });
});
