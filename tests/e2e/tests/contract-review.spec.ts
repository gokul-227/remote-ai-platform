import { expect, test } from "@playwright/test";
import { apiAs, signUp, unique } from "./support";

test("the shortlisted professional can open an organisation's offer and review scope before signing", async ({
  page,
  browser,
  request,
}) => {
  const title = "Illustration commission";
  const scope = "Prepare two illustrations for the design team.";
  await signUp(page, { as: "organisation", name: "Example Client", email: unique("contract-client") });
  expect((await apiAs(request, page, "post", "/companies/me", { name: "Example Studio" })).ok()).toBe(true);
  const job = await apiAs(request, page, "post", "/jobs", {
    title: "Illustrator",
    description: scope,
    job_type: "contract",
    skills: ["Illustration"],
    is_remote: true,
  });
  expect(job.status()).toBe(201);
  const worker = await browser.newPage();
  await signUp(worker, { as: "professional", name: "Example Illustrator", email: unique("contract-worker") });
  expect(
    (
      await apiAs(request, worker, "post", "/engineers/me", {
        headline: "Illustrator",
        skills: ["Illustration"],
      })
    ).ok(),
  ).toBe(true);
  const application = await apiAs(request, worker, "post", "/applications/jobs/" + (await job.json()).id, {});
  expect(application.status()).toBe(201);
  const statusUrl = "/applications/" + (await application.json()).id + "/status";
  for (const status of ["REVIEWING", "SHORTLISTED"]) {
    const change = await apiAs(request, page, "patch", statusUrl, { status });
    expect(change.status()).toBe(200);
  }
  await page.goto("/#contracts");
  await page.getByRole("button", { name: "New offer" }).click();
  await expect(page.getByLabel("Professional").getByRole("option", { name: /Example Illustrator/ })).toHaveCount(1);
  await page.getByLabel("Professional").selectOption({ index: 1 });
  await page.getByLabel("Contract title").fill(title);
  await page.getByLabel("Scope of work").fill(scope);
  await page.getByRole("spinbutton", { name: "Price", exact: true }).fill("400");
  await page.getByRole("button", { name: "Sign and send offer" }).click();
  await expect(page.getByRole("heading", { name: "Waiting for Example Illustrator to sign" })).toBeVisible();
  await worker.goto("/#contracts");
  await worker.getByRole("button", { name: new RegExp(title) }).click();
  await expect(worker).toHaveURL(/#contractsign\//);
  await expect(worker.getByText(scope, { exact: true })).toBeVisible();
  await worker.getByRole("button", { name: "Sign contract" }).click();
  await expect(worker.getByText("Work is under way")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Finish contract" }).click();
  await expect(page.getByRole("heading", { name: "Finished" })).toBeVisible();
  // A finished contract without a project is reviewed on the contract itself.
  await page.getByRole("button", { name: "Leave feedback" }).click();
  await page.getByRole("radio", { name: "5 stars" }).click();
  await page.getByLabel("Share your experience").fill("Clear and on time.");
  await page.getByRole("button", { name: "Submit feedback" }).click();
  await expect(page.getByText("Feedback sent to Example Illustrator")).toBeVisible();
  await worker.close();
});
