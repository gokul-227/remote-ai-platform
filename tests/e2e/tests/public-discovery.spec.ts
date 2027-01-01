import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expectNoHorizontalOverflow, signUp, unique } from "./support";

const JOB_ID = "72dc0e59-c37c-41bc-8b1e-fd5acc13ba13";
const SOURCE_URL = "https://employer.example/jobs/remote-analyst";

// Check actual crawler-visible HTML independently of client hydration.
test("homepage discovery and signup links render without JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find your next remote job.");
    await expect(page.getByRole("link", { name: "Create your free account", exact: true })).toHaveAttribute(
      "href",
      /^\/?#register$/,
    );
    await expect(page.getByRole("link", { name: "All remote jobs", exact: true }).first()).toHaveAttribute(
      "href",
      "/remote-jobs",
    );
    await expect(page.getByRole("link", { name: "Remote jobs by country", exact: true }).first()).toHaveAttribute(
      "href",
      "/remote-jobs/in",
    );
    await expect(page.getByRole("link", { name: "Remote AI Platform home", exact: true }).first()).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
  } finally {
    await context.close();
  }
});

test("homepage signup opens the real registration form and back returns to discovery", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Create your free account", exact: true }).click();
  await expect(page).toHaveURL(/\/#register$/);
  await expect(page.getByRole("heading", { name: "Create your account", exact: true })).toBeVisible();
  await expect(page.getByLabel("Full name", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find your next remote job.");
  // The page also offers "Sign in" next to the sign-up card; the header link is the one under test.
  await page.getByRole("banner").getByRole("link", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome back", exact: true })).toBeVisible();
});

test("public discovery fits narrow phones through desktop widths", async ({ page }) => {
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expect(page.getByRole("link", { name: "Create account", exact: true })).toBeVisible();
  }
});

test("an unsigned imported-job application requires signup without opening the source", async ({ page, context }) => {
  await page.route(`**/api/v1/jobs/${JOB_ID}*`, (route) =>
    route.fulfill({
      json: {
        id: JOB_ID,
        title: "Remote Data Analyst",
        company_name: "Example Employer",
        description: "Analyse research data for a distributed team.",
        source: "ARBEITNOW",
        external_url: SOURCE_URL,
        company_id: null,
        location: "Remote (Germany)",
        is_remote: true,
        job_type: "full_time",
        skills: ["SQL"],
        expired_at: null,
      },
    }),
  );
  await page.goto(`/#jobdetail/${JOB_ID}`);
  await expect(page.getByRole("heading", { name: "Remote Data Analyst", exact: true })).toBeVisible();
  await expect(page.locator(`a[href="${SOURCE_URL}"]`)).toHaveCount(0);
  await page.getByRole("button", { name: "Sign up to apply", exact: true }).click();
  await expect(page).toHaveURL(/#register$/);
  await expect(page.getByRole("heading", { name: "Create your account", exact: true })).toBeVisible();
  expect(context.pages()).toHaveLength(1);
  expect(await page.evaluate(() => sessionStorage.getItem("rap-return-to"))).toBe(`jobdetail/${JOB_ID}`);
});

test("returning signed-in members retain their workspace on the root address", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Discovery Member", email: unique("discovery") });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Your account", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create your free account", exact: true })).toHaveCount(0);
});

test("homepage has no serious or critical WCAG AA violations", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(serious.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
});

// A blocked site must keep its own origin/CSP rather than being fetched and
// rewritten through our API under the platform's trusted origin.
test("project demo preview uses the original HTTPS origin without a backend proxy", async ({ page, context }) => {
  await signUp(page, { as: "professional", name: "Demo Reviewer", email: unique("demo-reviewer") });
  const previewUrl = "https://demo.example.com/project";
  await context.route("https://demo.example.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Owned project demo</h1>",
    }),
  );
  const proxyRequests: string[] = [];
  page.on("request", (request) => {
    if (/\/api\/v1\/browser\/(?:proxy|fetch)/.test(request.url())) proxyRequests.push(request.url());
  });
  await page.goto("/#browser");
  await page.getByLabel("Address", { exact: true }).fill(previewUrl);
  await page.getByRole("button", { name: "Go", exact: true }).click();
  const frame = page.locator('iframe[title="Web page"]');
  await expect(frame).toHaveAttribute("src", previewUrl);
  await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-forms allow-popups");
  await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
  await expect(page.getByRole("link", { name: "Open in new tab", exact: true })).toHaveAttribute("href", previewUrl);
  await expect(page.getByText(/If the preview is blank or blocked/)).toBeVisible();
  expect(proxyRequests).toEqual([]);
});

test("location landing, trust pages and brand metadata render without JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    const response = await page.goto("/remote-jobs/in/europe");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Remote jobs in Europe");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/remote-jobs\/in\/europe$/);
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(ld.join("")).toContain('"BreadcrumbList"');
    const footer = page.getByRole("contentinfo");
    for (const name of ["Privacy", "Terms", "Security", "Service status"])
      await expect(footer.getByRole("link", { name, exact: true })).toBeVisible();
    expect((await page.goto("/remote-jobs/in/atlantis"))?.status()).toBe(404);
    expect((await page.goto("/trust"))?.status()).toBe(200);
    expect((await page.goto("/status"))?.status()).toBe(200);
    const manifest = await (await page.request.get("/manifest.webmanifest")).json();
    expect(manifest.theme_color).toBe("#0866FF"); // brand blue
    await page.goto("/");
    expect((await page.locator('script[type="application/ld+json"]').allTextContents()).join("")).toContain(
      '"WebSite"',
    );
  } finally {
    await context.close();
  }
});

test("signed-out pages stay light with a saved dark preference and dark device", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, colorScheme: "dark" });
  await context.addInitScript(() => localStorage.setItem("rap-theme", "dark"));
  try {
    const page = await context.newPage();
    for (const path of ["/", "/#register", "/#jobs"]) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      expect(await page.evaluate(() => localStorage.getItem("rap-theme"))).toBe("dark");
    }
  } finally {
    await context.close();
  }
});
