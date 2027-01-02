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
  await expect(page.getByRole("heading", { level: 1, name: "Docs", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New document", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Open Navigation DOC", exact: true }).click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Navigation DOC");
  for (const [route, title, file] of [
    ["sheets", "Sheets", "SHEET"],
    ["slides", "Slides", "SLIDES"],
    ["docs", "Docs", "DOC"],
  ]) {
    await page.goto(`/#${route}`);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: `Open Navigation ${file}`, exact: true })).toBeVisible();
    await expect(page.getByLabel("Title", { exact: true })).toHaveCount(0);
  }
  await page.goto("/#backlog");
  await expect(page.getByRole("heading", { level: 1, name: "Backlog", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create sprint", exact: true }).first()).toBeVisible();
  await page.goto("/#timeline");
  await expect(page.getByRole("heading", { level: 1, name: "Timeline", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create sprint", exact: true })).toHaveCount(0);
  // Projects opens the board of the project you already have.
  await page.goto("/#projects");
  await expect(page.getByRole("heading", { level: 1, name: "Board", exact: true })).toBeVisible();
});

test("a task search link opens the exact work item and survives reload", async ({ page, request }) => {
  await signUp(page, { as: "professional", name: "Board Reviewer", email: unique("task-search") });
  const board = await apiAs(request, page, "post", "/projects", {
    title: "Delivery plan",
    description: "Navigation verification",
  });
  expect(board.ok()).toBeTruthy();
  const project = await board.json();
  const title = "Reconcile shipment manifest";
  const today = new Date();
  const deadline = new Date(today.getFullYear(), today.getMonth(), 15, 12).toISOString();
  const created = await apiAs(request, page, "post", "/projects/tasks", { project_id: project.id, title, deadline });
  expect(created.ok()).toBeTruthy();
  const task = await created.json();
  const results = await apiAs(request, page, "get", "/search?q=manifest");
  expect(results.ok()).toBeTruthy();
  const hit = (await results.json()).tasks.find((row: { id: string }) => row.id === task.id);
  expect(hit.route).toBe(`#projects/${project.id}?item=${task.id}`);
  await page.goto("/" + hit.route);
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toBeVisible();
  await page.reload();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/item=/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("navigation", { name: "Project views" }).getByRole("button", { name: /Calendar/ }).click();
  const agenda = page.getByRole("list", { name: "Tasks due this month" });
  await agenda.getByRole("button", { name: new RegExp(title) }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("navigation", { name: "Project views" }).getByRole("button", { name: "Activity" }).click();
  const activity = page.getByRole("region", { name: "Activity" });
  await expect(activity.getByRole("heading", { name: "Today" })).toBeVisible();
  await activity.getByRole("button", { name: title }).first().click();
  await expect(dialog).toBeVisible();
});
