import { expect, test } from "@playwright/test";
import { API, signIn, signUp, unique } from "./support";

const tabs = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Main navigation" });

test("visitors in the app get public discovery and a way in, not a fake account", async ({ page }) => {
  await page.goto("/#jobs");
  await expect(page).toHaveURL(/\/(#feed)?$|#jobs/);
  await expect(page.getByLabel("Search jobs")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Your account" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Inbox" })).toHaveCount(0);
  // The same five places as after joining; making something in them asks the visitor to sign in.
  for (const area of ["Home", "People", "Jobs", "Freelance", "Workplace"])
    await expect(tabs(page).getByRole("button", { name: area, exact: true })).toBeVisible();
  await tabs(page).getByRole("button", { name: "Workplace", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Workplace", level: 1 })).toBeVisible();
  await expect(tabs(page).getByRole("button", { name: "Workplace", exact: true })).toHaveAttribute("aria-current", "page");
  await tabs(page).getByRole("button", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(tabs(page).getByRole("link", { name: "Workplace", exact: true })).toBeVisible();
});

test("one member account sees every section, never admin", async ({ browser }) => {
  for (const as of ["professional", "organisation"] as const) {
    const page = await (await browser.newContext()).newPage();
    await signUp(page, { as, name: `Nav ${as}`, email: unique(`nav${as}`) });
    for (const area of ["Home", "People", "Jobs", "Freelance", "Workplace"])
      await expect(tabs(page).getByRole("button", { name: area, exact: true })).toBeVisible();
    for (const tool of [/^Inbox/, /^Notifications/])
      await expect(page.getByRole("banner").getByRole("button", { name: tool })).toBeVisible();
    // Administration lives in the separate staff console.
    await expect(tabs(page).getByRole("button", { name: "Admin" })).toHaveCount(0);
  }
});

test("signing in returns you to the page you were on", async ({ browser, request }) => {
  const baseURL = test.info().project.use.baseURL;
  const email = unique("returner");
  const first = await (await browser.newContext({ baseURL })).newPage();
  await signUp(first, { as: "professional", name: "Re Turner", email });

  const jobs = await (await request.get(`${API}/api/v1/jobs?limit=1`)).json();
  test.skip(!jobs.length, "needs at least one job in the stack");
  const visitor = await (await browser.newContext({ baseURL })).newPage();
  await visitor.goto(`/#jobdetail/${jobs[0].id}`);
  await visitor.locator(".rap-auth-link", { hasText: "Log in" }).click();
  await signIn(visitor, email, { navigate: false });
  await expect(visitor).toHaveURL(new RegExp(`#jobdetail/${jobs[0].id}$`));
});

test("jobs have public, crawlable pages and unknown addresses are real 404s", async ({ request, page }) => {
  const jobs = await (await request.get(`${API}/api/v1/jobs?limit=1`)).json();
  test.skip(!jobs.length, "needs at least one job in the stack");
  const res = await request.get(`/jobs/${jobs[0].id}`);
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain(`<link rel="canonical"`);
  expect(html).toContain(jobs[0].title.replace(/&/g, "&amp;"));
  expect((await request.get("/jobs/00000000-0000-4000-8000-000000000000")).status()).toBe(404);
  expect((await request.get("/no-such-page-anywhere")).status()).toBe(404);
  // Public details remain readable; guests must register before applying.
  await page.goto(`/jobs/${jobs[0].id}`);
  await page.getByRole("link", { name: "Sign up to apply" }).click();
  await expect(page).toHaveURL(/#register$/);
  await expect(page.getByRole("heading", { name: "Create your account", exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("rap-return-to"))).toBe(`jobdetail/${jobs[0].id}`);
});
