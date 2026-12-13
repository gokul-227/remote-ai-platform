import { expect, test } from "@playwright/test";
import { apiAs, OTP, promoteToAdmin, signUp, unique } from "./support";

// Design review helper (not part of CI): SHOWCASE_OUT=<dir> saves screenshots of the key screens
// (Home, Jobs, own profile, staff dashboard) at desktop and phone size in light and dark.
const OUT = process.env.SHOWCASE_OUT;
const ADMIN = process.env.E2E_ADMIN_BASE_URL;
const SIZES = [
  { n: "desktop", w: 1366, h: 900 },
  { n: "phone", w: 390, h: 844 },
];

async function shoot(page: import("@playwright/test").Page, name: string) {
  for (const theme of ["light", "dark"] as const) {
    if (name.endsWith("-settings")) {
      const radio = page.getByRole("radio", { name: theme === "light" ? /^Light/ : /^Dark/ });
      await radio.click();
      await expect(radio).toBeChecked();
      await page.evaluate(() => window.scrollTo(0, 0));
    } else {
      await page.evaluate((t) => {
        localStorage.setItem("rap-theme", t);
        document.documentElement.dataset.theme = t;
      }, theme);
    }
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/${name}-${theme}.png` });
  }
}

test("showcase key screens", async ({ page, request }) => {
  test.skip(!OUT, "Set SHOWCASE_OUT to save design screenshots");
  test.setTimeout(300_000);
  const email = unique("showcase");
  await signUp(page, { as: "professional", name: "Maya Fischer", email });
  await apiAs(request, page, "post", "/engineers/me", {
    headline: "Senior product designer",
    summary: "I design calm, accessible tools for remote teams.",
    skills: ["Figma", "Design systems", "Accessibility", "Prototyping"],
    location: "Berlin, Germany",
    is_public: true,
    is_open_to_work: true,
  });
  for (const size of SIZES) {
    await page.setViewportSize({ width: size.w, height: size.h });
    for (const r of ["home", "feed", "notifications", "messenger", "settings", "jobs", "profile", "network", "workspace"]) {
      await page.goto(`/#${r}`);
      await page.waitForTimeout(1500);
      await shoot(page, `${size.n}-${r}`);
    }
    await page.goto("/pricing");
    await page.waitForTimeout(1500);
    await shoot(page, `${size.n}-pricing`);
  }
  if (ADMIN) {
    promoteToAdmin(email);
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto(`${ADMIN}/`);
    await page.getByLabel("Work email").fill(email);
    await page.getByRole("button", { name: "Send code", exact: true }).click();
    await page.getByLabel("Code from the email").fill(OTP);
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    for (const r of ["overview", "users", "sources", "tickets"]) {
      await page.goto(`${ADMIN}/#${r}`);
      await page.waitForTimeout(1500);
      await shoot(page, `admin-${r}`);
    }
  }
});
