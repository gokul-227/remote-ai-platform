import { test, expect } from "@playwright/test";
import { apiAs, signUp, unique } from "./support";

test("setup asks what brings someone here, and the form can be deferred", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signUp(page, { as: "professional", name: "Profile Review", email: unique("setup-review") });
  await expect(page.getByRole("heading", { level: 1, name: "Welcome, Profile" })).toBeVisible();
  await page.getByRole("button", { name: /hire people/i }).click();
  await expect(page).toHaveURL(/#postjob$/);
  await page.goBack();
  await page.getByRole("button", { name: /find work/i }).click();
  await expect(page.getByLabel("Resume file")).toBeAttached();
  await page.getByRole("button", { name: "Set up later", exact: true }).click();
  await expect(page).toHaveURL(/#home$/);
  await expect(page.getByRole("heading", { name: "Get started" })).toBeVisible();
});

test("cleared profile details stay empty after saving and reloading", async ({ page, request }) => {
  await signUp(page, { as: "professional", name: "Profile Edit", email: unique("clear-profile") });
  await page.getByRole("button", { name: /find work/i }).click();
  // Folded away for a first profile; open by itself once a profile exists.
  await page.getByText("Headline, bio and experience").click();
  const details = [
    ["Professional headline", "Developer"],
    ["Primary role", "Engineer"],
    ["Location", "Berlin"],
    ["About you", "I build web applications."],
    ["Hourly rate (USD)", "37.5"],
    ["Timezone", "Europe/Berlin"],
  ];
  for (const clear of [false, true]) {
    for (const [label, value] of details) {
      const field = page.getByLabel(label, { exact: true });
      if (clear) await expect(field).toHaveValue(value);
      await field.fill(clear ? "" : value);
    }
    if (clear) await page.getByRole("button", { name: "Remove SQL" }).click();
    else await page.getByLabel("Add a skill").fill("SQL");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByRole("heading", { name: /ready to explore/i })).toBeVisible();
    await page.reload();
  }
  const profile = await apiAs(request, page, "get", "/engineers/me");
  expect(profile.ok()).toBeTruthy();
  expect(await profile.json()).toMatchObject({
    headline: null, primary_role: null, location: null, bio: null, skills: [],
    hourly_rate: null, timezone: null, is_public: false,
  });
  await expect(page.getByLabel("Timezone")).toHaveValue("");
  await expect(page.getByLabel("Hourly rate (USD)")).toHaveValue("");
});
