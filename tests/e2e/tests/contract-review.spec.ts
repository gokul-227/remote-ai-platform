import { expect, test } from "@playwright/test";
import { apiAs, signUp, unique } from "./support";

test("the shortlisted professional can open an organisation's offer and review scope before signing", async ({
  page, browser, request,
}) => {
  const title = "Illustration commission";
  const scope = "Prepare two illustrations for the design team.";
  await signUp(page, { as: "organisation", name: "Example Client", email: unique("contract-client") });
  expect((await apiAs(request, page, "post", "/companies/me", { name: "Example Studio" })).ok()).toBe(true);
  const job = await apiAs(request, page, "post", "/jobs", {
    title: "Illustrator", description: scope, job_type: "contract", skills: ["Illustration"], is_remote: true,
  });
  expect(job.status()).toBe(201);
  const worker = await browser.newPage();
  await signUp(worker, { as: "professional", name: "Example Illustrator", email: unique("contract-worker") });
  expect((await apiAs(request, worker, "post", "/engineers/me", {
    headline: "Illustrator", skills: ["Illustration"],
  })).ok()).toBe(true);
  const application = await apiAs(request, worker, "post", "/applications/jobs/" + (await job.json()).id, {});
  expect(application.status()).toBe(201);
  const statusUrl = "/applications/" + (await application.json()).id + "/status";
  for (const status of ["REVIEWING", "SHORTLISTED"]) {
    const change = await apiAs(request, page, "patch", statusUrl, { status });
    expect(change.status()).toBe(200);
  }
  await page.goto("/#contracts");
  await page.getByRole("button", { name: "Send offer" }).first().click();
  const offer = page.getByRole("dialog", { name: "Send a contract offer" });
  await expect(offer.getByRole("option", { name: /Example Illustrator/ })).toHaveCount(1);
  await offer.getByLabel("Professional").selectOption({ index: 1 });
  await offer.getByLabel("Contract title").fill(title);
  await offer.getByLabel("Scope of work").fill(scope);
  await offer.getByLabel("Rate (USD)").fill("400");
  await offer.getByRole("button", { name: "Send offer" }).click();
  await expect(offer).toBeHidden();
  await worker.goto("/#contracts");
  await worker.getByRole("tab", { name: "Pending signature" }).click();
  await worker.getByRole("button", { name: "Open contract: " + title }).click();
  await worker.getByRole("button", { name: "Review and sign" }).click();
  await expect(worker).toHaveURL(/#contractsign\//);
  await expect(worker.getByText(scope, { exact: true })).toBeVisible();
  await worker.close();
});
