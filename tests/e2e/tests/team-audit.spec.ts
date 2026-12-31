import { test, expect } from "@playwright/test";
import { apiAs, expectNoHorizontalOverflow, signUp, unique } from "./support";

test("company owners can review team activity after a member has been removed", async ({ page, browser, request }) => {
  const memberContext = await browser.newContext();
  try {
    const memberPage = await memberContext.newPage();
    const email = unique("audit-member");
    await signUp(memberPage, { as: "professional", name: "Audit Teammate", email });
    await signUp(page, { as: "organisation", name: "Audit Owner", email: unique("audit-owner") });
    const company = await apiAs(request, page, "post", "/companies/me", {
      name: "Activity Test Company",
      industry: "Software",
      company_size: "11-50",
      hiring_status: "actively_hiring",
    });
    expect(company.status()).toBe(201);
    const orgId = (await company.json()).id;
    const invite = await apiAs(request, page, "post", `/organisations/${orgId}/members`, { email, role: "member" });
    // Invites answer 202 the same way whether or not the email has an account (OD-6), so the
    // invitation id comes from the invitee's own memberships.
    expect(invite.status()).toBe(202);
    const mine = await (await apiAs(request, memberPage, "get", "/organisations/memberships/me")).json();
    const memberId = mine.find(
      (m: { status: string; organisation: { id: string } }) =>
        m.status === "invited" && String(m.organisation.id) === String(orgId),
    ).membership_id;
    expect(
      (await apiAs(request, memberPage, "post", `/organisations/invitations/${memberId}/accept`)).ok(),
    ).toBeTruthy();
    expect(
      (await apiAs(request, page, "patch", `/organisations/${orgId}/members/${memberId}`, { role: "admin" })).ok(),
    ).toBeTruthy();
    expect((await apiAs(request, page, "delete", `/organisations/${orgId}/members/${memberId}`)).ok()).toBeTruthy();
    await page.goto("/#coprofile");
    // The company was created through the API, behind the open app: load it fresh.
    await page.reload();
    await page.getByRole("button", { name: "View team activity", exact: true }).click();
    const history = page.getByRole("region", { name: "Team activity" });
    await expect(history.getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
    await expect(history.getByRole("cell", { name: "Accepted invitation", exact: true })).toBeVisible();
    await expect(history.getByRole("cell", { name: "Changed role", exact: true })).toBeVisible();
    await expect(history.getByRole("cell", { name: "Removed", exact: true })).toBeVisible();
    await expect(history.getByRole("cell", { name: "member → admin", exact: true })).toBeVisible();
    await expect(history.getByRole("row").filter({ has: page.getByRole("cell", { name: "Audit Teammate", exact: true }) })).toHaveCount(4);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page);
    // Historical records remain visible to the owner, but removed users lose access immediately.
    expect((await apiAs(request, memberPage, "get", `/organisations/${orgId}/audit`)).status()).toBe(404);
  } finally {
    await memberContext.close();
  }
});
