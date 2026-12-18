import { test, expect } from "@playwright/test";
import { apiAs, signUp, unique } from "./support";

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

test("cleared profile details stay empty after saving and reloading", async ({ page, request }) => {
  await signUp(page, { as: "professional", name: "Profile Edit", email: unique("clear-profile") });
  const details = [
    ["Professional headline", "Developer"],
    ["Primary role", "Engineer"],
    ["Location", "Berlin"],
    ["Skills, separated by commas", "SQL"],
    ["About you", "I build web applications."],
  ];
  for (const clear of [false, true]) {
    await page.getByRole("button", { name: /Build it myself/ }).click();
    for (const [label, value] of details) {
      const field = page.getByRole("textbox", { name: label, exact: true });
      if (clear) await expect(field).toHaveValue(value);
      await field.fill(clear ? "" : value);
    }
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Hourly rate (USD)").fill(clear ? "" : "37.5");
    await page.getByLabel("Timezone").fill(clear ? "" : "Europe/Berlin");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText(/ready to explore/i)).toBeVisible();
    await page.reload();
  }
  const profile = await apiAs(request, page, "get", "/engineers/me");
  expect(profile.ok()).toBeTruthy();
  expect(await profile.json()).toMatchObject({
    headline: null, primary_role: null, location: null, bio: null, skills: [],
    hourly_rate: null, timezone: null, is_public: false,
  });
  await page.getByRole("button", { name: /Build it myself/ }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByLabel("Timezone")).toHaveValue("");
  await expect(page.getByLabel("Hourly rate (USD)")).toHaveValue("");
});
