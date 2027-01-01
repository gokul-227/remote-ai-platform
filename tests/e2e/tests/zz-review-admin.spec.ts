import { existsSync, mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { OTP, promoteToAdmin, signUp, unique } from "./support";

// Design review helper for the staff console (not part of CI). Needs REVIEW_OUT and E2E_ADMIN_BASE_URL.
const OUT = process.env.REVIEW_OUT;
const ADMIN = process.env.E2E_ADMIN_BASE_URL;
const STATE = `${OUT}/admin-state.json`;
const ROUTES = (
  process.env.REVIEW_ROUTES ||
  "overview,users,staff,companies,verifications,reports,decisions,restricted,jobs,sources,background,incidents,revenue,purchases,subscriptions,entitlements,prices,inventory,catalogue,backups,contracts,operations,portfolio,tickets,mytickets,resolved,ai,assistant,flags,integrations,announcements,status,deploy,usage,google,audit,security"
).split(",");
const SIZES = (process.env.REVIEW_SIZES || "1440x900,390x844").split(",").map((s) => s.split("x").map(Number));
const THEMES = (process.env.REVIEW_THEMES || "light").split(",");

test("staff console capture", async ({ browser }) => {
  test.skip(!OUT || !ADMIN, "Set REVIEW_OUT and E2E_ADMIN_BASE_URL to capture the console");
  test.setTimeout(1_800_000);
  mkdirSync(OUT!, { recursive: true });
  if (!existsSync(STATE)) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const email = unique("console-review");
    await signUp(page, { as: "professional", name: "Console Review", email });
    promoteToAdmin(email);
    await page.goto(`${ADMIN}/`);
    await page.screenshot({ path: `${OUT}/a-signin-1440-light.png` });
    await page.getByLabel("Work email").fill(email);
    await page.getByRole("button", { name: "Send code", exact: true }).click();
    await page.getByLabel("Code from the email").fill(OTP);
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible({ timeout: 20_000 });
    await context.storageState({ path: STATE });
    await context.close();
  }
  const found: string[] = [];
  for (const [width, height] of SIZES) {
    const context = await browser.newContext({ storageState: STATE, viewport: { width, height } });
    const page = await context.newPage();
    let errors: string[] = [];
    page.on("pageerror", (e) => errors.push("PAGE " + e.message.slice(0, 120)));
    page.on("response", (r) => {
      if (r.status() >= 400 && r.url().includes("/api/"))
        errors.push(
          `${r.status()} ${r
            .url()
            .replace(/^.*\/api\/v1/, "")
            .slice(0, 80)}`,
        );
    });
    for (const route of ROUTES) {
      errors = [];
      await page.goto(`${ADMIN}/#${route}`);
      await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(400);
      for (const theme of THEMES) {
        await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
        await page.waitForTimeout(400); // colour transitions finish before the capture
        await page.screenshot({ path: `${OUT}/a-${route}-${width}-${theme}.png` });
      }
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (over > 0) errors.push(`overflow ${over}`);
      if (errors.length) found.push(`${width} ${route}: ${[...new Set(errors)].join(" | ")}`);
    }
    await context.close();
  }
  console.log(found.join("\n") || "no errors");
});
