import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { HubTiles } from "./HubTiles";

const items = Array.from({ length: 14 }, (_, i) => ({ href: `/r${i}`, label: `Role ${i}`, name: `Remote Role ${i} jobs`, total: i }));

it("shows the busiest first, keeps every link on the page and folds the rest", () => {
  render(<HubTiles title="By role" icon="briefcase" more="More roles" items={items} />);
  const links = screen.getAllByRole("link", { hidden: true });
  expect(links).toHaveLength(14);
  expect(links[0]).toHaveAccessibleName("Remote Role 13 jobs (13)");
  expect(screen.getByText("More roles").closest("details")).not.toHaveAttribute("open");
});

it("shows no heading when there is nothing to list", () => {
  const { container } = render(<HubTiles title="By role" icon="briefcase" items={[]} />);
  expect(container).toBeEmptyDOMElement();
});
