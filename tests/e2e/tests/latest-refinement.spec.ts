import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { API, signUp, unique } from "./support";

// Deliberately opt-in: these full-screen audits run against the isolated stack.
const routes = [
  "home",
  "feed",
  "notifications",
  "assistant",
  "profile",
  "network",
  "invitations",
  "suggestions",
  "engineers",
  "companies",
  "coprofile",
  "messenger",
  "channels",
  "groups",
  "events",
  "meetings",
  "calls",
  "jobs",
  "recs",
  "saved",
  "applications",
  "onboarding",
  "dash",
  "postjob",
  "cojobs",
  "candidates",
  "codash",
  "ride",
  "work",
  "freelancework",
  "talent",
  "taskmarket",
  "contracts",
  "submissions",
  "worklog",
  "earnings",
  "reviews",
  "workspace",
  "projects",
  "backlog",
  "timeline",
  "docs",
  "sheets",
  "slides",
  "files",
  "repos",
  "quality",
  "browser",
  "settings",
  "billing",
  "security",
  "notifysettings",
  "privacydata",
  "apps",
  "help",
  "support",
  "search",
];

for (const theme of ["light", "dark"] as const) {
  test(`latest Claude refinements: every member screen in ${theme}`, async ({ page, request }, info) => {
    test.skip(!process.env.REFINEMENT_AUDIT, "Set REFINEMENT_AUDIT for the full isolated screen audit");
    test.setTimeout(600_000);
    expect(["localhost", "127.0.0.1"].includes(new URL(API).hostname)).toBe(true);
    await expect.poll(async () => (await request.get(`${API}/health/live`)).status()).toBe(200);
    await page.emulateMedia({ colorScheme: theme });
    await signUp(page, { as: "professional", name: "Refinement Reviewer", email: unique(`refinement-${theme}`) });
    const findings: string[] = [];
    const evidence: { route: string; width: number; text: string }[] = [];
    let errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const route of routes) {
        errors = [];
        await page.goto(`/#${route}`);
        const content = page.locator(".rap-content");
        await expect(content.getByRole("heading").first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        const text = await content.innerText();
        evidence.push({ route, width, text: text.slice(0, 600) });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (overflow > 1) findings.push(`${route}@${width}: horizontal overflow ${overflow}px`);
        for (const error of errors) findings.push(`${route}@${width}: ${error}`);
        const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        for (const violation of result.violations.filter((v) => v.impact === "serious" || v.impact === "critical")) {
          findings.push(`${route}@${width}: ${violation.id}: ${violation.nodes[0]?.target.join(" ")}`);
        }
        await page.screenshot({ path: info.outputPath(`${route}-${width}.png`) });
      }
    }
    writeFileSync(info.outputPath("screen-evidence.json"), JSON.stringify({ theme, evidence, findings }, null, 2));
    expect(findings).toEqual([]);
  });
}
