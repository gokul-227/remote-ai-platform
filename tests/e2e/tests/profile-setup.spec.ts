import { test, expect } from "@playwright/test";
import { signUp, unique } from "./support";

test("manual setup skips resume, supports Back and can be deferred", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signUp(page, { as: "professional", name: "Profile Review", email: unique("setup-review") });
  const progress = page.getByRole("progressbar", { name: "Profile setup progress" });
  await expect(progress).toHaveAttribute("aria-valuenow", "0");
  await page.getByRole("button", { name: /Build it myself/ }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "33");
  await expect(page.getByRole("heading", { name: "Review your profile" })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "0");
  await page.getByRole("button", { name: /Start with your resume/ }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "25");
  await page.getByRole("button", { name: "Set up later", exact: true }).click();
  await expect(page).toHaveURL(/#home$/);
  await expect(page.getByRole("heading", { name: "Get started" })).toBeVisible();
});
