import { test, expect } from "@playwright/test";
import { signUp, unique, expectNoHorizontalOverflow } from "./support";

test("host creates, edits and cancels an event; RSVP persists after reload", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Event Host", email: unique("event-host") });
  await page.goto("/#events");
  await page.getByRole("button", { name: "Create event", exact: true }).first().click();
  await expect(page).toHaveURL(/#events\/new$/);
  const title = `Community meetup ${Date.now()}`;
  await page.getByLabel("Event title").fill(title);
  await page.getByLabel("Starts", { exact: true }).fill("2030-06-20T10:00");
  await page.getByRole("button", { name: "In person", exact: true }).click();
  await page.getByLabel("Place", { exact: true }).fill("Berlin");
  await page.getByLabel(/^Places/).fill("2");
  await page.getByRole("button", { name: "Create event", exact: true }).click();
  // The new event opens with the host already going.
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const going = page.getByRole("button", { name: /^(You’re going|I’m going)$/ });
  const maybe = page.getByRole("button", { name: "Maybe", exact: true });
  await expect(going).toHaveAttribute("aria-pressed", "true");
  await maybe.click();
  await expect(maybe).toHaveAttribute("aria-pressed", "true");
  await going.click();
  await expect(going).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(going).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Edit event", exact: true }).click();
  await page.getByLabel("Place", { exact: true }).fill("Hamburg");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByText("Hamburg", { exact: true })).toBeVisible();
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await expectNoHorizontalOverflow(page);
  }
  await page.getByRole("button", { name: "Cancel event", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel event", exact: true }).click();
  const notice = page.getByRole("status").filter({ hasText: "Event cancelled." });
  const toastBox = await notice.getByRole("button", { name: "Dismiss" }).boundingBox();
  const navBox = await page.getByRole("navigation", { name: "Mobile navigation" }).boundingBox();
  expect(toastBox!.y + toastBox!.height).toBeLessThanOrEqual(navBox!.y);
  await expect(page.getByText(/^Cancelled/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore event", exact: true })).toBeVisible();
});
