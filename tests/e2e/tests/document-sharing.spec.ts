import { expect, test } from "@playwright/test";
import { API, apiAs, signIn, signUp, tokenOf, unique } from "./support";

test("a guest retains a shared document through sign-in; cursors disappear after revocation", async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(90_000);
  expect(["localhost", "127.0.0.1"].includes(new URL(API).hostname)).toBe(true);
  await expect.poll(async () => (await request.get(`${API}/health/live`)).status()).toBe(200);
  await signUp(page, { as: "professional", name: "Document Owner", email: unique("doc-owner") });
  const created = await apiAs(request, page, "post", "/documents", {
    kind: "DOC",
    title: "Shared collaboration review",
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Shared text" }] }] },
  });
  expect(created.status()).toBe(201);
  const doc = await created.json();
  const linkResponse = await apiAs(request, page, "post", `/documents/${doc.id}/links`, {
    role: "EDIT",
    audience: "ANYONE",
  });
  expect(linkResponse.status()).toBe(201);
  const link = await linkResponse.json();
  await page.evaluate((id) => sessionStorage.setItem("rap-doc-id", id), doc.id);
  await page.goto(`/#docs/${doc.id}`);
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(doc.title);

  const baseURL = test.info().project.use.baseURL;
  const readerContext = await browser.newContext({ baseURL });
  const reader = await readerContext.newPage();
  const email = unique("doc-reader");
  await signUp(reader, { as: "professional", name: "Document Reader", email });
  await readerContext.close();
  const guestContext = await browser.newContext({ baseURL });
  const guest = await guestContext.newPage();
  await guest.goto(`/#docs?link=${encodeURIComponent(link.token)}`);
  await expect(guest.getByRole("heading", { name: "Open your shared document" })).toBeVisible();
  await signIn(guest, email);
  await expect(guest.getByLabel("Title", { exact: true })).toHaveValue(doc.title);
  await expect(guest).toHaveURL(new RegExp(`#docs/${doc.id}$`));
  expect(await guest.evaluate(() => sessionStorage.getItem("rap-pending-doc-link"))).toBeNull();

  await page.locator(".tiptap[contenteditable=true]").click();
  await page.keyboard.press("ArrowRight");
  await expect(guest.locator(".rap-remote-caret").first()).toHaveAttribute("aria-label", "Document Owner’s cursor", {
    timeout: 15_000,
  });
  expect((await apiAs(request, page, "delete", `/documents/${doc.id}/links/${link.id}`)).ok()).toBe(true);
  await expect(guest.locator(".rap-remote-caret")).toHaveCount(0, { timeout: 15_000 });
  const revoked = await request.get(`${API}/api/v1/documents/${doc.id}`, {
    headers: { Authorization: `Bearer ${await tokenOf(guest)}`, "X-Document-Link": link.token },
  });
  expect(revoked.status()).toBe(404);
  await guestContext.close();
});
