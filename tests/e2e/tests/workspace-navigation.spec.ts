import { expect, test } from "@playwright/test";
import { apiAs, signUp, unique } from "./support";

test("planning destinations and Office libraries open distinct views after editing a file", async ({
  page,
  request,
}) => {
  await signUp(page, { as: "professional", name: "Navigation Reviewer", email: unique("workspace-navigation") });
  expect((await apiAs(request, page, "post", "/companies/me", { name: "Navigation Team" })).status()).toBe(201);
  expect(
    (
      await apiAs(request, page, "post", "/projects", {
        title: "Delivery plan",
        description: "Navigation verification",
      })
    ).status(),
  ).toBe(201);
  for (const kind of ["DOC", "SHEET", "SLIDES"]) {
    expect((await apiAs(request, page, "post", "/documents", { kind, title: `Navigation ${kind}` })).status()).toBe(
      201,
    );
  }
  await page.goto("/#docs");
  await expect(page.getByRole("heading", { level: 1, name: "Documents", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New document", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Open Navigation DOC", exact: true }).click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Navigation DOC");
  for (const [route, title, file] of [
    ["sheets", "Spreadsheets", "SHEET"],
    ["slides", "Presentations", "SLIDES"],
    ["docs", "Documents", "DOC"],
  ]) {
    await page.goto(`/#${route}`);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: `Open Navigation ${file}`, exact: true })).toBeVisible();
    await expect(page.getByLabel("Title", { exact: true })).toHaveCount(0);
  }
  await page.goto("/#backlog");
  await expect(page.getByRole("heading", { level: 1, name: "Backlog & sprints", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add sprint", exact: true }).first()).toBeVisible();
  await page.goto("/#timeline");
  await expect(page.getByRole("heading", { level: 1, name: "Timeline", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add sprint", exact: true })).toHaveCount(0);
  await page.goto("/#projects");
  await expect(page.getByRole("heading", { level: 1, name: "Boards", exact: true })).toBeVisible();
});
