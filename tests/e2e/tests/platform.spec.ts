import { expect, test } from "@playwright/test";
import { apiAs, signUp, unique } from "./support";

/* Journeys for the platform features added in the expansion: navigation tree and
   launcher, Docs/Sheets/Slides, channels, meetings, support and the assistant. */

test("top tabs open a place and Work shows its apps in one bar", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Nav Tree", email: unique("navtree") });
  const tabs = page.getByRole("navigation", { name: "Main navigation" });
  for (const area of ["Home", "People", "Jobs", "Freelance", "Workplace"])
    await expect(tabs.getByRole("button", { name: area, exact: true })).toBeVisible();
  await tabs.getByRole("button", { name: "Workplace", exact: true }).click();
  await expect(page).toHaveURL(/#workspace$/);
  const apps = page.getByRole("navigation", { name: "Workplace apps" });
  for (const [app, route] of [
    ["Sheets", "sheets"],
    ["Files", "files"],
    ["Projects", "projects"],
  ]) {
    await apps.getByRole("button", { name: app, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`#${route}$`));
    await expect(page.getByRole("heading", { level: 1, name: app, exact: true })).toBeVisible();
    await expect(apps.getByRole("button", { name: app, exact: true })).toHaveAttribute("aria-current", "page");
  }
  // Messages and notifications are round buttons on the right that open popovers with "See all".
  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Notifications/ })
    .click();
  await page
    .getByRole("dialog", { name: "Notifications" })
    .getByRole("button", { name: "See all notifications" })
    .click();
  await expect(page).toHaveURL(/#notifications$/);
  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Inbox/ })
    .click();
  await page.getByRole("dialog", { name: "Inbox" }).getByRole("button", { name: "See all in Messages" }).click();
  await expect(page).toHaveURL(/#messenger$/);
  await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Contracts" })).toBeVisible();
});

test("the Jobs menu moves between job search and recommended jobs", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Toggle", email: unique("toggle") });
  await page.goto("/#jobs");
  const menu = page.getByRole("navigation", { name: "Jobs navigation" });
  await menu.getByRole("button", { name: "Jobs for you" }).click();
  await expect(page).toHaveURL(/#recs$/);
  await expect(menu.getByRole("button", { name: "Jobs for you" })).toHaveAttribute("aria-current", "page");
  await menu.getByRole("button", { name: "Search jobs" }).click();
  await expect(page).toHaveURL(/#jobs$/);
});

test("the in-app browser refuses private addresses", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Surfer", email: unique("surf") });
  await page.goto("/#browser");
  await page.getByLabel("Address", { exact: true }).fill("http://127.0.0.1:8000");
  await page.getByRole("button", { name: "Go" }).click();
  await expect(page.getByText("Only public websites can be opened")).toBeVisible();
});

test("a spreadsheet calculates, saves and keeps its history", async ({ page, request }) => {
  await signUp(page, { as: "professional", name: "Sheet User", email: unique("sheets") });
  await page.goto("/#sheets");
  await page.getByRole("button", { name: "New spreadsheet" }).first().click();
  const bar = page.getByLabel("Cell contents");
  await bar.fill("12");
  await page.getByRole("gridcell").nth(1).click(); // B1
  await bar.fill("30");
  await page.getByRole("gridcell").nth(2).click(); // C1
  await bar.fill("=SUM(A1:B1)*2");
  await expect(page.getByRole("gridcell").nth(2)).toHaveText("84");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("All changes saved")).toBeVisible();
  const docs = await (await apiAs(request, page, "get", "/documents?kind=SHEET")).json();
  expect(docs).toHaveLength(1);
  const full = await (await apiAs(request, page, "get", `/documents/${docs[0].id}`)).json();
  // Workbooks store one entry per sheet tab (sheet_book.ts).
  expect(full.content.sheets[0].cells.C1).toBe("=SUM(A1:B1)*2");
  const versions = await (await apiAs(request, page, "get", `/documents/${docs[0].id}/versions`)).json();
  expect(versions.length).toBeGreaterThanOrEqual(2);
});

test("a conflicting spreadsheet preserves a downloadable local draft", async ({ page, request }) => {
  await signUp(page, { as: "professional", name: "Draft Recovery", email: unique("draft") });
  await page.goto("/#sheets");
  await page.getByRole("button", { name: "New spreadsheet" }).first().click();
  await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
  const [doc] = await (await apiAs(request, page, "get", "/documents?kind=SHEET")).json();
  const concurrent = await apiAs(request, page, "put", `/documents/${doc.id}`, {
    expected_version: doc.version,
    title: "Saved by a collaborator",
  });
  expect(concurrent.ok()).toBeTruthy();
  await page.getByLabel("Title", { exact: true }).fill("My recoverable draft");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Someone saved a newer version/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download draft", exact: true }).click();
  const download = await downloadEvent;
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  expect(JSON.parse(Buffer.concat(chunks).toString())).toMatchObject({ kind: "SHEET", title: "My recoverable draft" });
  const persisted = await (await apiAs(request, page, "get", `/documents/${doc.id}`)).json();
  expect(persisted.title).toBe("Saved by a collaborator");
});

test("a document can be written and is private to its owner", async ({ browser, request }) => {
  const owner = await (await browser.newContext()).newPage();
  await signUp(owner, { as: "professional", name: "Doc Owner", email: unique("docowner") });
  await owner.goto("/#docs");
  await owner.getByRole("button", { name: "New document" }).first().click();
  await owner.getByLabel("Document body").click();
  await owner.keyboard.type("Kickoff notes for the remote team");
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(owner.getByText("All changes saved")).toBeVisible();
  const [doc] = await (await apiAs(request, owner, "get", "/documents?kind=DOC")).json();
  expect(JSON.stringify((await (await apiAs(request, owner, "get", `/documents/${doc.id}`)).json()).content)).toContain(
    "Kickoff notes",
  );

  const stranger = await (await browser.newContext()).newPage();
  await signUp(stranger, { as: "professional", name: "Doc Stranger", email: unique("docstranger") });
  expect((await apiAs(request, stranger, "get", `/documents/${doc.id}`)).status()).toBe(404);
});

test("support tickets go from the user to a thread they can follow", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Help Me", email: unique("support") });
  await page.goto("/#support");
  await page.getByRole("group", { name: "Topic" }).getByRole("button").first().click();
  const dialog = page.getByRole("form", { name: /^New message/ });
  await dialog.getByLabel("In one line").fill("Cannot find my contract");
  await dialog.getByLabel("What happened?").fill("The contract page shows an error.");
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Sent. We reply here and notify you.")).toBeVisible();
  await expect(page.getByText("The contract page shows an error.")).toBeVisible();
});

test("the assistant chat is available everywhere and honest when AI is down", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Chatty", email: unique("chat") });
  await page.goto("/#jobs");
  await page.getByRole("button", { name: "Chat with the AI assistant" }).click();
  const chat = page.getByRole("dialog", { name: "AI assistant chat" });
  await chat.getByLabel("Message the assistant").fill("What are my open tasks?");
  await chat.getByRole("button", { name: "Send" }).click();
  // The isolated E2E stack has no AI provider: the assistant says so instead of inventing an answer.
  await expect(chat.getByText(/assistant is unavailable right now|reached the AI allowance/i).last()).toBeVisible({
    timeout: 20_000,
  });
});

test("meetings: a member can schedule a meeting before having connections", async ({ page }) => {
  await signUp(page, { as: "professional", name: "Meet Me", email: unique("meet") });
  await page.goto("/#meetings");
  await expect(page.getByText("Nothing planned yet")).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Schedule a meeting" })).toBeVisible();
});
