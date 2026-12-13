import { test, expect } from "@playwright/test";
import { signUp, unique, expectNoHorizontalOverflow } from "./support";

test("host creates, edits and cancels an event; RSVP persists after reload", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Event Host", email: unique("event-host") });
  await page.goto("/#events");
  await page.getByRole("button", { name: "Create event", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const title = `Community meetup ${Date.now()}`;
  await dialog.getByLabel("Event title").fill(title);
  await dialog.getByLabel("Starts", { exact: true }).fill("2030-06-20T10:00");
  await dialog.getByLabel("Place", { exact: true }).fill("Berlin");
  await dialog.getByLabel("Capacity (optional)").fill("2");
  await dialog.getByRole("button", { name: "Create event", exact: true }).click();
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: "Going ✓", exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Interested", exact: true }).click();
  await expect(card.getByRole("button", { name: "Interested ✓", exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Going", exact: true }).click();
  await expect(card.getByRole("button", { name: "Going ✓", exact: true })).toBeVisible();
  await page.reload();
  await expect(card.getByRole("button", { name: "Going ✓", exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Edit event", exact: true }).click();
  await dialog.getByLabel("Place", { exact: true }).fill("Hamburg");
  await dialog.getByRole("button", { name: "Save event", exact: true }).click();
  await expect(card.getByText("Hamburg", { exact: true })).toBeVisible();
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await expectNoHorizontalOverflow(page);
  }
  const notice = page.getByRole("status").filter({ hasText: "Event updated." });
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  const toastBox = await notice.getByRole("button", { name: "Dismiss" }).boundingBox();
  const navBox = await nav.boundingBox();
  expect(toastBox!.y + toastBox!.height).toBeLessThanOrEqual(navBox!.y);
  await notice.getByRole("button", { name: "Dismiss" }).click();
  await card.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await card.getByRole("button", { name: "Cancel event", exact: true }).click();
  await expect(card.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Going ✓", exact: true })).toBeDisabled();
});
