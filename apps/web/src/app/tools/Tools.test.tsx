import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { keywords, review } from "./checks";
import { SalaryTool, TextTool } from "./Tools";
import { staticSitemap } from "@/lib/sitemaps";
import { tools } from "./catalogue";
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null }) }));
it("checks all seven signals and ranks whole terms", () => {
  expect(keywords("the SQL and sql React")).toEqual([
    ["sql", 2],
    ["react", 1],
  ]);
  const full =
    "Education\nTechnical Skills: Python\nWork experience\nme@example.org\nBuilt and led sales up 20%. " +
    "Python systems. ".repeat(120);
  expect(review(full, "Python sales")).toMatchObject({ score: 100 });
  expect(review(full, "Java").checks.at(-1)?.points).toBe(0);
  expect(review("nothing", "").checks).toHaveLength(6);
  for (const t of tools) expect(staticSitemap()).toContain("/tools/" + t.slug);
});
it("shares only a score and preserves the import destination", () => {
  render(<TextTool resume />);
  fireEvent.change(screen.getByLabelText("Resume text"), { target: { value: "private@example.com" } });
  fireEvent.click(screen.getByText("Share result"));
  expect(screen.getByText("Email").getAttribute("href")).not.toContain("private");
  const cta = screen.getByText("Create a free profile from this resume");
  cta.addEventListener("click", (e) => e.preventDefault());
  fireEvent.click(cta);
  expect(sessionStorage.getItem("rap-return-to")).toBe("onboarding/resume");
});
it("filters small salary samples and links to the selected location", () => {
  const group = { count: 5, currency: "EUR", period: "month" as const, median: 4500 };
  render(<SalaryTool groups={{ frontend: [{ ...group, count: 4 }], "frontend/germany": [group] }} />);
  expect(screen.queryByText(/4,500/)).toBeNull();
  fireEvent.change(screen.getByLabelText("Location"), { target: { value: "germany" } });
  expect(screen.getByText(/4,500 EUR per month/)).toBeTruthy();
  fireEvent.click(screen.getByText("Share result"));
  expect(screen.getByText("Email").getAttribute("href")).not.toContain("undefined");
  expect(screen.getByText(/Browse matching/)).toHaveAttribute("href", "/remote-jobs/frontend/in/germany");
});
it("does not put extracted terms in email", () => {
  render(<TextTool resume={false} />);
  fireEvent.change(screen.getByLabelText("Job description"), { target: { value: "privateword privateword" } });
  fireEvent.click(screen.getByText("Share result"));
  expect(screen.getByText("Email").getAttribute("href")).not.toContain("privateword");
});

it("only credits section headings and handles large unbroken input", () => {
  const checks = review("My experience in education helped me build skills.\n" + "a".repeat(59000), "").checks;
  expect(checks[0].points).toBe(0);
  expect(checks[1].points).toBe(0);
});
it("withholds the previous score after a failed replacement until text is reviewed", async () => {
  render(<TextTool resume />);
  const field = screen.getByLabelText("Resume text");
  fireEvent.change(field, { target: { value: "Skills" } });
  expect(screen.getByText("Share result")).toBeVisible();
  fireEvent.change(screen.getByLabelText(/Choose a PDF/), { target: { files: [new File([""], "bad.txt")] } });
  expect(await screen.findByText(/Couldn’t read this file/)).toBeVisible();
  expect(screen.queryByText("Share result")).toBeNull();
  expect(field).toHaveValue("Skills");
  fireEvent.change(field, { target: { value: "Skills: SQL" } });
  expect(screen.getByText("Share result")).toBeVisible();
});

it("has an index page at /tools that links every tool", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { default: ToolsIndex } = await import("./page");
  const html = renderToStaticMarkup(<ToolsIndex />);
  expect(html).toContain("Free career tools");
  for (const t of tools) expect(html).toContain(`href="/tools/${t.slug}"`);
  expect(staticSitemap()).toContain("/tools");
});
