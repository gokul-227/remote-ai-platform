import { expect, test, type Page } from "@playwright/test";
import { expectNoHorizontalOverflow, OTP, unique } from "./support";

async function registerHere(page: Page) {
  await page.getByLabel("Full name").fill("Growth Journey");
  await page.getByLabel("Email address").fill(unique("growth"));
  await page.getByRole("button", { name: /email me a sign-up code/i }).click();
  await page.locator("#code").fill(OTP);
  await page.getByRole("button", { name: /verify/i }).click();
  await expect(page).toHaveURL(/#onboarding/, { timeout: 20_000 });
}

for (const width of [390, 1440]) {
  test(`anonymous career tools and first profile at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const leaks: string[] = [];
    page.on("request", (req) => {
      if ((req.url() + req.postData()).includes("resume-private-marker")) leaks.push(req.method());
    });
    for (const slug of ["salary-explorer", "job-keywords", "resume-checker"]) {
      await page.goto("/tools/" + slug);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", new RegExp("/tools/" + slug + "$"));
      await expectNoHorizontalOverflow(page);
    }
    await page.getByLabel("Resume text").fill("Experience\nBuilt projects for 80 users.\nresume-private-marker");
    await page.getByLabel(/Job description/).fill("Python SQL remote");
    await page.getByRole("button", { name: "Share result" }).click();
    await expect(page.getByRole("link", { name: "Email", exact: true })).not.toHaveAttribute("href", /marker|Python/);
    await expectNoHorizontalOverflow(page);
    await page.getByRole("link", { name: "Create a free profile from this resume" }).click();
    await registerHere(page);
    await expect(page).toHaveURL(/#onboarding\/resume$/);
    await expect(page.getByRole("button", { name: "Import with AI" })).toBeDisabled();
    await page.getByRole("button", { name: "Set up later", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Invite colleagues" })).toBeVisible();
    await page.getByRole("button", { name: "Share invite" }).click();
    await expect(page.getByText(/\/join\?ref=[\w-]{24}/)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    expect(leaks).toEqual([]);
  });
}

test("invited account appears only after registration", async ({ page, browser, baseURL }) => {
  await page.goto("/#register");
  await registerHere(page);
  await page.getByRole("button", { name: "Set up later", exact: true }).click();
  await page.goto("/#network");
  await expect(page.getByText("People you invited (0)")).toBeVisible();
  await page.getByRole("button", { name: "Share invite" }).click();
  const body = await page.getByText(/\/join\?ref=[\w-]{24}/).innerText();
  const invite = body.split("\n").at(-1)!;
  const guest = await browser.newPage({ baseURL });
  try {
    await guest.goto(invite);
    await guest.getByRole("link", { name: "Create a free account", exact: true }).first().click();
    await expect(guest).toHaveURL(/#register\/invite$/);
    await registerHere(guest);
    await page.reload();
    await expect(page.getByText("People you invited (1)")).toBeVisible();
  } finally {
    await guest.close();
  }
});
