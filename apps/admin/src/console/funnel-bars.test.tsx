import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { FunnelBars, MoreInfo } from "./kit";

afterEach(cleanup);

it("draws one row per step with the share kept from the previous step", () => {
  const { container } = render(
    <FunnelBars
      label="Funnel"
      steps={[
        { key: "a", label: "Signed up", value: 200, unit: "members" },
        { key: "b", label: "Activated", value: 50, unit: "members" },
      ]}
    />,
  );
  expect(screen.getByRole("list", { name: "Funnel" }).children).toHaveLength(2);
  expect(screen.getByTitle("25% of previous step").textContent).toBe("25% of previous step");
  const rows = container.querySelectorAll<HTMLElement>(".funnel-viz li");
  expect(rows[0].style.getPropertyValue("--w")).toBe("100%");
  expect(rows[1].style.getPropertyValue("--w")).toBe("25%");
});

it("never compares steps counted in different units or invents a figure", () => {
  const { container } = render(
    <FunnelBars
      label="Funnel"
      steps={[
        { key: "v", label: "Visits", value: 900, unit: "visits" },
        { key: "s", label: "Sign-ups", value: 40, unit: "members" },
        { key: "r", label: "Returning", value: null, unit: "members" },
      ]}
    />,
  );
  expect(container.querySelector(".funnel-kept")).toBeNull();
  const last = container.querySelectorAll<HTMLElement>(".funnel-viz li")[2];
  expect(last.querySelector(".funnel-figure")!.textContent).toBe("–");
  expect(last.style.getPropertyValue("--w")).toBe("0%");
});

it("keeps the counting note behind a labelled switch", () => {
  render(<MoreInfo>Counted once a day.</MoreInfo>);
  expect(screen.getByText("How this is counted").tagName).toBe("SUMMARY");
  expect(screen.getByText("Counted once a day.").closest("details")!.open).toBe(false);
});

it("rings each switched-on service in its state colour and names the working share", async () => {
  const { HealthRing } = await import("./modules");
  const { container } = render(
    <HealthRing
      h={{
        overall_status: "DEGRADED",
        services: [
          { service: "database", status: "OPERATIONAL", latency_ms: 3, details: null },
          { service: "email", status: "DEGRADED", latency_ms: 900, details: null },
          { service: "old_auth", status: "DISABLED", latency_ms: null, details: null },
        ],
      }}
    />,
  );
  expect(screen.getByRole("img", { name: "1 of 2 services working" })).toBeTruthy();
  expect([...container.querySelectorAll(".health-ring-seg")].map((c) => c.getAttribute("class"))).toEqual([
    "health-ring-seg ok",
    "health-ring-seg warn",
  ]);
});
